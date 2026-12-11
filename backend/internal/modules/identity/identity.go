// Package identity owns accounts, sessions and multi-factor authentication.
package identity

import (
	"context"
	"errors"
	"net/http"
	"net/mail"
	"net/url"
	"strings"
	"time"

	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/httpx"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	cookieName = "dw_session"
	sessionTTL = 14 * 24 * time.Hour
)

type Module struct{ D *shared.Deps }

// User is the signed-in account behind a request.
type User struct {
	ID        uuid.UUID `json:"id"`
	Email     string    `json:"email"`
	Name      string    `json:"name"`
	Verified  bool      `json:"email_verified"`
	MFA       bool      `json:"mfa_enabled"`
	SessionID uuid.UUID `json:"-"`
	CSRF      string    `json:"csrf_token"`
}

type ctxKey struct{}

func FromContext(ctx context.Context) (User, bool) {
	u, ok := ctx.Value(ctxKey{}).(User)
	return u, ok
}

var errUnauth = httpx.E(401, "AUTH_SESSION_EXPIRED", "Sign in to continue.")

// Authenticate resolves the session cookie and enforces CSRF on writes.
func (m *Module) Authenticate(r *http.Request) (User, error) {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return User{}, errUnauth
	}
	var u User
	err = m.D.DB.QueryRow(r.Context(), `SELECT u.id,u.email,u.name,u.email_verified_at IS NOT NULL,u.totp_enabled,s.id,s.csrf_token
		FROM sessions s JOIN users u ON u.id=s.user_id
		WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.deleted_at IS NULL`,
		crypto.SHA256Hex([]byte(c.Value))).Scan(&u.ID, &u.Email, &u.Name, &u.Verified, &u.MFA, &u.SessionID, &u.CSRF)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, errUnauth
	}
	if err != nil {
		return User{}, err
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("X-CSRF-Token") != u.CSRF {
		return User{}, httpx.E(403, "AUTH_CSRF_FAILED", "Reload the page and try again.")
	}
	return u, nil
}

// RequireSession is middleware for account-level routes.
func (m *Module) RequireSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, err := m.Authenticate(r)
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, u)))
	})
}

func NormalizeEmail(s string) (string, error) {
	s = strings.ToLower(strings.TrimSpace(s))
	a, err := mail.ParseAddress(s)
	if err != nil || a.Address != s || len(s) > 254 {
		return "", httpx.Invalid("Enter a valid email address.")
	}
	return s, nil
}

func checkPassword(p string) error {
	if len(p) < 10 || len(p) > 200 {
		return httpx.Invalid("Use a password of at least 10 characters.")
	}
	return nil
}

// Routes mounts /auth and /users/me.
func (m *Module) Routes(r chi.Router) {
	limited := m.D.Limiter.PerIP("auth", 30, time.Minute)
	r.Route("/auth", func(r chi.Router) {
		r.Use(limited)
		r.Post("/register", httpx.Handler(m.register))
		r.Post("/login", httpx.Handler(m.login))
		r.Post("/verify-email", httpx.Handler(m.verifyEmail))
		r.Post("/forgot-password", httpx.Handler(m.forgotPassword))
		r.Post("/reset-password", httpx.Handler(m.resetPassword))
		r.Group(func(r chi.Router) {
			r.Use(m.RequireSession)
			r.Post("/logout", httpx.Handler(m.logout))
			r.Post("/logout-all", httpx.Handler(m.logoutAll))
			r.Post("/resend-verification", httpx.Handler(m.resendVerification))
			r.Post("/mfa/setup", httpx.Handler(m.mfaSetup))
			r.Post("/mfa/enable", httpx.Handler(m.mfaEnable))
			r.Post("/mfa/disable", httpx.Handler(m.mfaDisable))
		})
	})
	r.Group(func(r chi.Router) {
		r.Use(m.RequireSession)
		r.Get("/users/me", httpx.Handler(func(w http.ResponseWriter, r *http.Request) error {
			u, _ := FromContext(r.Context())
			httpx.JSON(w, 200, u)
			return nil
		}))
		r.Patch("/users/me", httpx.Handler(m.updateMe))
		r.Get("/users/me/sessions", httpx.Handler(m.listSessions))
		r.Delete("/users/me/sessions/{id}", httpx.Handler(m.revokeSession))
		r.Get("/users/me/logins", httpx.Handler(m.loginHistory))
	})
}

