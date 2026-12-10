package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOpenAIDetailedDecodesUsageAndCost(t *testing.T) {
	var gotAuth, gotBody string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		buf := make([]byte, r.ContentLength)
		_, _ = r.Body.Read(buf)
		gotBody = string(buf)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id":    "gen-123",
			"model": "z-ai/glm-5.3-flash",
			"choices": []map[string]any{{
				"message":       map[string]string{"content": "OK"},
				"finish_reason": "stop",
			}},
			"usage": map[string]any{
				"prompt_tokens":     12,
				"completion_tokens": 1,
				"total_tokens":      13,
				"completion_tokens_details": map[string]any{"reasoning_tokens": 0},
				"cost": 0.000021,
			},
		})
	}))
	defer srv.Close()

	p := &openAIProvider{name: "openrouter", key: "secret-key", base: srv.URL, model: "z-ai/glm-5.3-flash", client: srv.Client()}
	res, err := p.CompleteDetailed(context.Background(), "sys", "user", 16)
	if err != nil {
		t.Fatalf("CompleteDetailed: %v", err)
	}
	if gotAuth != "Bearer secret-key" {
		t.Fatalf("auth header = %q", gotAuth)
	}
	if !strings.Contains(gotBody, `"max_tokens":16`) {
		t.Fatalf("max_tokens not sent: %s", gotBody)
	}
	if res.Text != "OK" || res.Model != "z-ai/glm-5.3-flash" || res.RequestID != "gen-123" {
		t.Fatalf("result = %+v", res)
	}
	if res.Usage.PromptTokens != 12 || res.Usage.CompletionTokens != 1 || res.Usage.TotalTokens != 13 {
		t.Fatalf("usage = %+v", res.Usage)
	}
	if !res.Usage.CostKnown || res.Usage.CostUSD != 0.000021 {
		t.Fatalf("cost = %+v", res.Usage)
	}
}

func TestOpenAIDetailedPermanentAuthErrorNotRetryable(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"bad key"}`))
	}))
	defer srv.Close()
	p := &openAIProvider{name: "openrouter", key: "k", base: srv.URL, model: "m", client: srv.Client()}
	_, err := p.CompleteDetailed(context.Background(), "s", "u", 0)
	pe, ok := err.(*ProviderError)
	if !ok {
		t.Fatalf("expected *ProviderError, got %T", err)
	}
	if pe.Kind != "auth" || pe.Retryable {
		t.Fatalf("auth error must be non-retryable: %+v", pe)
	}
}

// fakeSwitcher is a DetailedProvider + ModelSwitcher for handler routing tests.
// All model-clones share one recorder so call order is observable.
type fakeRec struct {
	calls      []string
	byModel    map[string]Result
	errByModel map[string]error
}

type fakeSwitcher struct {
	model string
	rec   *fakeRec
}

func (f *fakeSwitcher) Name() string  { return "openrouter" }
func (f *fakeSwitcher) Model() string { return f.model }
func (f *fakeSwitcher) Complete(context.Context, string, string) (string, error) {
	return "", nil
}
func (f *fakeSwitcher) ForModel(model string) DetailedProvider {
	return &fakeSwitcher{model: model, rec: f.rec}
}
func (f *fakeSwitcher) CompleteDetailed(_ context.Context, _, _ string, _ int) (Result, error) {
	f.rec.calls = append(f.rec.calls, f.model)
	if f.rec.errByModel != nil {
		if err := f.rec.errByModel[f.model]; err != nil {
			return Result{}, err
		}
	}
	if f.rec.byModel != nil {
		if r, ok := f.rec.byModel[f.model]; ok {
			return r, nil
		}
	}
	return Result{Text: "x", Model: f.model}, nil
}

func newRoutingHandler(p Provider, cfg RouterConfig) *Handler {
	h := NewHandler(p, nil, nil, CookieConfig{Name: "x"}, WithRouter(cfg))
	return h
}

func TestHandlerRoutesToTierModel(t *testing.T) {
	cfg := LoadRouterConfig(func(string) string { return "" })
	fs := &fakeSwitcher{model: "base", rec: &fakeRec{}}
	h := newRoutingHandler(fs, cfg)
	body := &commandRequest{Prompt: "create a component", Tier: "standard"}
	_, meta, herr := h.complete(context.Background(), "u", body, "ctx")
	if herr != nil {
		t.Fatalf("complete: %v", herr)
	}
	if meta.Tier != string(TierStandard) {
		t.Fatalf("tier = %q", meta.Tier)
	}
	if len(fs.rec.calls) == 0 || fs.rec.calls[0] != cfg.ModelFor(TierStandard) {
		t.Fatalf("provider not switched to standard model: %v", fs.rec.calls)
	}
}

func TestHandlerFallbackOnlyOnModelUnavailable(t *testing.T) {
	cfg := LoadRouterConfig(func(string) string { return "" })
	cfg.Fallbacks[TierEconomy] = []string{"safe/fallback"}
	fs := &fakeSwitcher{model: "base", rec: &fakeRec{
		errByModel: map[string]error{
			cfg.ModelFor(TierEconomy): &ProviderError{Kind: "model_unavailable", Status: 404},
		},
		byModel: map[string]Result{"safe/fallback": {Text: "ok", Model: "safe/fallback"}},
	}}
	h := newRoutingHandler(fs, cfg)
	body := &commandRequest{Prompt: "rename the title", Tier: "economy"}
	_, meta, herr := h.complete(context.Background(), "u", body, "ctx")
	if herr != nil {
		t.Fatalf("fallback should succeed: %v", herr)
	}
	if meta.Model != "safe/fallback" {
		t.Fatalf("fallback model not served: %+v", meta)
	}
}

func TestHandlerNoFallbackOnAuthError(t *testing.T) {
	cfg := LoadRouterConfig(func(string) string { return "" })
	cfg.Fallbacks[TierEconomy] = []string{"safe/fallback"}
	fs := &fakeSwitcher{model: "base", rec: &fakeRec{
		errByModel: map[string]error{
			cfg.ModelFor(TierEconomy): &ProviderError{Kind: "auth", Status: 401},
		},
	}}
	h := newRoutingHandler(fs, cfg)
	body := &commandRequest{Prompt: "rename the title", Tier: "economy"}
	_, _, herr := h.complete(context.Background(), "u", body, "ctx")
	if herr == nil {
		t.Fatal("auth error must surface, not fall back")
	}
	if len(fs.rec.calls) != 1 {
		t.Fatalf("auth error must not trigger fallback calls: %v", fs.rec.calls)
	}
}

func TestHandlerExpertGated(t *testing.T) {
	cfg := LoadRouterConfig(func(string) string { return "" })
	cfg.ExpertAllowed = false
	fs := &fakeSwitcher{model: "base", rec: &fakeRec{}}
	h := newRoutingHandler(fs, cfg)
	body := &commandRequest{Prompt: "anything", Tier: "expert"}
	if _, _, herr := h.complete(context.Background(), "u", body, "ctx"); herr == nil {
		t.Fatal("expert must be rejected when not allowed")
	}
}
