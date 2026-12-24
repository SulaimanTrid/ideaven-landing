package auth_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"ideaven/apps/api/internal/auth"
	"ideaven/apps/api/internal/user"
)

// Login by username/email keeps working, and an unverified phone number is
// never accepted as a login identifier. After OTP verification the same
// password works with the phone number.
func TestPhoneLoginRequiresVerifiedNumber(t *testing.T) {
	h := newHarness(t)
	res, payload := call(t, h, http.MethodPost, "/api/auth/register", map[string]string{
		"email": "phone@example.com", "username": "phoneuser", "password": "correct horse",
		"phone": "+62 812-3456-7890",
	}, nil)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("register status=%d body=%v", res.StatusCode, payload)
	}
	user := userOf(payload)
	if user["phone"] != "+6281234567890" || user["phoneVerified"] != false {
		t.Fatalf("unexpected phone fields: %v", user)
	}
	cookie := sessionCookie(t, res)
	if cookie == nil {
		t.Fatal("register must set session cookie")
	}

	// Unverified phone cannot log in; message matches an unknown account.
	res, unverified := login(t, h, "+6281234567890", "correct horse")
	if res.StatusCode != http.StatusUnauthorized || errorCode(unverified) != "INVALID_CREDENTIALS" {
		t.Fatalf("unverified phone login: status=%d code=%s", res.StatusCode, errorCode(unverified))
	}
	res, unknown := login(t, h, "+6281111111111", "correct horse")
	if res.StatusCode != http.StatusUnauthorized || errorCode(unknown) != "INVALID_CREDENTIALS" {
		t.Fatalf("unknown phone login: status=%d code=%s", res.StatusCode, errorCode(unknown))
	}
	if unverified["error"].(map[string]any)["message"] != unknown["error"].(map[string]any)["message"] {
		t.Fatal("phone login errors must not reveal account existence or verification state")
	}

	// Request an OTP: the response must never contain the code or OTP secrets.
	res, sent := call(t, h, http.MethodPost, "/api/auth/phone/send", map[string]string{
		"phone": "+6281234567890",
	}, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("send otp status=%d body=%v", res.StatusCode, sent)
	}
	code, ok := h.smsMock.LastCode("+6281234567890")
	if !ok {
		t.Fatal("mock provider did not receive a code")
	}
	if strings.Contains(sent["message"].(string), code) {
		t.Fatal("OTP leaked in API response")
	}

	// Wrong code is rejected and counted.
	res, wrong := call(t, h, http.MethodPost, "/api/auth/phone/verify", map[string]string{
		"phone": "+6281234567890", "code": "000000",
	}, cookie)
	if res.StatusCode != http.StatusBadRequest || errorCode(wrong) != "INVALID_CREDENTIALS" {
		t.Fatalf("wrong otp: status=%d body=%v", res.StatusCode, wrong)
	}

	// Correct code verifies the phone.
	res, verified := call(t, h, http.MethodPost, "/api/auth/phone/verify", map[string]string{
		"phone": "+6281234567890", "code": code,
	}, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("verify otp status=%d body=%v", res.StatusCode, verified)
	}

	// Now the phone works with the same Argon2id password. Email and username
	// login stay unchanged (regression for legacy accounts).
	for _, identifier := range []string{"+6281234567890", "phone@example.com", "phoneuser"} {
		res, payload := login(t, h, identifier, "correct horse")
		if res.StatusCode != http.StatusOK {
			t.Fatalf("login with %s failed: status=%d body=%v", identifier, res.StatusCode, payload)
		}
	}
}