func (m *Module) register(w http.ResponseWriter, r *http.Request) error {
	var in struct{ Name, Email, Password string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	email, err := NormalizeEmail(in.Email)
	if err != nil {
		return err
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 120 {
		return httpx.Invalid("Enter your name.")
	}
	if err := checkPassword(in.Password); err != nil {
		return err
	}
	hash := crypto.HashPassword(in.Password)
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		id := uuid.New()
		tag, err := tx.Exec(r.Context(), `INSERT INTO users (id,email,name,password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING`, id, email, in.Name, hash)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			// Same response either way, so addresses cannot be enumerated.
			if err := tx.QueryRow(r.Context(), `SELECT id FROM users WHERE email=$1`, email).Scan(&id); err != nil {
				return err
			}
			return m.D.Enqueue(r.Context(), tx, shared.EmailArgs{Template: "already_registered", Ref: id})
		}
		return m.D.Enqueue(r.Context(), tx, shared.EmailArgs{Template: "verify_email", Ref: id})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 202, map[string]string{"message": "Check your email to confirm your address, then sign in."})
	return nil
}

var errCredentials = httpx.E(401, "AUTH_INVALID_CREDENTIALS", "The email or password is not correct.")

// dummyHash keeps the response time the same for unknown addresses.
var dummyHash = crypto.HashPassword("dummy-password-for-timing")

func (m *Module) login(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email, Password string
		Code            string `json:"code"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if !m.D.Limiter.Allow(r.Context(), "login:"+email, 10, 15*time.Minute) {
		return httpx.ErrRateLimited
	}
	var (
		id       uuid.UUID
		hash     string
		verified bool
		mfa      bool
		secret   []byte
		lastStep int64
	)
	err := m.D.DB.QueryRow(r.Context(), `SELECT id,password_hash,email_verified_at IS NOT NULL,totp_enabled,totp_secret_enc,totp_last_step FROM users WHERE email=$1 AND deleted_at IS NULL`, email).
		Scan(&id, &hash, &verified, &mfa, &secret, &lastStep)
	if errors.Is(err, pgx.ErrNoRows) {
		crypto.VerifyPassword(dummyHash, in.Password)
		return errCredentials
	}
	if err != nil {
		return err
	}
	logAttempt := func(ok bool) {
		_, _ = m.D.DB.Exec(r.Context(), `INSERT INTO login_events (id,user_id,success,ip,user_agent) VALUES ($1,$2,$3,$4,$5)`, uuid.New(), id, ok, httpx.ClientIP(r), r.UserAgent())
	}
	if !crypto.VerifyPassword(hash, in.Password) {
		logAttempt(false)
		return errCredentials
	}
	if !verified {
		return httpx.E(403, "AUTH_EMAIL_NOT_VERIFIED", "Confirm your email address first. We can send the link again if you reset your password.")
	}
	if mfa {
		if in.Code == "" {
			return httpx.E(401, "AUTH_MFA_REQUIRED", "Enter the 6-digit code from your authenticator app, or a recovery code.")
		}
		ok, err := m.checkSecondFactor(r.Context(), id, secret, lastStep, in.Code)
		if err != nil {
			return err
		}
		if !ok {
			logAttempt(false)
			return httpx.E(401, "AUTH_MFA_INVALID", "That code is not valid.")
		}
	}
	var known, any bool
	if err := m.D.DB.QueryRow(r.Context(), `SELECT COALESCE(bool_or(ip=$2 AND user_agent=$3),false), count(*)>0 FROM login_events WHERE user_id=$1 AND success`,
		id, httpx.ClientIP(r), r.UserAgent()).Scan(&known, &any); err != nil {
		return err
	}
	logAttempt(true)
	token, csrf := crypto.Token(32), crypto.Token(24)
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO sessions (id,user_id,token_hash,csrf_token,ip,user_agent,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
			uuid.New(), id, crypto.SHA256Hex([]byte(token)), csrf, httpx.ClientIP(r), r.UserAgent(), time.Now().Add(sessionTTL)); err != nil {
			return err
		}
		if any && !known {
			return m.D.Enqueue(r.Context(), tx, shared.EmailArgs{Template: "new_login", Ref: id})
		}
		return nil
	})
	if err != nil {
		return err
	}
	m.setCookie(w, token, int(sessionTTL.Seconds()))
	httpx.JSON(w, 200, map[string]string{"csrf_token": csrf})
	return nil
}

func (m *Module) setCookie(w http.ResponseWriter, v string, maxAge int) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: v, Path: "/", Domain: m.D.Cfg.CookieDomain, MaxAge: maxAge,
		HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: strings.HasPrefix(m.D.Cfg.APIURL, "https://")})
}

func (m *Module) checkSecondFactor(ctx context.Context, id uuid.UUID, secretEnc []byte, lastStep int64, code string) (bool, error) {
	code = strings.TrimSpace(code)
	if len(code) == 6 {
		secret, err := crypto.Open(m.D.Cfg.EncryptionKey, secretEnc)
		if err != nil {
			return false, err
		}
		step, ok := crypto.VerifyTOTP(string(secret), code, time.Now(), lastStep)
		if !ok {
			return false, nil
		}
		tag, err := m.D.DB.Exec(ctx, `UPDATE users SET totp_last_step=$2 WHERE id=$1 AND totp_last_step<$2`, id, step)
		return err == nil && tag.RowsAffected() == 1, err
	}
	tag, err := m.D.DB.Exec(ctx, `UPDATE recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL`, id, crypto.SHA256Hex([]byte(code)))
	return err == nil && tag.RowsAffected() == 1, err
}

func (m *Module) logout(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	if _, err := m.D.DB.Exec(r.Context(), `UPDATE sessions SET revoked_at=now() WHERE id=$1`, u.SessionID); err != nil {
		return err
	}
	m.setCookie(w, "", -1)
	w.WriteHeader(204)
	return nil
}

func (m *Module) logoutAll(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	if _, err := m.D.DB.Exec(r.Context(), `UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, u.ID); err != nil {
		return err
	}
	m.setCookie(w, "", -1)
	w.WriteHeader(204)
	return nil
}

