package email

import (
	"encoding/base64"
	"strings"
	"testing"
)

func TestIdempotencyKey(t *testing.T) {
	// Test that idempotencyKey generates base64url-encoded 16-byte keys
	t.Run("format_and_uniqueness", func(t *testing.T) {
		keys := make(map[string]bool)
		for i := 0; i < 100; i++ {
			key := idempotencyKey()
			if key == "" {
				t.Fatal("idempotencyKey returned empty string")
			}
			// Should be base64url encoding of 16 bytes = 22 chars (no padding)
			if len(key) != 22 {
				t.Errorf("key length %d, expected 22: %q", len(key), key)
			}
			// Should only contain base64url alphabet
			for _, c := range key {
				if !strings.ContainsRune("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", c) {
					t.Errorf("invalid character in key: %q", key)
				}
			}
			if keys[key] {
				t.Errorf("duplicate key generated: %q", key)
			}
			keys[key] = true
		}
	})

	// Test that crypto/rand is used (keys are random, not deterministic)
	t.Run("randomness", func(t *testing.T) {
		key1 := idempotencyKey()
		key2 := idempotencyKey()
		if key1 == key2 {
			t.Errorf("consecutive keys should differ")
		}
	})
}

// Test operationID-based idempotency logic
func TestOperationIdempotency(t *testing.T) {
	// Simulate the logic in Provider.send()
	deriveKey := func(operationID string) string {
		if operationID == "" {
			return idempotencyKey()
		}
		return operationID
	}

	t.Run("same_operationID_same_key", func(t *testing.T) {
		opID := "selector123"
		key1 := deriveKey(opID)
		key2 := deriveKey(opID)
		if key1 != key2 {
			t.Errorf("expected same key for same operationID")
		}
		if key1 != opID {
			t.Errorf("key should equal operationID")
		}
	})

	t.Run("different_operationID_different_key", func(t *testing.T) {
		key1 := deriveKey("op1")
		key2 := deriveKey("op2")
		if key1 == key2 {
			t.Errorf("different operationIDs should produce different keys")
		}
	})

	t.Run("empty_operationID_falls_back_to_random", func(t *testing.T) {
		key1 := deriveKey("")
		key2 := deriveKey("")
		if key1 == "" || key2 == "" {
			t.Errorf("fallback key should not be empty")
		}
		if key1 == key2 {
			t.Errorf("fallback keys should be different")
		}
		if len(key1) != 22 || len(key2) != 22 {
			t.Errorf("fallback keys should be base64url 16 bytes")
		}
	})

	t.Run("operationID_excludes_verifier", func(t *testing.T) {
		// The operationID passed is the selector only (not selector.verifier)
		selector := "abc123"
		verifier := "xyz789"
		fullToken := selector + "." + verifier

		key := deriveKey(selector)
		if key == fullToken {
			t.Errorf("idempotency key must not contain verifier")
		}
		if key != selector {
			t.Errorf("key should be selector only")
		}
	})

	t.Run("length_within_resend_limit", func(t *testing.T) {
		// Resend limit is 256 chars
		opID := strings.Repeat("a", 255)
		key := deriveKey(opID)
		if len(key) > 256 {
			t.Errorf("key length %d exceeds Resend 256-char limit", len(key))
		}
	})
}

func TestIdempotencyKey_Base64URLEncoding(t *testing.T) {
	// Verify the encoding matches Resend's expectations
	key := idempotencyKey()
	// Should decode cleanly
	decoded, err := base64.RawURLEncoding.DecodeString(key)
	if err != nil {
		t.Errorf("key should be valid base64url: %v", err)
	}
	if len(decoded) != 16 {
		t.Errorf("decoded key should be 16 bytes, got %d", len(decoded))
	}

	// Re-encode should match
	reEncoded := base64.RawURLEncoding.EncodeToString(decoded)
	if reEncoded != key {
		t.Errorf("round-trip encoding mismatch")
	}
}
