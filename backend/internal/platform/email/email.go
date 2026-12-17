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

// HTML renders the message in the Docwright look: calm canvas, a dark header with the mark,
// one lime action. Table layout and inline styles only, so it holds up in Gmail and Outlook.
func (m Message) HTML() string {
	var b strings.Builder
	e := html.EscapeString
	const ink, soft, line, lime = "#0d100b", "#5d645b", "#e2e6e1", "#b8f23a"
	pre := ""
	if len(m.Paragraphs) > 0 {
		pre = m.Paragraphs[0]
	}
	fmt.Fprintf(&b, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>%s</title></head>`, e(m.Subject))
	fmt.Fprintf(&b, `<body style="margin:0;padding:0;background:#f7f8f7;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:%s">`, ink)
	fmt.Fprintf(&b, `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">%s</div>`, e(pre))
	b.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f8f7"><tr><td align="center" style="padding:36px 16px">`)
	fmt.Fprintf(&b, `<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid %s;border-radius:28px;overflow:hidden">`, line)
	// header
	fmt.Fprintf(&b, `<tr><td style="background:%s;padding:26px 36px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>`, ink)
	fmt.Fprintf(&b, `<td style="width:34px;height:34px;background:%s;border-radius:10px;text-align:center;font-weight:800;font-size:18px;line-height:34px;color:%s;font-family:Georgia,serif">D</td>`, lime, ink)
	b.WriteString(`<td style="padding-left:12px;font-size:20px;font-weight:700;letter-spacing:-0.3px;color:#ffffff">Docwright</td></tr></table></td></tr>`)
	fmt.Fprintf(&b, `<tr><td style="height:4px;background:%s;font-size:0;line-height:0">&nbsp;</td></tr>`, lime)
	// body
	b.WriteString(`<tr><td style="padding:40px 36px 12px">`)
	fmt.Fprintf(&b, `<h1 style="font-size:28px;line-height:1.15;letter-spacing:-0.8px;margin:0 0 18px;font-weight:700;color:%s">%s</h1>`, ink, e(m.Heading))
	for _, p := range m.Paragraphs {
		fmt.Fprintf(&b, `<p style="font-size:16px;line-height:1.65;margin:0 0 16px;color:%s">%s</p>`, soft, e(p))
	}
	if m.Code != "" {
		b.WriteString(`<table role="presentation" cellpadding="0" cellspacing="6" style="margin:8px 0 18px"><tr>`)
		for _, r := range m.Code {
			fmt.Fprintf(&b, `<td style="width:42px;height:54px;text-align:center;background:#f0f2f0;border:1px solid %s;border-radius:12px;font-family:'SFMono-Regular',Consolas,monospace;font-size:26px;font-weight:700;color:%s">%s</td>`, line, ink, e(string(r)))
		}
		b.WriteString(`</tr></table>`)
	}
	if m.ActionURL != "" {
		fmt.Fprintf(&b, `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:10px 0 8px"><tr><td style="background:%s;border-radius:999px"><a href="%s" style="display:inline-block;padding:15px 30px;font-size:16px;font-weight:700;color:#0d1400;text-decoration:none;border-radius:999px">%s</a></td></tr></table>`, lime, e(m.ActionURL), e(m.ActionLabel))
		fmt.Fprintf(&b, `<p style="font-size:13px;line-height:1.6;margin:22px 0 0;color:%s">Button not working? Copy this link into your browser:<br><a href="%s" style="color:#3b6a00;word-break:break-all">%s</a></p>`, soft, e(m.ActionURL), e(m.ActionURL))
	}
	b.WriteString(`</td></tr>`)
	// footer
	fmt.Fprintf(&b, `<tr><td style="padding:28px 36px 34px"><table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="border-top:1px solid %s"><tr><td style="padding-top:20px;font-size:13px;line-height:1.6;color:%s">`, line, soft)
	b.WriteString(`<strong style="color:#0d100b">Get it signed. Keep the proof.</strong><br>You are receiving this because of activity on your Docwright account or a document sent to you. If it wasn&rsquo;t you, you can safely ignore this email.`)
	b.WriteString(`</td></tr></table></td></tr></table></td></tr></table></body></html>`)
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