// consume marks a one-time token used and returns its owner.
func consume(ctx context.Context, tx pgx.Tx, token, purpose string) (uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, `UPDATE auth_tokens SET used_at=now() WHERE token_hash=$1 AND purpose=$2 AND used_at IS NULL AND expires_at>now() RETURNING user_id`,
		crypto.SHA256Hex([]byte(token)), purpose).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return id, httpx.E(400, "AUTH_TOKEN_INVALID", "This link has expired or was already used. Request a new one.")
	}
	return id, err
}

func (m *Module) verifyEmail(w http.ResponseWriter, r *http.Request) error {
	var in struct{ Token string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	err := m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		id, err := consume(r.Context(), tx, in.Token, "verify_email")
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1`, id)
		return err
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func (m *Module) queueFor(ctx context.Context, template string, id uuid.UUID) error {
	return m.D.InTx(ctx, func(tx pgx.Tx) error {
		return m.D.Enqueue(ctx, tx, shared.EmailArgs{Template: template, Ref: id})
	})
}

func (m *Module) resendVerification(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	if err := m.queueFor(r.Context(), "verify_email", u.ID); err != nil {
		return err
	}
	w.WriteHeader(202)
	return nil
}

func (m *Module) forgotPassword(w http.ResponseWriter, r *http.Request) error {
	var in struct{ Email string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	var id uuid.UUID
	err := m.D.DB.QueryRow(r.Context(), `SELECT id FROM users WHERE email=$1 AND deleted_at IS NULL`, email).Scan(&id)
	if err == nil && m.D.Limiter.Allow(r.Context(), "forgot:"+email, 3, time.Hour) {
		if err := m.queueFor(r.Context(), "reset_password", id); err != nil {
			return err
		}
	} else if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	httpx.JSON(w, 202, map[string]string{"message": "If that address has an account, a reset link is on its way."})
	return nil
}

func (m *Module) resetPassword(w http.ResponseWriter, r *http.Request) error {
	var in struct{ Token, Password string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := checkPassword(in.Password); err != nil {
		return err
	}
	hash := crypto.HashPassword(in.Password)
	err := m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		id, err := consume(r.Context(), tx, in.Token, "reset_password")
		if err != nil {
			return err
		}
		// Holding the reset link proves control of the address.
		if _, err := tx.Exec(r.Context(), `UPDATE users SET password_hash=$2, email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1`, id, hash); err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, id)
		return err
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func (m *Module) mfaSetup(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	if u.MFA {
		return httpx.E(409, "AUTH_MFA_ENABLED", "Two-step sign-in is already on.")
	}
	secret := crypto.NewTOTPSecret()
	enc, err := crypto.Seal(m.D.Cfg.EncryptionKey, []byte(secret))
	if err != nil {
		return err
	}
	if _, err := m.D.DB.Exec(r.Context(), `UPDATE users SET totp_secret_enc=$2 WHERE id=$1`, u.ID, enc); err != nil {
		return err
	}
	uri := "otpauth://totp/Docwright:" + url.PathEscape(u.Email) + "?issuer=Docwright&secret=" + secret
	httpx.JSON(w, 200, map[string]string{"secret": secret, "uri": uri})
	return nil
}

func (m *Module) mfaEnable(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	var in struct{ Code string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	var enc []byte
	if err := m.D.DB.QueryRow(r.Context(), `SELECT totp_secret_enc FROM users WHERE id=$1`, u.ID).Scan(&enc); err != nil {
		return err
	}
	if enc == nil || len(in.Code) != 6 {
		return httpx.Invalid("Start setup and enter the 6-digit code.")
	}
	ok, err := m.checkSecondFactor(r.Context(), u.ID, enc, 0, in.Code)
	if err != nil {
		return err
	}
	if !ok {
		return httpx.Invalid("That code does not match. Check your device clock and try again.")
	}
	codes := make([]string, 10)
	err = m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `DELETE FROM recovery_codes WHERE user_id=$1`, u.ID); err != nil {
			return err
		}
		for i := range codes {
			codes[i] = crypto.Token(9)
			if _, err := tx.Exec(r.Context(), `INSERT INTO recovery_codes (id,user_id,code_hash) VALUES ($1,$2,$3)`, uuid.New(), u.ID, crypto.SHA256Hex([]byte(codes[i]))); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(r.Context(), `UPDATE users SET totp_enabled=true WHERE id=$1`, u.ID); err != nil {
			return err
		}
		return m.D.Enqueue(r.Context(), tx, shared.EmailArgs{Template: "mfa_changed", Ref: u.ID})
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"recovery_codes": codes})
	return nil
}

func (m *Module) mfaDisable(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	var in struct{ Password string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	var hash string
	if err := m.D.DB.QueryRow(r.Context(), `SELECT password_hash FROM users WHERE id=$1`, u.ID).Scan(&hash); err != nil {
		return err
	}
	if !crypto.VerifyPassword(hash, in.Password) {
		return errCredentials
	}
	err := m.D.InTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `UPDATE users SET totp_enabled=false, totp_secret_enc=NULL, totp_last_step=0 WHERE id=$1`, u.ID); err != nil {
			return err
		}
		return m.D.Enqueue(r.Context(), tx, shared.EmailArgs{Template: "mfa_changed", Ref: u.ID})
	})
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func (m *Module) updateMe(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	var in struct{ Name string }
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 120 {
		return httpx.Invalid("Enter your name.")
	}
	if _, err := m.D.DB.Exec(r.Context(), `UPDATE users SET name=$2 WHERE id=$1`, u.ID, in.Name); err != nil {
		return err
	}
	u.Name = in.Name
	httpx.JSON(w, 200, u)
	return nil
}

type sessionRow struct {
	ID        uuid.UUID `json:"id" db:"id"`
	IP        string    `json:"ip" db:"ip"`
	UserAgent string    `json:"user_agent" db:"user_agent"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
	Current   bool      `json:"current" db:"current"`
}

func (m *Module) listSessions(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	rows, err := m.D.DB.Query(r.Context(), `SELECT id,COALESCE(ip,'') ip,COALESCE(user_agent,'') user_agent,created_at,id=$2 current FROM sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC`, u.ID, u.SessionID)
	if err != nil {
		return err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByName[sessionRow])
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": list})
	return nil
}

func (m *Module) revokeSession(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		return httpx.NotFound("session")
	}
	tag, err := m.D.DB.Exec(r.Context(), `UPDATE sessions SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL`, id, u.ID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return httpx.NotFound("session")
	}
	w.WriteHeader(204)
	return nil
}

type loginRow struct {
	Success   bool      `json:"success" db:"success"`
	IP        string    `json:"ip" db:"ip"`
	UserAgent string    `json:"user_agent" db:"user_agent"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
}

func (m *Module) loginHistory(w http.ResponseWriter, r *http.Request) error {
	u, _ := FromContext(r.Context())
	rows, err := m.D.DB.Query(r.Context(), `SELECT success,COALESCE(ip,'') ip,COALESCE(user_agent,'') user_agent,created_at FROM login_events WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30`, u.ID)
	if err != nil {
		return err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByName[loginRow])
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": list})
	return nil
}
