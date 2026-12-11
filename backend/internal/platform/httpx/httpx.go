// Package httpx provides Problem Details errors, JSON helpers and request context.
package httpx

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strings"
)

// Error is a domain error that is safe to show to clients.
type Error struct {
	Status int
	Code   string
	Detail string
}

func (e *Error) Error() string { return e.Code + ": " + e.Detail }

func E(status int, code, detail string) *Error { return &Error{status, code, detail} }

func Invalid(detail string) *Error { return E(422, "VALIDATION_FAILED", detail) }
func NotFound(what string) *Error {
	return E(404, strings.ToUpper(what)+"_NOT_FOUND", "No such "+strings.ToLower(what)+".")
}

type ctxKey int

const requestIDKey ctxKey = 1

func WithRequestID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, requestIDKey, id)
}

func RequestID(ctx context.Context) string {
	s, _ := ctx.Value(requestIDKey).(string)
	return s
}

func JSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// Fail writes an RFC 9457 problem. Unknown errors are logged and hidden.
func Fail(w http.ResponseWriter, r *http.Request, err error) {
	var e *Error
	if !errors.As(err, &e) {
		slog.Error("request failed", "request_id", RequestID(r.Context()), "path", r.Pattern, "error", err)
		e = E(500, "INTERNAL_ERROR", "Something went wrong on our side. Try again.")
	}
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(e.Status)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"type": "https://api.docwright.com/errors/" + strings.ToLower(e.Code), "title": http.StatusText(e.Status),
		"status": e.Status, "detail": e.Detail, "instance": r.URL.Path, "code": e.Code, "request_id": RequestID(r.Context()),
	})
}

// Handler adapts an error-returning function.
func Handler(fn func(w http.ResponseWriter, r *http.Request) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := fn(w, r); err != nil {
			Fail(w, r, err)
		}
	}
}

// Decode reads a bounded JSON body and rejects unknown fields.
func Decode(r *http.Request, v any) error {
	d := json.NewDecoder(io.LimitReader(r.Body, 4<<20))
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		return E(400, "INVALID_JSON", "The request body is not valid JSON for this endpoint.")
	}
	return nil
}

// ForwardedFor returns the client address as reported by the outermost of
// `hops` trusted proxies. Each proxy appends to X-Forwarded-For, so only the
// last `hops` entries are trustworthy; anything left of them is caller input.
func ForwardedFor(r *http.Request, hops int) (string, bool) {
	var chain []string
	for _, v := range r.Header.Values("X-Forwarded-For") {
		chain = append(chain, strings.Split(v, ",")...)
	}
	if hops < 1 || len(chain) < hops {
		return "", false
	}
	ip := strings.TrimSpace(chain[len(chain)-hops])
	return ip, net.ParseIP(ip) != nil
}

// ClientIP returns the peer address. Forwarded headers are not trusted here;
// a reverse proxy should be handled with an explicit trusted-proxy setting.
func ClientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
