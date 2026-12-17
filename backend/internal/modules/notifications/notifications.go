// Package notifications turns queued email jobs into messages. Tokens and codes
// are minted here, so they are never written to the job table.
package notifications

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/docwright/docwright/backend/internal/platform/crypto"
	"github.com/docwright/docwright/backend/internal/platform/email"
	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Module struct{ D *shared.Deps }

// Deliver sends one templated email. A missing subject record is not an error:
// the thing was deleted and there is nothing to say.
func (m *Module) Deliver(ctx context.Context, a shared.EmailArgs) error {
	msg, err := m.build(ctx, a.Template, a.Ref)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil || msg == nil {
		return err
	}
	return m.D.Mail.Send(ctx, *msg)
}

func (m *Module) authToken(ctx context.Context, user uuid.UUID, purpose string, ttl time.Duration) (string, error) {
	token := crypto.Token(32)
	_, err := m.D.DB.Exec(ctx, `INSERT INTO auth_tokens (id,user_id,purpose,token_hash,expires_at) VALUES ($1,$2,$3,$4,$5)`,
		uuid.New(), user, purpose, crypto.SHA256Hex([]byte(token)), time.Now().Add(ttl))
	return token, err
}

func (m *Module) signingURL(ctx context.Context, recipient uuid.UUID, ttl time.Duration) (string, error) {
	token := crypto.Token(32)
	_, err := m.D.DB.Exec(ctx, `INSERT INTO signing_links (token_hash,recipient_id,kind,expires_at) VALUES ($1,$2,'email',$3)`,
		crypto.SHA256Hex([]byte(token)), recipient, time.Now().Add(ttl))
	return m.D.Cfg.AppURL + "/sign/" + token, err
}

