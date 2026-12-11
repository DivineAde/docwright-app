// Package email sends transactional mail behind a provider interface.
package email

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"html"
	"log/slog"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
)

// Message is a template-independent email: a heading, paragraphs and one action.
type Message struct {
	To, Subject, Heading string
	Paragraphs           []string
	ActionLabel          string
	ActionURL            string
	Code                 string
}

type Sender interface {
	Send(ctx context.Context, m Message) error
}

func (m Message) Text() string {
	var b strings.Builder
	b.WriteString(m.Heading + "\n\n")
	for _, p := range m.Paragraphs {
		b.WriteString(p + "\n\n")
	}
	if m.Code != "" {
		b.WriteString(m.Code + "\n\n")
	}
	if m.ActionURL != "" {
		b.WriteString(m.ActionLabel + ": " + m.ActionURL + "\n")
	}
	return b.String()
}

func (m Message) HTML() string {
	var b strings.Builder
	e := html.EscapeString
	b.WriteString(`<!doctype html><html lang="en"><body style="margin:0;background:#eef1f6;font-family:Helvetica,Arial,sans-serif;color:#14213d"><table role="presentation" width="100%"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" style="max-width:520px;background:#fff;border-top:6px solid #ffd23f"><tr><td style="padding:32px">`)
	fmt.Fprintf(&b, `<h1 style="font-size:22px;margin:0 0 16px">%s</h1>`, e(m.Heading))
	for _, p := range m.Paragraphs {
		fmt.Fprintf(&b, `<p style="font-size:15px;line-height:1.6;margin:0 0 14px">%s</p>`, e(p))
	}
	if m.Code != "" {
		fmt.Fprintf(&b, `<p style="font-size:30px;letter-spacing:6px;font-weight:700">%s</p>`, e(m.Code))
	}
	if m.ActionURL != "" {
		fmt.Fprintf(&b, `<p><a href="%s" style="display:inline-block;background:#1f3fd1;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px">%s</a></p>`, e(m.ActionURL), e(m.ActionLabel))
	}
	b.WriteString(`</td></tr></table></td></tr></table></body></html>`)
	return b.String()
}

// Log prints messages for local development. Configuration forbids it in production.
type Log struct{}

func (Log) Send(_ context.Context, m Message) error {
	slog.Info("development email", "to", m.To, "subject", m.Subject, "body", m.Text())
	return nil
}

type SMTP struct{ Addr, User, Password, From string }

func (s SMTP) Send(_ context.Context, m Message) error {
	from, err := mail.ParseAddress(s.From)
	if err != nil {
		return fmt.Errorf("EMAIL_FROM: %w", err)
	}
	to, err := mail.ParseAddress(m.To)
	if err != nil {
		return fmt.Errorf("recipient: %w", err)
	}
	var rnd [12]byte
	if _, err := rand.Read(rnd[:]); err != nil {
		return err
	}
	boundary := "dw-" + hex.EncodeToString(rnd[:])
	var b bytes.Buffer
	fmt.Fprintf(&b, "From: %s\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=%s\r\n\r\n",
		from.String(), to.String(), mime.QEncoding.Encode("utf-8", strings.NewReplacer("\r", " ", "\n", " ").Replace(m.Subject)), boundary)
	for _, part := range []struct{ ct, body string }{{"text/plain", m.Text()}, {"text/html", m.HTML()}} {
		fmt.Fprintf(&b, "--%s\r\nContent-Type: %s; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n", boundary, part.ct)
		q := quotedprintable.NewWriter(&b)
		_, _ = q.Write([]byte(part.body))
		_ = q.Close()
		b.WriteString("\r\n")
	}
	fmt.Fprintf(&b, "--%s--\r\n", boundary)
	var auth smtp.Auth
	if s.User != "" {
		host, _, _ := net.SplitHostPort(s.Addr)
		auth = smtp.PlainAuth("", s.User, s.Password, host)
	}
	// SendMail upgrades to STARTTLS when the server offers it, and PlainAuth
	// refuses to send credentials over a cleartext connection.
	return smtp.SendMail(s.Addr, auth, from.Address, []string{to.Address}, b.Bytes())
}
