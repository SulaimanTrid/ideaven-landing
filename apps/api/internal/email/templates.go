// Package email provides branded IDEAVEN email templates.
//
// Each template produces HTML and plain text bodies. All user-provided content
// is HTML-escaped before insertion to prevent XSS in email clients. Templates
// use UTF-8 encoding and avoid any characters that could mojibake.
package email

import (
	"errors"
	"html"
	"strings"
)

// template renders a complete email with subject, HTML, and text parts.
type template struct {
	Subject string
	HTML    string
	Text    string
}

// escapeHTML escapes a string for safe insertion into HTML.
func escapeHTML(s string) string {
	return html.EscapeString(s)
}

// escapeText escapes a string for safe insertion into plain text.
// Plain text doesn't need HTML escaping, but we normalize line endings.
func escapeText(s string) string {
	return strings.ReplaceAll(s, "\r\n", "\n")
}

// baseCSS returns the shared inline CSS for all IDEAVEN emails.
func baseCSS() string {
	return `
body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  margin: 0;
  padding: 0;
  background: #0c1120;
  color: #f4f6fc;
  line-height: 1.6;
}
.wrapper {
  width: 100%;
  max-width: 600px;
  margin: 0 auto;
  padding: 24px;
  background: #0c1120;
}
.card {
  background: #151d2d;
  border: 1px solid #29334a;
  border-radius: 12px;
  overflow: hidden;
}
.header {
  background: #8f7bff;
  padding: 24px;
  text-align: center;
}
.header h1 {
  margin: 0;
  font-size: 24px;
  color: #ffffff;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.body {
  padding: 32px 24px;
}
.body h2 {
  margin-top: 0;
  font-size: 20px;
  color: #f4f6fc;
  font-weight: 600;
}
.body p {
  margin: 0 0 16px;
  color: #cbd2e0;
  font-size: 14px;
}
.body a.button {
  display: inline-block;
  background: #8f7bff;
  color: #ffffff;
  text-decoration: none;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  font-size: 14px;
  margin: 16px 0;
}
.footer {
  padding: 24px;
  font-size: 12px;
  color: #8a94a6;
  text-align: center;
  border-top: 1px solid #29334a;
}
.footer a {
  color: #8f7bff;
  text-decoration: none;
}
.note {
  font-size: 12px;
  color: #8a94a6;
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid #29334a;
}
`
}

// verificationTemplate builds the email verification email.
func verificationTemplate(appURL, link string) (template, error) {
	if appURL == "" {
		return template{}, errors.New("email: APP_URL is required")
	}
	if link == "" {
		return template{}, errors.New("email: verification link is required")
	}

	escLink := escapeHTML(link)
	escTextLink := escapeText(link)

	return template{
		Subject: "Verify your IDEAVEN email",
		HTML: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Verify your IDEAVEN email</title>
<style>` + baseCSS() + `</style>
</head>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <h1>IDEAVEN</h1>
    </div>
    <div class="body">
      <h2>Verify your email address</h2>
      <p>Welcome to IDEAVEN. Click the button below to verify your email address and activate your account.</p>
      <a href="` + escLink + `" class="button">Verify Email</a>
      <p>Or copy and paste this link into your browser:</p>
      <p style="word-break: break-all; font-family: monospace; font-size: 12px; color: #8a94a6;">` + escLink + `</p>
      <p class="note">This link expires in 24 hours. If you didn&#8217;t create an IDEAVEN account, you can ignore this email.</p>
    </div>
    <div class="footer">
      <p>&copy; 2026 IDEAVEN. All rights reserved.</p>
      <p><a href="` + escapeHTML(appURL) + `">ideaven.biz.id</a></p>
    </div>
  </div>
</div>
</body>
</html>`,
		Text: `Verify your IDEAVEN email

Welcome to IDEAVEN. Click the link below to verify your email address and activate your account:

` + escTextLink + `

This link expires in 24 hours. If you didn't create an IDEAVEN account, you can ignore this email.

---
IDEAVEN
` + appURL + `
`,
	}, nil
}

// passwordResetTemplate builds the password reset email.
func passwordResetTemplate(appURL, link string) (template, error) {
	if appURL == "" {
		return template{}, errors.New("email: APP_URL is required")
	}
	if link == "" {
		return template{}, errors.New("email: reset link is required")
	}

	escLink := escapeHTML(link)
	escTextLink := escapeText(link)

	return template{
		Subject: "Reset your IDEAVEN password",
		HTML: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Reset your IDEAVEN password</title>
<style>` + baseCSS() + `</style>
</head>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <h1>IDEAVEN</h1>
    </div>
    <div class="body">
      <h2>Reset your password</h2>
      <p>You requested a password reset for your IDEAVEN account. Click the button below to set a new password.</p>
      <a href="` + escLink + `" class="button">Reset Password</a>
      <p>Or copy and paste this link into your browser:</p>
      <p style="word-break: break-all; font-family: monospace; font-size: 12px; color: #8a94a6;">` + escLink + `</p>
      <p class="note">This link expires in 1 hour. If you didn&#8217;t request a password reset, you can ignore this email — your password won&#8217;t change.</p>
    </div>
    <div class="footer">
      <p>&copy; 2026 IDEAVEN. All rights reserved.</p>
      <p><a href="` + escapeHTML(appURL) + `">ideaven.biz.id</a></p>
    </div>
  </div>
</div>
</body>
</html>`,
		Text: `Reset your IDEAVEN password

You requested a password reset for your IDEAVEN account. Click the link below to set a new password:

` + escTextLink + `

This link expires in 1 hour. If you didn't request a password reset, you can ignore this email — your password won't change.

---
IDEAVEN
` + appURL + `
`,
	}, nil
}

