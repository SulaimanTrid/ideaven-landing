package project_test

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

// ---- build stream security (BATCH 7.10.1) ----------------------------------
//
// BuildStream is an expensive, side-effecting endpoint: it runs the build
// pipeline and records history. These tests pin the authorization contract:
// authentication is required, ownership is verified before any pipeline
// work or stream output, and a failed history write can never be reported
// to the client as a successful build.

// streamBuild performs a raw POST to the build-stream endpoint (the shared
// call helper insists on JSON responses, which SSE is not) and returns the
// status, content type, parsed SSE events, and the raw body.
func streamBuild(t *testing.T, h *harness, cookie *http.Cookie, projectID string, body map[string]any) (int, string, []map[string]any, string) {
	t.Helper()

	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal body: %v", err)
	}
	req, err := http.NewRequest(http.MethodPost, h.server.URL+"/api/projects/"+projectID+"/build/stream", bytes.NewReader(encoded))
	if err != nil {
		t.Fatalf("build request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	if cookie != nil {
		req.AddCookie(cookie)
	}
	res, err := h.server.Client().Do(req)
	if err != nil {
		t.Fatalf("build stream request: %v", err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatalf("read build stream body: %v", err)
	}
	return res.StatusCode, res.Header.Get("Content-Type"), parseSSEEvents(t, string(raw)), string(raw)
}

// parseSSEEvents decodes the `data:` frames of an SSE body. A non-SSE (JSON
// error) body simply yields no events.
func parseSSEEvents(t *testing.T, raw string) []map[string]any {
	t.Helper()
	var events []map[string]any
	for _, line := range strings.Split(raw, "\n") {
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		var ev map[string]any
		if err := json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &ev); err != nil {
			t.Fatalf("SSE data line is not JSON: %v (%q)", err, line)
		}
		events = append(events, ev)
	}
	return events
}

// resultEvent returns the terminal result event (ok is omitted from the
// wire when false, so absence also means failure).
func resultEvent(t *testing.T, events []map[string]any) map[string]any {
	t.Helper()
	for i := len(events) - 1; i >= 0; i-- {
		if events[i]["type"] == "result" {
			return events[i]
		}
	}
	t.Fatalf("no terminal result event in events %v", events)
	return nil
}

func resultOK(ev map[string]any) bool {
	ok, _ := ev["ok"].(bool)
	return ok
}

func countBuildRows(t *testing.T, h *harness, projectID string) int {
	t.Helper()
	var n int
	if err := h.db.QueryRow(`SELECT COUNT(*) FROM project_builds WHERE project_id = $1`, projectID).Scan(&n); err != nil {
		t.Fatalf("count build rows: %v", err)
	}
	return n
}

func manualBuildBody() map[string]any {
	return map[string]any{
		"origin": "manual",
		"files": []map[string]any{
			{"path": "src/app.ts", "content": "console.log('ready');\n"},
		},
	}
}

func errorPayload(t *testing.T, raw string) map[string]any {
	t.Helper()
	var payload map[string]any
	if err := json.Unmarshal([]byte(raw), &payload); err != nil {
		t.Fatalf("error body is not JSON: %v (%q)", err, raw)
	}
	return payload
}

func TestBuildStreamUnauthenticated(t *testing.T) {
	h := newHarness(t)
	owner := register(t, h, "owner@example.com", "owner")
	project := createProject(t, h, owner, "app", "Guarded Build")
	projectID := project["id"].(string)

	status, contentType, events, raw := streamBuild(t, h, nil, projectID, manualBuildBody())

	if status != http.StatusUnauthorized {
		t.Fatalf("unauthenticated build stream: status = %d, want 401; body %s", status, raw)
	}
	if strings.Contains(contentType, "text/event-stream") {
		t.Fatalf("unauthenticated request must not open a stream, Content-Type = %q", contentType)
	}
	if len(events) != 0 {
		t.Fatalf("unauthenticated request produced SSE events %v", events)
	}
	if code := errorCode(errorPayload(t, raw)); code != "UNAUTHORIZED" {
		t.Fatalf("error code = %q, want UNAUTHORIZED; body %s", code, raw)
	}
	if n := countBuildRows(t, h, projectID); n != 0 {
		t.Fatalf("unauthenticated request recorded %d builds, want 0", n)
	}
}