func TestPhoneOTPResendCooldown(t *testing.T) {
	h := newHarness(t)
	res, _ := register(t, h, "cooldown@example.com", "cooldown", "correct horse")
	cookie := sessionCookie(t, res)

	res, _ = call(t, h, http.MethodPost, "/api/auth/phone/send", map[string]string{"phone": "+6281234567890"}, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("first send status=%d", res.StatusCode)
	}
	res, payload := call(t, h, http.MethodPost, "/api/auth/phone/send", map[string]string{"phone": "+6281234567890"}, cookie)
	if res.StatusCode != http.StatusTooManyRequests || errorCode(payload) != "RATE_LIMITED" {
		t.Fatalf("resend cooldown: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
}

func TestPhoneOTPExpiryAndAttemptLimit(t *testing.T) {
	h := newHarness(t)
	res, _ := register(t, h, "otp@example.com", "otpuser", "correct horse")
	cookie := sessionCookie(t, res)
	call(t, h, http.MethodPost, "/api/auth/phone/send", map[string]string{"phone": "+6281234567890"}, cookie)
	code, _ := h.smsMock.LastCode("+6281234567890")

	// Wrong attempts hit the cap.
	for i := 0; i < 5; i++ {
		call(t, h, http.MethodPost, "/api/auth/phone/verify", map[string]string{
			"phone": "+6281234567890", "code": "999999",
		}, cookie)
	}
	res, payload := call(t, h, http.MethodPost, "/api/auth/phone/verify", map[string]string{
		"phone": "+6281234567890", "code": code,
	}, cookie)
	if res.StatusCode != http.StatusTooManyRequests || errorCode(payload) != "RATE_LIMITED" {
		t.Fatalf("attempt cap: status=%d code=%s", res.StatusCode, errorCode(payload))
	}

	// Expired code is rejected.
	if _, err := h.db.Exec(`UPDATE phone_verification_otps SET attempts = 0, created_at = now() - interval '2 minutes', expires_at = now() - interval '1 minute'`); err != nil {
		t.Fatalf("age otp: %v", err)
	}
	res, payload = call(t, h, http.MethodPost, "/api/auth/phone/verify", map[string]string{
		"phone": "+6281234567890", "code": code,
	}, cookie)
	if res.StatusCode != http.StatusBadRequest || errorCode(payload) != "TOKEN_EXPIRED" {
		t.Fatalf("expired otp: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
}

func TestPhoneOTPUnavailableWithoutSMSProviderInProductionPath(t *testing.T) {
	// The real NewService default is sms.Unconfigured (no fake sending).
	h := newHarness(t)
	res, _ := register(t, h, "nosms@example.com", "nosms", "correct horse")
	cookie := sessionCookie(t, res)
	h.service.SetSMSProvider(nil) // nil resets to Unconfigured
	res, payload := call(t, h, http.MethodPost, "/api/auth/phone/send", map[string]string{"phone": "+6281234567890"}, cookie)
	if res.StatusCode != http.StatusServiceUnavailable || errorCode(payload) != "SMS_NOT_CONFIGURED" {
		t.Fatalf("unconfigured sms: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
}

// Changing the email requires the current password and applies the new address
// only after the verification token sent to that address is consumed.
func TestChangeEmailRequiresPasswordAndVerification(t *testing.T) {
	h := newHarness(t)
	res, _ := register(t, h, "old@example.com", "emailchanger", "correct horse")
	cookie := sessionCookie(t, res)

	res, payload := call(t, h, http.MethodPost, "/api/auth/change-email", map[string]string{
		"email": "new@example.com", "password": "wrong password",
	}, cookie)
	if res.StatusCode != http.StatusUnauthorized || errorCode(payload) != "INVALID_CREDENTIALS" {
		t.Fatalf("wrong password: status=%d code=%s", res.StatusCode, errorCode(payload))
	}

	res, payload = call(t, h, http.MethodPost, "/api/auth/change-email", map[string]string{
		"email": "new@example.com", "password": "correct horse",
	}, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("change email: status=%d body=%v", res.StatusCode, payload)
	}
	if len(h.mailer.verificationTo) == 0 || h.mailer.verificationTo[len(h.mailer.verificationTo)-1] != "new@example.com" {
		t.Fatalf("verification email must go to the new address, got %v", h.mailer.verificationTo)
	}

	// Still old until verification is consumed.
	res, me := call(t, h, http.MethodGet, "/api/auth/me", nil, cookie)
	if userOf(me)["email"] != "old@example.com" {
		t.Fatalf("email changed before verification: %v", userOf(me))
	}

	token := h.mailer.lastVerificationToken()
	res, payload = call(t, h, http.MethodPost, "/api/auth/verify-email", map[string]string{"token": token}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("verify new email: status=%d body=%v", res.StatusCode, payload)
	}
	res, me = call(t, h, http.MethodGet, "/api/auth/me", nil, cookie)
	if userOf(me)["email"] != "new@example.com" || userOf(me)["emailVerified"] != true {
		t.Fatalf("email did not update/verify: %v", userOf(me))
	}
	// Old address no longer logs in; new address does.
	if res, _ := login(t, h, "old@example.com", "correct horse"); res.StatusCode != http.StatusUnauthorized {
		t.Fatal("old email still logs in")
	}
	if res, _ := login(t, h, "new@example.com", "correct horse"); res.StatusCode != http.StatusOK {
		t.Fatal("new email login failed")
	}
}

// After a pending email change is confirmed, the consumed token must not keep
// resending verification links to that old pending address.
func TestResendVerificationDoesNotReuseConsumedPendingEmail(t *testing.T) {
	h := newHarness(t)
	res, _ := register(t, h, "old-address@example.com", "pendingreset", "correct horse")
	cookie := sessionCookie(t, res)
	res, payload := call(t, h, http.MethodPost, "/api/auth/change-email", map[string]string{
		"email": "new-address@example.com", "password": "correct horse",
	}, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("change email: status=%d body=%v", res.StatusCode, payload)
	}
	token := h.mailer.lastVerificationToken()
	if res, payload := call(t, h, http.MethodPost, "/api/auth/verify-email", map[string]string{"token": token}, nil); res.StatusCode != http.StatusOK {
		t.Fatalf("verify new email: status=%d body=%v", res.StatusCode, payload)
	}
	if _, err := h.db.Exec(`UPDATE email_verification_tokens SET created_at = now() - interval '2 minutes'`); err != nil {
		t.Fatal(err)
	}
	before := len(h.mailer.verificationLinks)
	res, payload = call(t, h, http.MethodPost, "/api/auth/resend-verification", map[string]string{"email": "new-address@example.com"}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("resend status=%d body=%v", res.StatusCode, payload)
	}
	if len(h.mailer.verificationLinks) != before {
		t.Fatalf("consumed pending email was reused for resend: to=%v", h.mailer.verificationTo)
	}
}

func TestChangeEmailRejectsTakenAddress(t *testing.T) {
	h := newHarness(t)
	register(t, h, "taken@example.com", "takenuser", "correct horse")
	res, _ := register(t, h, "second@example.com", "seconduser", "correct horse")
	cookie := sessionCookie(t, res)
	res, payload := call(t, h, http.MethodPost, "/api/auth/change-email", map[string]string{
		"email": "taken@example.com", "password": "correct horse",
	}, cookie)
	if res.StatusCode != http.StatusConflict || errorCode(payload) != "EMAIL_TAKEN" {
		t.Fatalf("taken email: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
}

// Regression: an account created before this change with an existing Argon2id
// hash still logs in with username and email; the hash is never modified.
func TestLegacyArgon2idAccountStillLogsIn(t *testing.T) {
	h := newHarness(t)
	hash, err := auth.HashPassword("legacy password")
	if err != nil {
		t.Fatal(err)
	}
	legacy, err := user.NewStore(h.db).Create(context.Background(), user.NewUser{
		Email: "legacy@example.com", Username: "legacyuser", PasswordHash: hash, DisplayName: "Legacy",
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, identifier := range []string{"legacyuser", "legacy@example.com", "LEGACY@EXAMPLE.COM"} {
		res, payload := login(t, h, identifier, "legacy password")
		if res.StatusCode != http.StatusOK {
			t.Fatalf("legacy login %s: status=%d body=%v", identifier, res.StatusCode, payload)
		}
	}
	var stored string
	if err := h.db.QueryRow(`SELECT password_hash FROM users WHERE id = $1`, legacy.ID).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if stored != hash {
		t.Fatal("legacy password hash must not change on login")
	}
	if ok, err := auth.VerifyPassword("legacy password", stored); err != nil || !ok {
		t.Fatalf("legacy hash no longer verifies with Argon2id: ok=%v err=%v", ok, err)
	}
}