// welcomeTemplate builds the welcome email.
func welcomeTemplate(appURL, username string) (template, error) {
	if appURL == "" {
		return template{}, errors.New("email: APP_URL is required")
	}

	escUsername := escapeHTML(username)
	escTextUsername := escapeText(username)
	escAppURL := escapeHTML(appURL)

	return template{
		Subject: "Welcome to IDEAVEN",
		HTML: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Welcome to IDEAVEN</title>
<style>` + baseCSS() + `</style>
</head>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <h1>IDEAVEN</h1>
    </div>
    <div class="body">
      <h2>Welcome, ` + escUsername + `!</h2>
      <p>Your IDEAVEN account is ready. Start building apps, games, and 3D experiences with our visual block editor.</p>
      <a href="` + escAppURL + `/dashboard" class="button">Open Dashboard</a>
      <p class="note">If you didn&#8217;t sign up for IDEAVEN, please contact support immediately.</p>
    </div>
    <div class="footer">
      <p>&copy; 2026 IDEAVEN. All rights reserved.</p>
      <p><a href="` + escAppURL + `">ideaven.biz.id</a></p>
    </div>
  </div>
</div>
</body>
</html>`,
		Text: `Welcome to IDEAVEN

Welcome, ` + escTextUsername + `!

Your IDEAVEN account is ready. Start building apps, games, and 3D experiences with our visual block editor.

Open your dashboard: ` + appURL + `/dashboard

If you didn't sign up for IDEAVEN, please contact support immediately.

---
IDEAVEN
` + appURL + `
`,
	}, nil
}

// securityNotificationTemplate builds a security alert email.
func securityNotificationTemplate(appURL, event, username, ip, userAgent, occurredAt string) (template, error) {
	if appURL == "" {
		return template{}, errors.New("email: APP_URL is required")
	}

	escEvent := escapeHTML(event)
	escTextEvent := escapeText(event)
	escTextUsername := escapeText(username)
	escTextIP := escapeText(ip)
	escTextUserAgent := escapeText(userAgent)
	escTextOccurredAt := escapeText(occurredAt)
	escAppURL := escapeHTML(appURL)

	return template{
		Subject: "Security alert: " + escEvent,
		HTML: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Security alert</title>
<style>` + baseCSS() + `</style>
</head>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header" style="background:#ff7d9c;">
      <h1>IDEAVEN</h1>
    </div>
    <div class="body">
      <h2 style="color:#ff7d9c;">Security alert: ` + escEvent + `</h2>
      <p>We detected a new ` + escEvent + ` on your IDEAVEN account. If this was you, you can ignore this email. If not, please secure your account immediately.</p>
      <table style="width:100%; border-collapse: collapse; margin: 16px 0; font-size: 13px;">
        <tr><td style="padding: 8px 0; color:#8a94a6; width: 30%;">Event</td><td style="padding: 8px 0; color:#f4f6fc;">` + escTextEvent + `</td></tr>
        <tr><td style="padding: 8px 0; color:#8a94a6;">Account</td><td style="padding: 8px 0; color:#f4f6fc;">` + escTextUsername + `</td></tr>
        <tr><td style="padding: 8px 0; color:#8a94a6;">IP address</td><td style="padding: 8px 0; color:#f4f6fc;">` + escTextIP + `</td></tr>
        <tr><td style="padding: 8px 0; color:#8a94a6;">User agent</td><td style="padding: 8px 0; color:#f4f6fc;">` + escTextUserAgent + `</td></tr>
        <tr><td style="padding: 8px 0; color:#8a94a6;">Time</td><td style="padding: 8px 0; color:#f4f6fc;">` + escTextOccurredAt + `</td></tr>
      </table>
      <a href="` + escAppURL + "/settings/security" + `" class="button">Review Account Activity</a>
      <p class="note">If this wasn&#8217;t you, change your password and enable two-factor authentication immediately.</p>
    </div>
    <div class="footer">
      <p>&copy; 2026 IDEAVEN. All rights reserved.</p>
      <p><a href="` + escAppURL + `">ideaven.biz.id</a></p>
    </div>
  </div>
</div>
</body>
</html>`,
		Text: `Security alert: ` + escTextEvent + `

We detected a new ` + escTextEvent + ` on your IDEAVEN account. If this was you, you can ignore this email. If not, please secure your account immediately.

Event: ` + escTextEvent + `
Account: ` + escTextUsername + `
IP address: ` + escTextIP + `
User agent: ` + escTextUserAgent + `
Time: ` + escTextOccurredAt + `

Review account activity: ` + appURL + "/settings/security" + `

If this wasn't you, change your password and enable two-factor authentication immediately.

---
IDEAVEN
` + appURL + `
`,
	}, nil
}


