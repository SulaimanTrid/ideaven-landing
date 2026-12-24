package auth

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"time"

	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/sms"
	"ideaven/apps/api/internal/user"
)

const (
	otpTTL            = 10 * time.Minute
	otpMaxAttempts    = 5
	otpResendCooldown = 60 * time.Second
	otpLength         = 6
)

// generateOTP returns a cryptographically secure six-digit code (leading zeros
// preserved). The code is never stored in plaintext and never logged.
func generateOTP() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", fmt.Errorf("auth: otp: random: %w", err)
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

// normalizeOTPCode strips spaces and checks for exactly six digits.
func normalizeOTPCode(raw string) (string, error) {
	code := strings.TrimSpace(raw)
	if len(code) != otpLength {
		return "", errors.New("Enter the 6-digit code.")
	}
	for _, r := range code {
		if r < '0' || r > '9' {
			return "", errors.New("Enter the 6-digit code.")
		}
	}
	return code, nil
}

// otpHash binds a code to a phone number with the server secret so the stored
// value cannot be brute-forced from a database leak without the secret.
func (s *Service) otpHash(phone, code string) string {
	mac := hmac.New(sha256.New, s.secret)
	mac.Write([]byte("phone-otp:" + phone + ":" + code))
	return hex.EncodeToString(mac.Sum(nil))
}

func (s *Service) smsConfigured() bool {
	if s.sms == nil {
		return false
	}
	_, unconfigured := s.sms.(sms.Unconfigured)
	return !unconfigured
}

func smsNotConfiguredError() *httpx.Error {
	return httpx.Errorf(http.StatusServiceUnavailable, httpx.CodeSMSNotConfigured,
		"Phone verification is not available yet because no SMS provider is configured.")
}

func phoneVerificationDisabledError() *httpx.Error {
	return httpx.Errorf(http.StatusServiceUnavailable, httpx.CodePhoneVerificationDisabled,
		"Phone verification is not available right now.")
}

