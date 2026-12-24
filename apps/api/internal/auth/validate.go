package auth

import (
	"fmt"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"unicode/utf8"

	"ideaven/apps/api/internal/httpx"
)

// Input limits — enforced server-side regardless of what the frontend checks.
const (
	emailMaxLen    = 254
	usernameMinLen = 3
	usernameMaxLen = 32
	displayMaxLen  = 50
	passwordMinLen = 8
	passwordMaxLen = 128
	bioMaxLen      = 280
	avatarMaxLen   = 500
)

// NormalizeEmail trims surrounding whitespace and lowercases the address. The
// database indexes lower(email), so lookups stay compatible with old rows that
// were stored with mixed case.
func NormalizeEmail(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

// phoneE164 matches an international E.164 number: +, a non-zero leading digit,
// and 7-15 total digits.
var phoneE164 = regexp.MustCompile(`^\+[1-9][0-9]{6,14}$`)

// NormalizePhone converts user input into E.164 (for example +6281234567890).
// Spaces, hyphens, dots, parentheses, and a leading 00 are accepted; local
// numbers without a country code are rejected because the country is unknown.
func NormalizePhone(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", fmt.Errorf("Enter a phone number in international format, e.g. +6281234567890.")
	}
	var b strings.Builder
	for _, r := range trimmed {
		switch {
		case r == ' ' || r == '-' || r == '(' || r == ')' || r == '.' || r == '\u00a0':
			continue
		case r >= '0' && r <= '9', r == '+':
			b.WriteRune(r)
		default:
			return "", fmt.Errorf("Enter a phone number in international format, e.g. +6281234567890.")
		}
	}
	cleaned := b.String()
	if strings.HasPrefix(cleaned, "00") {
		cleaned = "+" + cleaned[2:]
	}
	if !strings.HasPrefix(cleaned, "+") || strings.Count(cleaned, "+") != 1 {
		return "", fmt.Errorf("Enter a phone number in international format, e.g. +6281234567890.")
	}
	if !phoneE164.MatchString(cleaned) {
		return "", fmt.Errorf("Enter a phone number in international format, e.g. +6281234567890.")
	}
	return cleaned, nil
}

// ValidatePhone checks that a stored phone number is already E.164.
func ValidatePhone(phone string) error {
	if !phoneE164.MatchString(phone) {
		return fmt.Errorf("Enter a phone number in international format, e.g. +6281234567890.")
	}
	return nil
}

// IdentifierKind names what a login identifier looks like.
type IdentifierKind string

// Login identifier kinds.
const (
	IdentifierUsername IdentifierKind = "username"
	IdentifierEmail    IdentifierKind = "email"
	IdentifierPhone    IdentifierKind = "phone"
)

// DetectIdentifier classifies one login field automatically: an address with
// "@" is an email, a value starting with "+" or "00" is a phone number, and
// everything else is a username. Email is normalized; phone is normalized when
// valid and returned trimmed otherwise so the caller fails as invalid
// credentials without leaking why.
func DetectIdentifier(raw string) (IdentifierKind, string) {
	trimmed := strings.TrimSpace(raw)
	if strings.Contains(trimmed, "@") {
		return IdentifierEmail, NormalizeEmail(trimmed)
	}
	if strings.HasPrefix(trimmed, "+") || strings.HasPrefix(trimmed, "00") {
		if normalized, err := NormalizePhone(trimmed); err == nil {
			return IdentifierPhone, normalized
		}
		return IdentifierPhone, trimmed
	}
	return IdentifierUsername, trimmed
}

// ValidateEmail validates a normalized email address.
func ValidateEmail(email string) error {
	if email == "" {
		return fmt.Errorf("Enter your email address.")
	}
	if utf8.RuneCountInString(email) > emailMaxLen {
		return fmt.Errorf("Email addresses are at most %d characters.", emailMaxLen)
	}
	parsed, err := mail.ParseAddress(email)
	if err != nil || parsed.Address != email || !strings.Contains(email, "@") || strings.ContainsAny(email, " \t") {
		return fmt.Errorf("Enter a valid email address.")
	}
	return nil
}

// ValidateUsername enforces the public handle rules: 3–32 characters of
// letters, digits, underscore, or hyphen. Case is preserved for display;
// uniqueness compares lower(username).
func ValidateUsername(username string) error {
	if username == "" {
		return fmt.Errorf("Choose a username.")
	}
	n := utf8.RuneCountInString(username)
	if n < usernameMinLen || n > usernameMaxLen {
		return fmt.Errorf("Usernames are %d–%d characters.", usernameMinLen, usernameMaxLen)
	}
	for _, r := range username {
		switch {
		case r >= 'a' && r <= 'z', r >= 'A' && r <= 'Z', r >= '0' && r <= '9', r == '_', r == '-':
		default:
			return fmt.Errorf("Usernames use letters, numbers, underscores, and hyphens only.")
		}
	}
	return nil
}

// ValidatePassword enforces the password policy: length only, deliberately —
// composition rules measurably hurt usability without adding entropy.
func ValidatePassword(password string) error {
	if utf8.RuneCountInString(password) < passwordMinLen {
		return fmt.Errorf("Passwords are at least %d characters.", passwordMinLen)
	}
	// Length in bytes bounds Argon2 work; rune count alone does not.
	if len(password) > passwordMaxLen {
		return fmt.Errorf("Passwords are at most %d characters.", passwordMaxLen)
	}
	if strings.TrimSpace(password) != password {
		return fmt.Errorf("Passwords cannot start or end with whitespace.")
	}
	return nil
}

// ValidateDisplayName allows an optional friendly name, defaulting to the
// username.
func ValidateDisplayName(name string) error {
	if utf8.RuneCountInString(name) > displayMaxLen {
		return fmt.Errorf("Display names are at most %d characters.", displayMaxLen)
	}
	return nil
}

// ValidateBio allows an optional short public bio.
func ValidateBio(bio string) error {
	if utf8.RuneCountInString(bio) > bioMaxLen {
		return fmt.Errorf("Bios are at most %d characters.", bioMaxLen)
	}
	return nil
}

// ValidateAvatarURL allows an optional http(s) image URL. The platform has no
// file storage yet, so avatars ride the existing avatar_url column.
func ValidateAvatarURL(raw string) error {
	if raw == "" {
		return nil
	}
	if utf8.RuneCountInString(raw) > avatarMaxLen {
		return fmt.Errorf("Avatar URLs are at most %d characters.", avatarMaxLen)
	}
	parsed, err := url.Parse(raw)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return fmt.Errorf("Avatar must be an http(s) image URL.")
	}
	return nil
}

// field builds a field-scoped validation error.
func field(name string, err error) *httpx.Error {
	return httpx.Errorf(400, httpx.CodeValidation, "Please fix the highlighted fields.").
		WithDetails(httpx.FieldError{Field: name, Message: err.Error()})
}
