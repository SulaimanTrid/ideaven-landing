// Package translate proxies Yandex Translate (Yandex Cloud Translate API v2)
// for the yandex-translate component. The API key lives only in the server
// environment: it is never sent to a browser, stored in a Project IR, or
// embedded in an export.
package translate

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"ideaven/apps/api/internal/httpx"
)

// DefaultEndpoint is the official Yandex Cloud Translate v2 REST endpoint.
const DefaultEndpoint = "https://translate.api.cloud.yandex.net/translate/v2/translate"

// MaxTextLength bounds one translation request.
const MaxTextLength = 10000

// Config holds the server-side Yandex Translate settings.
type Config struct {
	APIKey   string
	FolderID string
	Endpoint string
}

// Client calls the official Yandex Cloud Translate v2 API.
type Client struct {
	apiKey   string
	folderID string
	endpoint string
	http     *http.Client
}

// NewClient builds a client. An empty API key or folder ID leaves the client
// unconfigured: Translate returns a clear configuration error, never a fake
// translation.
func NewClient(cfg Config) *Client {
	endpoint := strings.TrimSpace(cfg.Endpoint)
	if endpoint == "" {
		endpoint = DefaultEndpoint
	}
	return &Client{
		apiKey:   strings.TrimSpace(cfg.APIKey),
		folderID: strings.TrimSpace(cfg.FolderID),
		endpoint: endpoint,
		http:     &http.Client{Timeout: 20 * time.Second},
	}
}

// Configured reports whether both server-side credentials are present.
func (c *Client) Configured() bool {
	return c != nil && c.apiKey != "" && c.folderID != ""
}

// Request is one validated translation request.
type Request struct {
	Text       string `json:"text"`
	SourceLang string `json:"sourceLang"`
	TargetLang string `json:"targetLang"`
}

// Result is the translated output.
type Result struct {
	TranslatedText       string `json:"translatedText"`
	DetectedLanguageCode string `json:"detectedLanguageCode,omitempty"`
}

type yandexRequest struct {
	FolderID           string   `json:"folderId"`
	Texts              []string `json:"texts"`
	TargetLanguageCode string   `json:"targetLanguageCode"`
	SourceLanguageCode string   `json:"sourceLanguageCode,omitempty"`
}

type yandexResponse struct {
	Translations []struct {
		Text                 string `json:"text"`
		DetectedLanguageCode string `json:"detectedLanguageCode"`
	} `json:"translations"`
	Message string `json:"message"`
}

// ValidateLanguage accepts ISO-style language codes like "en", "id", or
// "pt-BR". "auto" is accepted for the source language only and becomes an
// omitted sourceLanguageCode (Yandex detects the language).
func ValidateLanguage(raw string, allowAuto bool) (string, error) {
	lang := strings.ToLower(strings.TrimSpace(raw))
	if (lang == "auto" || lang == "") && allowAuto {
		return "", nil
	}
	if len(lang) < 2 || len(lang) > 7 {
		return "", fmt.Errorf("invalid language code")
	}
	parts := strings.Split(lang, "-")
	if len(parts) > 2 {
		return "", fmt.Errorf("invalid language code")
	}
	for i, part := range parts {
		if i == 0 {
			if len(part) != 2 {
				return "", fmt.Errorf("invalid language code")
			}
		} else if len(part) < 2 || len(part) > 4 {
			return "", fmt.Errorf("invalid language code")
		}
		for _, r := range part {
			if r < 'a' || r > 'z' {
				return "", fmt.Errorf("invalid language code")
			}
		}
	}
	return lang, nil
}

