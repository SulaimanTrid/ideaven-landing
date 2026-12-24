package auth

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/user"
)

// ChangeEmail starts an email-change verification: the new address is stored
// only on the verification token and becomes the account email after the link
// sent to that address is consumed. The current password is required when the
// account has one.
func (s *Service) ChangeEmail(ctx context.Context, userID, rawEmail, password string) error {
	normalized := NormalizeEmail(rawEmail)
	if err := ValidateEmail(normalized); err != nil {
		return field("email", err)
	}

	current, err := s.users.FindByID(ctx, userID)
	if err != nil {
		return fmt.Errorf("auth: change email: find user: %w", err)
	}
	if strings.EqualFold(current.Email, normalized) {
		return field("email", errors.New("That is already your email address."))
	}
	if current.PasswordHash != "" {
		if strings.TrimSpace(password) == "" {
			return field("password", errors.New("Enter your password to change your email."))
		}
		ok, verifyErr := VerifyPassword(password, current.PasswordHash)
		if verifyErr != nil {
			s.logger.Error("auth: change email: verify password", "user_id", userID, "error", verifyErr)
			return httpx.Errorf(http.StatusUnauthorized, httpx.CodeInvalidCreds, "Your password is incorrect.")
		}
		if !ok {
			return httpx.Errorf(http.StatusUnauthorized, httpx.CodeInvalidCreds, "Your password is incorrect.")
		}
	}

	existing, err := s.users.FindByEmail(ctx, normalized)
	if err != nil && !errors.Is(err, user.ErrNotFound) {
		return fmt.Errorf("auth: change email: check email: %w", err)
	}
	if existing != nil && existing.ID != userID {
		return httpx.Errorf(http.StatusConflict, httpx.CodeEmailTaken, "An account with this email already exists.")
	}

	if err := s.sendVerificationEmail(ctx, current, normalized); err != nil {
		return err
	}
	s.logger.Info("email change verification sent", "user_id", userID)
	return nil
}
