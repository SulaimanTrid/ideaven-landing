package translate

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ideaven/apps/api/internal/httpx"
)

func TestTranslateCallsOfficialV2API(t *testing.T) {
	var gotPath, gotMethod, gotAuth, gotContentType string
	var body yandexRequest
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotMethod = r.Method
		gotAuth = r.Header.Get("Authorization")
		gotContentType = r.Header.Get("Content-Type")
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Errorf("decode body: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"translations":[{"text":"Halo dunia","detectedLanguageCode":"en"}]}`))
	}))
	defer server.Close()

	client := NewClient(Config{APIKey: "secret-key", FolderID: "folder-123", Endpoint: server.URL + "/translate/v2/translate"})
	result, err := client.Translate(context.Background(), Request{Text: "Hello world", SourceLang: "en", TargetLang: "id"})
	if err != nil {
		t.Fatalf("Translate: %v", err)
	}
	if result.TranslatedText != "Halo dunia" || result.DetectedLanguageCode != "en" {
		t.Fatalf("unexpected result: %+v", result)
	}
	if gotMethod != http.MethodPost || gotPath != "/translate/v2/translate" {
		t.Errorf("unexpected request: %s %s", gotMethod, gotPath)
	}
	if gotAuth != "Api-Key secret-key" {
		t.Errorf("unexpected Authorization header: %q", gotAuth)
	}
	if !strings.HasPrefix(gotContentType, "application/json") {
		t.Errorf("unexpected Content-Type: %q", gotContentType)
	}
	if body.FolderID != "folder-123" || body.TargetLanguageCode != "id" || body.SourceLanguageCode != "en" {
		t.Errorf("unexpected body: %+v", body)
	}
	if len(body.Texts) != 1 || body.Texts[0] != "Hello world" {
		t.Errorf("unexpected texts: %+v", body.Texts)
	}
}

func TestTranslateAutoSourceOmitsSourceLanguage(t *testing.T) {
	var body yandexRequest
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&body)
		_, _ = w.Write([]byte(`{"translations":[{"text":"Hello"}]}`))
	}))
	defer server.Close()
	client := NewClient(Config{APIKey: "k", FolderID: "f", Endpoint: server.URL})
	result, err := client.Translate(context.Background(), Request{Text: "Halo", SourceLang: "auto", TargetLang: "en"})
	if err != nil {
		t.Fatalf("Translate: %v", err)
	}
	if result.TranslatedText != "Hello" {
		t.Errorf("unexpected result: %+v", result)
	}
	if body.SourceLanguageCode != "" {
		t.Errorf("auto source must omit sourceLanguageCode, got %q", body.SourceLanguageCode)
	}
}

func TestTranslateValidationAndConfigurationErrors(t *testing.T) {
	client := NewClient(Config{APIKey: "secret-key", FolderID: "f", Endpoint: "http://127.0.0.1:1"})
	cases := []struct {
		name string
		req  Request
	}{
		{"empty text", Request{Text: "   ", TargetLang: "id"}},
		{"too long", Request{Text: strings.Repeat("a", MaxTextLength+1), TargetLang: "id"}},
		{"bad source", Request{Text: "Hi", SourceLang: "english!", TargetLang: "id"}},
		{"bad target", Request{Text: "Hi", TargetLang: "id id"}},
	}
	for _, tc := range cases {
		_, err := client.Translate(context.Background(), tc.req)
		var apiErr *httpx.Error
		if !errors.As(err, &apiErr) || apiErr.Status != http.StatusBadRequest {
			t.Errorf("%s: expected 400 validation error, got %v", tc.name, err)
		}
	}

	unconfigured := NewClient(Config{})
	_, err := unconfigured.Translate(context.Background(), Request{Text: "Hi", TargetLang: "id"})
	var apiErr *httpx.Error
	if !errors.As(err, &apiErr) || apiErr.Status != http.StatusServiceUnavailable || apiErr.Code != "TRANSLATION_NOT_CONFIGURED" {
		t.Errorf("expected TRANSLATION_NOT_CONFIGURED, got %v", err)
	}
}

func TestTranslateUpstreamErrorsDoNotExposeKey(t *testing.T) {
	cases := []struct {
		status   int
		code     string
		expected int
	}{
		{http.StatusUnauthorized, "TRANSLATION_AUTH_FAILED", http.StatusBadGateway},
		{http.StatusForbidden, "TRANSLATION_AUTH_FAILED", http.StatusBadGateway},
		{http.StatusTooManyRequests, httpx.CodeRateLimited, http.StatusTooManyRequests},
		{http.StatusBadRequest, httpx.CodeValidation, http.StatusBadRequest},
		{http.StatusInternalServerError, "TRANSLATION_FAILED", http.StatusBadGateway},
	}
	for _, tc := range cases {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(tc.status)
			_, _ = w.Write([]byte(`{"message":"upstream error mentioning secret-key-should-not-leak"}`))
		}))
		client := NewClient(Config{APIKey: "secret-key-should-not-leak", FolderID: "f", Endpoint: server.URL})
		_, err := client.Translate(context.Background(), Request{Text: "Hi", TargetLang: "id"})
		server.Close()
		var apiErr *httpx.Error
		if !errors.As(err, &apiErr) {
			t.Fatalf("status %d: expected API error, got %v", tc.status, err)
		}
		if apiErr.Status != tc.expected || apiErr.Code != tc.code {
			t.Errorf("status %d: expected %d/%s, got %d/%s", tc.status, tc.expected, tc.code, apiErr.Status, apiErr.Code)
		}
		if strings.Contains(apiErr.Message, "secret-key-should-not-leak") {
			t.Errorf("status %d: error message leaked the API key", tc.status)
		}
	}
}

func TestTranslateEmptyTranslationsFailsHonestly(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"translations":[]}`))
	}))
	defer server.Close()
	client := NewClient(Config{APIKey: "k", FolderID: "f", Endpoint: server.URL})
	_, err := client.Translate(context.Background(), Request{Text: "Hi", TargetLang: "id"})
	var apiErr *httpx.Error
	if !errors.As(err, &apiErr) || apiErr.Code != "TRANSLATION_FAILED" {
		t.Errorf("expected TRANSLATION_FAILED, got %v", err)
	}
}

func TestHandlerRequiresJSONAndReturnsResult(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"translations":[{"text":"Halo"}]}`))
	}))
	defer server.Close()
	handler := NewHandler(NewClient(Config{APIKey: "k", FolderID: "f", Endpoint: server.URL}))

	bad := httptest.NewRequest(http.MethodPost, "/api/translate", strings.NewReader(`{"text":"Hi","targetLang":"id"}`))
	bad.Header.Set("Content-Type", "text/plain")
	rec := httptest.NewRecorder()
	handler.Translate(rec, bad)
	if rec.Code != http.StatusUnsupportedMediaType {
		t.Errorf("expected 415 for non-JSON, got %d", rec.Code)
	}

	good := httptest.NewRequest(http.MethodPost, "/api/translate", strings.NewReader(`{"text":"Hi","sourceLang":"en","targetLang":"id"}`))
	good.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	handler.Translate(rec, good)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var payload Result
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if payload.TranslatedText != "Halo" {
		t.Errorf("unexpected payload: %+v", payload)
	}
}
