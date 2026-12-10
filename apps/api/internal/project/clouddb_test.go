package project_test

import (
	"bufio"
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"ideaven/apps/api/internal/project"
)

// clouddbAuthorizer adapts the project service to clouddb.Authorizer.
type clouddbAuthorizer struct{ projects *project.Service }

func (a clouddbAuthorizer) AuthorizeProject(ctx context.Context, ownerID, projectID string) error {
	_, err := a.projects.Get(ctx, ownerID, projectID)
	return err
}

// BATCH 7.4.7: CloudDB HTTP contract — store/get/update/delete/has/query,
// validation, quotas, ownership and cross-user/project isolation.
func TestCloudDBContract(t *testing.T) {
	h := newHarness(t)
	cookie := register(t, h, "cld@example.com", "clduser")
	created := createProject(t, h, cookie, "app", "CloudDB Fixture")
	id, _ := created["id"].(string)
	base := "/api/projects/" + id + "/clouddb"

	// Store a number.
	res, body := call(t, h, http.MethodPost, base,
		map[string]any{"namespace": "ns", "key": "score", "value": 42}, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("store = %d (%v)", res.StatusCode, body)
	}
	// Get it back.
	res, body = call(t, h, http.MethodGet, base+"/score?namespace=ns", nil, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("get = %d (%v)", res.StatusCode, body)
	}
	entry, _ := body["entry"].(map[string]any)
	if entry["key"] != "score" {
		t.Fatalf("get payload wrong: %v", body)
	}

	// Update (PUT) replaces the value.
	res, _ = call(t, h, http.MethodPut, base+"/score?namespace=ns",
		map[string]any{"value": 43}, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("update = %d", res.StatusCode)
	}
	res, body = call(t, h, http.MethodGet, base+"/score?namespace=ns", nil, cookie)
	entry, _ = body["entry"].(map[string]any)
	if entry["value"].(float64) != 43 {
		t.Fatalf("update not applied: %v", entry)
	}

	// Has.
	res, body = call(t, h, http.MethodGet, base+"/score/exists?namespace=ns", nil, cookie)
	if res.StatusCode != http.StatusOK || body["exists"] != true {
		t.Fatalf("exists = %d %v", res.StatusCode, body)
	}

	// Query (list).
	res, body = call(t, h, http.MethodGet, base+"?namespace=ns", nil, cookie)
	entries, _ := body["entries"].([]any)
	if res.StatusCode != http.StatusOK || len(entries) != 1 {
		t.Fatalf("list = %d %v", res.StatusCode, body)
	}

	// Missing key → 404.
	res, _ = call(t, h, http.MethodGet, base+"/nope?namespace=ns", nil, cookie)
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("missing key = %d, want 404", res.StatusCode)
	}

	// Invalid key → 400.
	res, _ = call(t, h, http.MethodPost, base, map[string]any{"key": "bad key!", "value": 1}, cookie)
	if res.StatusCode != http.StatusBadRequest {
		t.Fatalf("invalid key = %d, want 400", res.StatusCode)
	}
	// Invalid value (non-JSON) is rejected at the transport/decoder and covered
	// at the unit level (TestValidateValue); over HTTP any valid JSON is a value.
	// Oversized value (> 64 KB) → 400.
	big := make([]byte, 70<<10)
	for i := range big {
		big[i] = 'a'
	}
	res, _ = call(t, h, http.MethodPost, base, map[string]any{"key": "big", "value": string(big)}, cookie)
	if res.StatusCode != http.StatusBadRequest && res.StatusCode != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized = %d, want 400/413", res.StatusCode)
	}

	// Delete.
	res, _ = call(t, h, http.MethodDelete, base+"/score?namespace=ns", nil, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("delete = %d", res.StatusCode)
	}
	res, _ = call(t, h, http.MethodGet, base+"/score?namespace=ns", nil, cookie)
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("get after delete = %d, want 404", res.StatusCode)
	}

	// Unauthorized project (no session) → 401.
	res, _ = call(t, h, http.MethodGet, base+"?namespace=ns", nil, nil)
	if res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("no-session = %d, want 401", res.StatusCode)
	}

	// Cross-user isolation: another account cannot read or write.
	other := register(t, h, "cld2@example.com", "clduser2")
	res, _ = call(t, h, http.MethodPost, base, map[string]any{"key": "x", "value": 1}, other)
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("cross-user write = %d, want 404", res.StatusCode)
	}
	res, _ = call(t, h, http.MethodGet, base+"?namespace=ns", nil, other)
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("cross-user read = %d, want 404", res.StatusCode)
	}
}

// Realtime: an authenticated SSE subscriber receives a change event when a
// value is stored, and an unauthorized client is rejected before subscribing.
func TestCloudDBRealtime(t *testing.T) {
	h := newHarness(t)
	cookie := register(t, h, "cldrt@example.com", "cldrtuser")
	created := createProject(t, h, cookie, "app", "Realtime Fixture")
	id, _ := created["id"].(string)
	base := h.server.URL + "/api/projects/" + id + "/clouddb"

	// Unauthorized (no cookie) is rejected before the stream opens.
	req, _ := http.NewRequest(http.MethodGet, base+"/events?namespace=ns", nil)
	res, err := h.server.Client().Do(req)
	if err != nil {
		t.Fatalf("events request: %v", err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("unauthorized events = %d, want 401", res.StatusCode)
	}

	// Authorized subscriber.
	req, _ = http.NewRequest(http.MethodGet, base+"/events?namespace=ns", nil)
	req.AddCookie(cookie)
	res, err = h.server.Client().Do(req)
	if err != nil {
		t.Fatalf("events request: %v", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("events = %d, want 200", res.StatusCode)
	}

	// Store a value; the subscriber should receive a put event.
	go func() {
		call(t, h, http.MethodPost, "/api/projects/"+id+"/clouddb",
			map[string]any{"namespace": "ns", "key": "live", "value": 7}, cookie)
	}()

	reader := bufio.NewReader(res.Body)
	deadline := time.After(3 * time.Second)
	for {
		lineCh := make(chan string, 1)
		go func() { l, _ := reader.ReadString('\n'); lineCh <- l }()
		select {
		case line := <-lineCh:
			if strings.HasPrefix(line, "data: ") && strings.Contains(line, `"type":"put"`) && strings.Contains(line, `"key":"live"`) {
				return // success
			}
		case <-deadline:
			t.Fatal("no realtime put event received within 3s")
		}
	}
}
func TestCloudDBProjectIsolation(t *testing.T) {
	h := newHarness(t)
	cookie := register(t, h, "cld3@example.com", "clduser3")
	a := createProject(t, h, cookie, "app", "Iso A")
	b := createProject(t, h, cookie, "app", "Iso B")
	aid, _ := a["id"].(string)
	bid, _ := b["id"].(string)

	res, _ := call(t, h, http.MethodPost, "/api/projects/"+aid+"/clouddb",
		map[string]any{"key": "k", "value": "A"}, cookie)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("store A = %d", res.StatusCode)
	}
	// B must not see A's key.
	res, _ = call(t, h, http.MethodGet, "/api/projects/"+bid+"/clouddb/k", nil, cookie)
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("project B saw A's key = %d, want 404", res.StatusCode)
	}
}