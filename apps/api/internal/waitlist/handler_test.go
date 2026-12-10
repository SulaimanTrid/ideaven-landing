package waitlist

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestEmailValid(t *testing.T) {
	cases := map[string]bool{
		"a@b.co":          true,
		"user.name@ex.io": true,
		"":                false,
		"no-at":           false,
		"a@b":             false,
		"a@@b.co":         false,
		"a b@c.co":        false,
		"@b.co":           false,
		"a@.co":           false,
		"a@b.":            false,
	}
	for in, want := range cases {
		if got := emailValid(in); got != want {
			t.Errorf("emailValid(%q) = %v, want %v", in, got, want)
		}
	}
}

// post sends a JSON body to the handler and returns the recorder.
func post(t *testing.T, h *Handler, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/waitlist", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.Create(rec, req)
	return rec
}

func TestCreateValidation(t *testing.T) {
	// nil store: validation failures must return before any store access.
	h := NewHandler(nil)

	if rec := post(t, h, `{"email":""}`); rec.Code != http.StatusUnprocessableEntity {
		t.Errorf("missing email: status %d, want 422", rec.Code)
	}
	if rec := post(t, h, `{"email":"not-an-email"}`); rec.Code != http.StatusUnprocessableEntity {
		t.Errorf("invalid email: status %d, want 422", rec.Code)
	}
}

func TestCreateHoneypot(t *testing.T) {
	// A filled honeypot is acknowledged with 201 and never touches the store.
	h := NewHandler(nil)
	rec := post(t, h, `{"email":"bot@spam.io","website":"http://spam"}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("honeypot: status %d, want 201", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), `"accepted"`) {
		t.Errorf("honeypot body %q, want status accepted", rec.Body.String())
	}
}