func (m *Module) build(ctx context.Context, template string, ref uuid.UUID) (*email.Message, error) {
	app := m.D.Cfg.AppURL
	switch template {
	case "verify_email", "already_registered", "reset_password", "new_login", "mfa_changed":
		var to, name string
		if err := m.D.DB.QueryRow(ctx, `SELECT email,name FROM users WHERE id=$1`, ref).Scan(&to, &name); err != nil {
			return nil, err
		}
		msg := &email.Message{To: to}
		switch template {
		case "verify_email":
			t, err := m.authToken(ctx, ref, "verify_email", 24*time.Hour)
			if err != nil {
				return nil, err
			}
			msg.Subject, msg.Heading = "Welcome to Docwright. Confirm your email", "Welcome, "+name+"."
			msg.Paragraphs = []string{"Thanks for joining Docwright. You are one step away from sending your first document for signature.", "Confirm this address to finish setting up your account. The link works for 24 hours."}
			msg.ActionLabel, msg.ActionURL = "Confirm email", app+"/verify-email?token="+t
		case "reset_password":
			t, err := m.authToken(ctx, ref, "reset_password", time.Hour)
			if err != nil {
				return nil, err
			}
			msg.Subject, msg.Heading = "Reset your password", "Reset your password"
			msg.Paragraphs = []string{"The link works once, for one hour. If you did not ask for it, you can ignore this email."}
			msg.ActionLabel, msg.ActionURL = "Choose a new password", app+"/reset-password?token="+t
		case "already_registered":
			msg.Subject, msg.Heading = "You already have an account", "You already have an account"
			msg.Paragraphs = []string{"Someone tried to register this address again. Sign in, or reset your password if you have forgotten it."}
			msg.ActionLabel, msg.ActionURL = "Sign in", app+"/login"
		case "new_login":
			msg.Subject, msg.Heading = "New sign-in to your account", "New sign-in"
			msg.Paragraphs = []string{"Your account was signed into from a new device or network. If this was not you, reset your password now."}
			msg.ActionLabel, msg.ActionURL = "Review sessions", app+"/app/settings"
		case "mfa_changed":
			msg.Subject, msg.Heading = "Two-step sign-in changed", "Two-step sign-in changed"
			msg.Paragraphs = []string{"The two-step sign-in setting on your account was just changed. If this was not you, reset your password now."}
		}
		return msg, nil

	case "org_invitation":
		var to, org, inviter string
		token := crypto.Token(32)
		err := m.D.DB.QueryRow(ctx, `UPDATE organization_invitations i SET token_hash=$2 FROM organizations o, users u
			WHERE i.id=$1 AND i.accepted_at IS NULL AND o.id=i.organization_id AND u.id=i.invited_by RETURNING i.email,o.name,u.name`, ref, crypto.SHA256Hex([]byte(token))).Scan(&to, &org, &inviter)
		if err != nil {
			return nil, err
		}
		return &email.Message{To: to, Subject: inviter + " invited you to " + org, Heading: "Join " + org,
			Paragraphs:  []string{inviter + " invited you to work with them on Docwright. Sign in or register with this email address, then accept. The invitation lasts 7 days."},
			ActionLabel: "Accept invitation", ActionURL: app + "/invite?token=" + token}, nil

	case "signing_invite", "signing_reminder", "signing_otp", "completed":
		var to, name, title, org, message, status, role string
		err := m.D.DB.QueryRow(ctx, `SELECT r.email,r.name,d.title,o.name,d.message,d.status,r.role FROM recipients r JOIN documents d ON d.id=r.document_id JOIN organizations o ON o.id=r.organization_id WHERE r.id=$1`, ref).
			Scan(&to, &name, &title, &org, &message, &status, &role)
		if err != nil {
			return nil, err
		}
		msg := &email.Message{To: to}
		if template == "signing_otp" {
			code := crypto.Digits(6)
			if _, err := m.D.DB.Exec(ctx, `INSERT INTO signing_otps (recipient_id,code_hash,expires_at) VALUES ($1,$2,$3)
				ON CONFLICT (recipient_id) DO UPDATE SET code_hash=EXCLUDED.code_hash, attempts=0, expires_at=EXCLUDED.expires_at`,
				ref, crypto.SHA256Hex([]byte(ref.String()+code)), time.Now().Add(10*time.Minute)); err != nil {
				return nil, err
			}
			msg.Subject, msg.Heading, msg.Code = "Your signing code", "Your signing code", code
			msg.Paragraphs = []string{"Enter this code to open \"" + title + "\". It expires in 10 minutes."}
			return msg, nil
		}
		if template != "completed" && status != "sent" && status != "partially_signed" {
			return nil, nil // voided or finished since the job was queued
		}
		url, err := m.signingURL(ctx, ref, 30*24*time.Hour)
		if err != nil {
			return nil, err
		}
		msg.ActionURL = url
		switch template {
		case "completed":
			msg.Subject, msg.Heading = "Completed: "+title, "Everyone has signed"
			msg.Paragraphs = []string{"\"" + title + "\" from " + org + " is complete. Download your copy and the completion certificate."}
			msg.ActionLabel = "Get signed copy"
		default:
			verb := "sign"
			if role == "approver" {
				verb = "approve"
			}
			msg.Subject, msg.Heading = fmt.Sprintf("%s asks you to %s: %s", org, verb, title), "Hello "+name
			if template == "signing_reminder" {
				msg.Subject = "Reminder: " + msg.Subject
			}
			msg.Paragraphs = []string{fmt.Sprintf("%s sent you \"%s\" to %s. No account is needed.", org, title, verb)}
			if message != "" {
				msg.Paragraphs = append(msg.Paragraphs, message)
			}
			msg.ActionLabel = "Review and " + verb
		}
		return msg, nil

	case "completed_owner", "declined":
		var to, title string
		err := m.D.DB.QueryRow(ctx, `SELECT u.email,d.title FROM documents d JOIN users u ON u.id=d.created_by WHERE d.id=$1`, ref).Scan(&to, &title)
		if err != nil {
			return nil, err
		}
		msg := &email.Message{To: to, ActionLabel: "Open document", ActionURL: app + "/app/documents/" + ref.String()}
		if template == "declined" {
			msg.Subject, msg.Heading = "Declined: "+title, "A recipient declined"
			msg.Paragraphs = []string{"\"" + title + "\" was declined and is closed. Open it to read the reason."}
		} else {
			msg.Subject, msg.Heading = "Completed: "+title, "Your document is complete"
			msg.Paragraphs = []string{"Everyone required has signed \"" + title + "\"."}
		}
		return msg, nil

	case "payment_receipt", "payment_failed":
		var to, plan, currency, reference string
		var amount int64
		err := m.D.DB.QueryRow(ctx, `SELECT customer_email,plan,currency,reference,amount_minor FROM payment_transactions WHERE id=$1`, ref).Scan(&to, &plan, &currency, &reference, &amount)
		if err != nil {
			return nil, err
		}
		msg := &email.Message{To: to, ActionLabel: "Open billing", ActionURL: app + "/app/billing"}
		if template == "payment_receipt" {
			msg.Subject, msg.Heading = "Your Docwright receipt", "Payment received"
			msg.Paragraphs = []string{fmt.Sprintf("%s %d.%02d for the %s plan. Reference %s.", currency, amount/100, amount%100, plan, reference)}
		} else {
			msg.Subject, msg.Heading = "Payment did not go through", "Payment did not go through"
			msg.Paragraphs = []string{"Your plan has not changed. You can try again from Billing. Reference " + reference + "."}
		}
		return msg, nil
	}
	return nil, fmt.Errorf("unknown email template %q", template)
}