func TestBuildStreamOwnerSucceedsAndRecords(t *testing.T) {
	h := newHarness(t)
	owner := register(t, h, "owner@example.com", "owner")
	project := createProject(t, h, owner, "app", "Owned Build")
	projectID := project["id"].(string)

	status, contentType, events, raw := streamBuild(t, h, owner, projectID, manualBuildBody())

	if status != http.StatusOK {
		t.Fatalf("owner build stream: status = %d, want 200; body %s", status, raw)
	}
	if !strings.Contains(contentType, "text/event-stream") {
		t.Fatalf("owner build stream: Content-Type = %q, want SSE", contentType)
	}
	result := resultEvent(t, events)
	if !resultOK(result) {
		t.Fatalf("owner build result ok = %v, want true; result %v", result["ok"], result)
	}
	buildID, _ := result["buildId"].(string)
	if buildID == "" {
		t.Fatalf("owner build result missing buildId: %v", result)
	}
	if n := countBuildRows(t, h, projectID); n != 1 {
		t.Fatalf("owner build recorded %d rows, want 1", n)
	}

	res, payload := call(t, h, http.MethodGet, "/api/projects/"+projectID+"/builds", nil, owner)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("list builds: status = %d, payload %v", res.StatusCode, payload)
	}
	builds, _ := payload["builds"].([]any)
	if len(builds) != 1 {
		t.Fatalf("list builds returned %d records, want 1: %v", len(builds), payload)
	}
	record, _ := builds[0].(map[string]any)
	if record["buildId"] != buildID {
		t.Fatalf("listed buildId = %v, want streamed buildId %q", record["buildId"], buildID)
	}
	if record["status"] != "success" {
		t.Fatalf("listed build status = %v, want success", record["status"])
	}
}

func TestBuildStreamNonOwnerRejectedBeforePipeline(t *testing.T) {
	h := newHarness(t)
	owner := register(t, h, "owner@example.com", "owner")
	stranger := register(t, h, "stranger@example.com", "stranger")
	project := createProject(t, h, owner, "app", "Owner Only Build")
	projectID := project["id"].(string)

	status, contentType, events, raw := streamBuild(t, h, stranger, projectID, manualBuildBody())

	if status != http.StatusNotFound {
		t.Fatalf("non-owner build stream: status = %d, want 404; body %s", status, raw)
	}
	if strings.Contains(contentType, "text/event-stream") {
		t.Fatalf("non-owner request must be rejected before streaming, Content-Type = %q", contentType)
	}
	if len(events) != 0 {
		t.Fatalf("non-owner request produced SSE events %v; the pipeline must not have run", events)
	}
	if code := errorCode(errorPayload(t, raw)); code != "NOT_FOUND" {
		t.Fatalf("non-owner error code = %q, want NOT_FOUND; body %s", code, raw)
	}
	if n := countBuildRows(t, h, projectID); n != 0 {
		t.Fatalf("non-owner request recorded %d builds, want 0", n)
	}

	// The project itself is untouched: the owner can still build it.
	status, _, events, raw = streamBuild(t, h, owner, projectID, manualBuildBody())
	if status != http.StatusOK || !resultOK(resultEvent(t, events)) {
		t.Fatalf("owner build after rejection: status = %d, raw %s", status, raw)
	}
	if n := countBuildRows(t, h, projectID); n != 1 {
		t.Fatalf("after owner build rows = %d, want 1", n)
	}
}

func TestBuildStreamInvalidAndMissingProjectIDs(t *testing.T) {
	h := newHarness(t)
	owner := register(t, h, "owner@example.com", "owner")

	for _, id := range []string{"not-a-uuid", "11111111-1111-4111-8111-111111111111"} {
		status, contentType, events, raw := streamBuild(t, h, owner, id, manualBuildBody())
		if status != http.StatusNotFound {
			t.Fatalf("build stream id=%q: status = %d, want 404; body %s", id, status, raw)
		}
		if strings.Contains(contentType, "text/event-stream") {
			t.Fatalf("build stream id=%q must not open a stream, Content-Type = %q", id, contentType)
		}
		if len(events) != 0 {
			t.Fatalf("build stream id=%q produced SSE events %v", id, events)
		}
		if code := errorCode(errorPayload(t, raw)); code != "NOT_FOUND" {
			t.Fatalf("build stream id=%q error code = %q, want NOT_FOUND", id, code)
		}
	}
}