// Translate validates the request and calls the official Yandex Cloud
// Translate v2 API. Error messages never include the API key or raw upstream
// response bodies.
func (c *Client) Translate(ctx context.Context, req Request) (Result, error) {
	text := strings.TrimSpace(req.Text)
	if text == "" {
		return Result{}, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Enter text to translate.").
			WithDetails(httpx.FieldError{Field: "text", Message: "Text is required."})
	}
	if len([]rune(text)) > MaxTextLength {
		return Result{}, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Text is too long to translate.").
			WithDetails(httpx.FieldError{Field: "text", Message: fmt.Sprintf("Keep the text under %d characters.", MaxTextLength)})
	}
	source, err := ValidateLanguage(req.SourceLang, true)
	if err != nil {
		return Result{}, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Invalid source language.").
			WithDetails(httpx.FieldError{Field: "sourceLang", Message: "Use a language code such as en or id."})
	}
	target, err := ValidateLanguage(req.TargetLang, false)
	if err != nil || target == "" {
		return Result{}, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Invalid target language.").
			WithDetails(httpx.FieldError{Field: "targetLang", Message: "Use a language code such as en or id."})
	}
	if !c.Configured() {
		return Result{}, httpx.Errorf(http.StatusServiceUnavailable, "TRANSLATION_NOT_CONFIGURED",
			"Translation is not configured on this server. Set YANDEX_TRANSLATE_API_KEY and YANDEX_TRANSLATE_FOLDER_ID.")
	}

	payload, err := json.Marshal(yandexRequest{
		FolderID:           c.folderID,
		Texts:              []string{text},
		TargetLanguageCode: target,
		SourceLanguageCode: source,
	})
	if err != nil {
		return Result{}, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal, "Could not prepare the translation request.")
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint, bytes.NewReader(payload))
	if err != nil {
		return Result{}, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal, "Could not prepare the translation request.")
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Api-Key "+c.apiKey)

	res, err := c.http.Do(httpReq)
	if err != nil {
		return Result{}, httpx.Errorf(http.StatusBadGateway, "TRANSLATION_UNAVAILABLE",
			"Could not reach the translation service. Check the server connection and try again.")
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if err != nil {
		return Result{}, httpx.Errorf(http.StatusBadGateway, "TRANSLATION_UNAVAILABLE",
			"Could not read the translation response. Try again.")
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		switch {
		case res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden:
			return Result{}, httpx.Errorf(http.StatusBadGateway, "TRANSLATION_AUTH_FAILED",
				"The translation service rejected its server credentials. Check the server configuration.")
		case res.StatusCode == http.StatusTooManyRequests:
			return Result{}, httpx.Errorf(http.StatusTooManyRequests, httpx.CodeRateLimited,
				"Translation is busy right now. Try again in a moment.")
		case res.StatusCode == http.StatusBadRequest:
			return Result{}, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation,
				"The translation service could not translate this request. Check the language codes and text.")
		default:
			return Result{}, httpx.Errorf(http.StatusBadGateway, "TRANSLATION_FAILED",
				fmt.Sprintf("The translation service returned an error (HTTP %d). Try again.", res.StatusCode))
		}
	}
	var parsed yandexResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return Result{}, httpx.Errorf(http.StatusBadGateway, "TRANSLATION_FAILED",
			"The translation service returned an unreadable response. Try again.")
	}
	if len(parsed.Translations) == 0 {
		return Result{}, httpx.Errorf(http.StatusBadGateway, "TRANSLATION_FAILED",
			"The translation service returned no translated text. Try again.")
	}
	return Result{
		TranslatedText:       parsed.Translations[0].Text,
		DetectedLanguageCode: parsed.Translations[0].DetectedLanguageCode,
	}, nil
}

// Handler adapts Client to HTTP. The route is intentionally usable without a
// session: published apps and Android exports call it, protected by the route
// rate limiter and the server-side key.
type Handler struct {
	client *Client
}

// NewHandler wires a Handler.
func NewHandler(client *Client) *Handler {
	return &Handler{client: client}
}

// Translate handles POST /api/translate.
func (h *Handler) Translate(w http.ResponseWriter, r *http.Request) {
	var req Request
	if err := httpx.DecodeJSON(w, r, &req, 64<<10); err != nil {
		httpx.WriteError(w, err)
		return
	}
	result, err := h.client.Translate(r.Context(), req)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, result)
}
