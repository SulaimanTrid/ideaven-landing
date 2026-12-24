// Package sms defines the phone-verification SMS provider boundary.
//
// No vendor is selected. The production default is Unconfigured, which
// honestly refuses to send anything. MockProvider exists only for automated
// tests and must never be wired from production environment configuration.
package sms

import (
	"context"
	"errors"
	"sync"
)

// ErrNotConfigured reports that no SMS provider is available.
var ErrNotConfigured = errors.New("sms: no provider configured")

// Provider sends a one-time verification code to a phone number in E.164
// format. Implementations must not log the code.
type Provider interface {
	// Name identifies the provider (for logs and documentation).
	Name() string
	// SendVerificationCode delivers a six-digit code to phone.
	SendVerificationCode(ctx context.Context, phone, code string) error
}

// Unconfigured is the safe production default.
type Unconfigured struct{}

// Name implements Provider.
func (Unconfigured) Name() string { return "unconfigured" }

// SendVerificationCode always reports ErrNotConfigured — no fake delivery.
func (Unconfigured) SendVerificationCode(context.Context, string, string) error {
	return ErrNotConfigured
}

// Message is a captured test message.
type Message struct {
	Phone string
	Code  string
}

// MockProvider records messages in memory for automated tests only.
type MockProvider struct {
	mu       sync.Mutex
	messages []Message
	fail     error
}

// NewMockProvider builds an in-memory provider for tests.
func NewMockProvider() *MockProvider { return &MockProvider{} }

// SetError makes every subsequent send fail with err (tests only).
func (m *MockProvider) SetError(err error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.fail = err
}

// Name implements Provider.
func (m *MockProvider) Name() string { return "mock-test" }

// SendVerificationCode records the code instead of sending an SMS.
func (m *MockProvider) SendVerificationCode(_ context.Context, phone, code string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.fail != nil {
		return m.fail
	}
	m.messages = append(m.messages, Message{Phone: phone, Code: code})
	return nil
}

// LastCode returns the most recent code sent to phone.
func (m *MockProvider) LastCode(phone string) (string, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i := len(m.messages) - 1; i >= 0; i-- {
		if m.messages[i].Phone == phone {
			return m.messages[i].Code, true
		}
	}
	return "", false
}

// Count returns how many messages were recorded.
func (m *MockProvider) Count() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.messages)
}