// SendPhoneOTP sends a six-digit code to an E.164 number for the signed-in
// user. The response never includes the code. When no SMS provider is wired
// (the production default), the endpoint answers 503 SMS_NOT_CONFIGURED.
func (s *Service) SendPhoneOTP(ctx context.Context, userID, rawPhone string) error {
	if !s.phoneVerificationEnabled {
		return phoneVerificationDisabledError()
	}
	if !s.smsConfigured() {
		return smsNotConfiguredError()
	}
	normalized, err := NormalizePhone(rawPhone)
	if err != nil {
		return field("phone", err)
	}

	current, err := s.users.FindByID(ctx, userID)
	if err != nil {
		return fmt.Errorf("auth: phone otp: find user: %w", err)
	}
	if current.Phone == normalized && current.PhoneVerified {
		return field("phone", errors.New("This phone number is already verified."))
	}
	if other, findErr := s.users.FindByPhoneAny(ctx, normalized); findErr == nil && other != nil && other.ID != userID {
		return httpx.Errorf(http.StatusConflict, httpx.CodePhoneTaken, "This phone number cannot be used.")
	} else if findErr != nil && !errors.Is(findErr, user.ErrNotFound) {
		return fmt.Errorf("auth: phone otp: check phone: %w", findErr)
	}

	// Per-account resend cooldown (in addition to the per-IP route limiter).
	var lastCreated sql.NullTime
	if err := s.db.QueryRowContext(ctx,
		`SELECT max(created_at) FROM phone_verification_otps WHERE user_id = $1`, userID).Scan(&lastCreated); err != nil {
		return fmt.Errorf("auth: phone otp: check cooldown: %w", err)
	}
	if lastCreated.Valid && time.Since(lastCreated.Time) < otpResendCooldown {
		return httpx.Errorf(http.StatusTooManyRequests, httpx.CodeRateLimited,
			"Wait a minute before requesting another code.")
	}

	code, err := generateOTP()
	if err != nil {
		return err
	}
	if _, err := s.db.ExecContext(ctx,
		`DELETE FROM phone_verification_otps WHERE user_id = $1`, userID); err != nil {
		return fmt.Errorf("auth: phone otp: clear previous: %w", err)
	}
	expiresAt := time.Now().Add(otpTTL)
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO phone_verification_otps (user_id, phone, code_hash, expires_at, max_attempts)
		 VALUES ($1, $2, $3, $4, $5)`,
		userID, normalized, s.otpHash(normalized, code), expiresAt, otpMaxAttempts); err != nil {
		return fmt.Errorf("auth: phone otp: insert: %w", err)
	}
	if err := s.sms.SendVerificationCode(ctx, normalized, code); err != nil {
		_, _ = s.db.ExecContext(ctx, `DELETE FROM phone_verification_otps WHERE user_id = $1`, userID)
		s.logger.Error("auth: phone otp: provider send failed", "user_id", userID, "provider", s.sms.Name())
		return httpx.Errorf(http.StatusBadGateway, httpx.CodeInternal, "We could not send the code. Try again shortly.")
	}
	s.logger.Info("auth: phone otp sent", "user_id", userID, "provider", s.sms.Name())
	return nil
}

// VerifyPhoneOTP checks a six-digit code against the stored hash, respects the
// attempt limit and expiry, and marks the phone verified on success. Wrong
// codes and unknown challenges produce the same generic error.
func (s *Service) VerifyPhoneOTP(ctx context.Context, userID, rawPhone, rawCode string) error {
	if !s.phoneVerificationEnabled {
		return phoneVerificationDisabledError()
	}
	if !s.smsConfigured() {
		return smsNotConfiguredError()
	}
	normalized, err := NormalizePhone(rawPhone)
	if err != nil {
		return field("phone", err)
	}
	code, err := normalizeOTPCode(rawCode)
	if err != nil {
		return field("code", err)
	}

	var (
		otpID      string
		phone      string
		codeHash   string
		expiresAt  time.Time
		attempts   int
		maxAtt     int
		consumedAt sql.NullTime
	)
	err = s.db.QueryRowContext(ctx,
		`SELECT id, phone, code_hash, expires_at, attempts, max_attempts, consumed_at
		 FROM phone_verification_otps WHERE user_id = $1 AND phone = $2
		 ORDER BY created_at DESC LIMIT 1`, userID, normalized).Scan(
		&otpID, &phone, &codeHash, &expiresAt, &attempts, &maxAtt, &consumedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That code is not valid.")
		}
		return fmt.Errorf("auth: phone otp: find challenge: %w", err)
	}
	if consumedAt.Valid {
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That code is not valid.")
	}
	if attempts >= maxAtt {
		return httpx.Errorf(http.StatusTooManyRequests, httpx.CodeRateLimited,
			"Too many incorrect codes. Request a new code.")
	}
	if expiresAt.Before(time.Now()) {
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeTokenExpired, "That code expired. Request a new code.")
	}

	expected := s.otpHash(phone, code)
	if subtle.ConstantTimeCompare([]byte(expected), []byte(codeHash)) != 1 {
		// Increment attempts atomically and only while below the cap, so
		// concurrent guesses cannot overshoot the allowed attempt count.
		res, updateErr := s.db.ExecContext(ctx,
			`UPDATE phone_verification_otps SET attempts = attempts + 1
			 WHERE id = $1 AND consumed_at IS NULL AND attempts < max_attempts`, otpID)
		if updateErr != nil {
			return fmt.Errorf("auth: phone otp: count attempt: %w", updateErr)
		}
		if rows, _ := res.RowsAffected(); rows == 0 {
			return httpx.Errorf(http.StatusTooManyRequests, httpx.CodeRateLimited,
				"Too many incorrect codes. Request a new code.")
		}
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That code is not valid.")
	}

	// Atomic single-use consume: only one concurrent request can win, and
	// only while the challenge is still valid and has attempts left.
	res, err := s.db.ExecContext(ctx,
		`UPDATE phone_verification_otps SET consumed_at = now()
		 WHERE id = $1 AND consumed_at IS NULL AND expires_at > now() AND attempts < max_attempts`, otpID)
	if err != nil {
		return fmt.Errorf("auth: phone otp: consume: %w", err)
	}
	if rows, _ := res.RowsAffected(); rows != 1 {
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That code is not valid.")
	}
	if err := s.users.MarkPhoneVerified(ctx, userID, normalized); err != nil {
		if errors.Is(err, user.ErrDuplicatePhone) {
			return httpx.Errorf(http.StatusConflict, httpx.CodePhoneTaken, "This phone number cannot be used.")
		}
		return err
	}
	s.logger.Info("phone verified", "user_id", userID)
	return nil
}