func TestBuildStreamAddBuildFailureIsReported(t *testing.T) {
	h := newHarness(t)
	owner := register(t, h, "owner@example.com", "owner")
	project := createProject(t, h, owner, "app", "Unrecordable Build")
	projectID := project["id"].(string)

	// Force every project_builds INSERT to fail (isolated scratch DB; the
	// trigger is dropped again below and in cleanup).
	if _, err := h.db.Exec(`CREATE OR REPLACE FUNCTION ideaven_test_fail_build_insert() RETURNS trigger AS $fn$ BEGIN RAISE EXCEPTION 'forced build-record failure (test)'; END; $fn$ LANGUAGE plpgsql`); err != nil {
		t.Fatalf("install failing trigger function: %v", err)
	}
	if _, err := h.db.Exec(`CREATE TRIGGER ideaven_test_fail_build_insert_trg BEFORE INSERT ON project_builds FOR EACH ROW EXECUTE FUNCTION ideaven_test_fail_build_insert()`); err != nil {
		t.Fatalf("install failing trigger: %v", err)
	}
	dropTrigger := func() {
		if _, err := h.db.Exec(`DROP TRIGGER IF EXISTS ideaven_test_fail_build_insert_trg ON project_builds`); err != nil {
			t.Fatalf("drop failing trigger: %v", err)
		}
		if _, err := h.db.Exec(`DROP FUNCTION IF EXISTS ideaven_test_fail_build_insert()`); err != nil {
			t.Fatalf("drop failing trigger function: %v", err)
		}
	}
	t.Cleanup(dropTrigger)

	status, contentType, events, raw := streamBuild(t, h, owner, projectID, manualBuildBody())
	if status != http.StatusOK || !strings.Contains(contentType, "text/event-stream") {
		t.Fatalf("build with failing history write: status = %d, Content-Type = %q; body %s", status, contentType, raw)
	}
	result := resultEvent(t, events)
	if resultOK(result) {
		t.Fatalf("unrecorded build reported success: %v", result)
	}
	errText, _ := result["error"].(string)
	if !strings.Contains(errText, "could not be saved to build history") {
		t.Fatalf("unrecorded build error = %q, want a save-history failure message; result %v", errText, result)
	}
	if n := countBuildRows(t, h, projectID); n != 0 {
		t.Fatalf("failed history write left %d rows, want 0 (no phantom record)", n)
	}

	// After the fault clears, the same project builds and records normally.
	dropTrigger()
	status, _, events, raw = streamBuild(t, h, owner, projectID, manualBuildBody())
	if status != http.StatusOK || !resultOK(resultEvent(t, events)) {
		t.Fatalf("build after fault cleared: status = %d, raw %s", status, raw)
	}
	if n := countBuildRows(t, h, projectID); n != 1 {
		t.Fatalf("after recovery rows = %d, want 1", n)
	}
}

func TestBuildStreamRepeatedRequestsConsistent(t *testing.T) {
	h := newHarness(t)
	owner := register(t, h, "owner@example.com", "owner")
	stranger := register(t, h, "stranger@example.com", "stranger")
	project := createProject(t, h, owner, "app", "Repeatable Build")
	projectID := project["id"].(string)

	for i := 0; i < 2; i++ {
		status, _, events, raw := streamBuild(t, h, owner, projectID, manualBuildBody())
		if status != http.StatusOK || !resultOK(resultEvent(t, events)) {
			t.Fatalf("owner build %d: status = %d, raw %s", i, status, raw)
		}
	}
	if n := countBuildRows(t, h, projectID); n != 2 {
		t.Fatalf("after two owner builds rows = %d, want 2", n)
	}

	for i := 0; i < 2; i++ {
		status, contentType, events, raw := streamBuild(t, h, stranger, projectID, manualBuildBody())
		if status != http.StatusNotFound || strings.Contains(contentType, "text/event-stream") || len(events) != 0 {
			t.Fatalf("non-owner build %d: status = %d, Content-Type = %q, events = %v, raw %s", i, status, contentType, events, raw)
		}
	}
	if n := countBuildRows(t, h, projectID); n != 2 {
		t.Fatalf("non-owner repeats changed row count to %d, want 2", n)
	}

	res, payload := call(t, h, http.MethodGet, "/api/projects/"+projectID+"/builds", nil, owner)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("list builds: status = %d, payload %v", res.StatusCode, payload)
	}
	if builds, _ := payload["builds"].([]any); len(builds) != 2 {
		t.Fatalf("listed builds = %d, want 2: %v", len(builds), payload)
	}
}
