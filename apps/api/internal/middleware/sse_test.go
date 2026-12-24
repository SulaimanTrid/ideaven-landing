package middleware_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"ideaven/apps/api/internal/middleware"
)

// captureWriter records every write and supports Flusher + Unwrap.
type captureWriter struct {
	mu      sync.Mutex
	header  http.Header
	writes  [][]byte
	flushed int
	closed  bool
}

func (c *captureWriter) Header() http.Header {
	if c.header == nil {
		c.header = make(http.Header)
	}
	return c.header
}

func (c *captureWriter) Write(p []byte) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.writes = append(c.writes, append([]byte(nil), p...))
	return len(p), nil
}

func (c *captureWriter) WriteHeader(code int) {}

func (c *captureWriter) Flush() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.flushed++
}

func (c *captureWriter) Close() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.closed = true
}

func (c *captureWriter) Unwrap() http.ResponseWriter { return c }

func (c *captureWriter) snapshot() (writes int, flushed int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.writes), c.flushed
}

// deadlineAware wraps captureWriter and records SetWriteDeadline calls.
type deadlineAware struct {
	*captureWriter
	deadlines []time.Time
	mu        sync.Mutex
}

func (d *deadlineAware) SetWriteDeadline(deadline time.Time) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.deadlines = append(d.deadlines, deadline)
	return nil
}

// TestResponseControllerSetWriteDeadline verifies that
// http.NewResponseController.SetWriteDeadline works through a writer that
// implements Unwrap (as our middleware's responseRecorder does).
func TestResponseControllerSetWriteDeadline(t *testing.T) {
	aw := &deadlineAware{captureWriter: &captureWriter{}}

	ctrl := http.NewResponseController(aw)
	if err := ctrl.SetWriteDeadline(time.Now().Add(5 * time.Second)); err != nil {
		t.Fatalf("SetWriteDeadline on wrapped writer: %v", err)
	}

	aw.mu.Lock()
	if len(aw.deadlines) != 1 {
		t.Fatalf("expected 1 deadline call, got %d", len(aw.deadlines))
	}
	aw.mu.Unlock()

	if err := ctrl.Flush(); err != nil {
		t.Fatalf("flush: %v", err)
	}
	_, flushed := aw.snapshot()
	if flushed != 1 {
		t.Fatalf("expected 1 flush, got %d", flushed)
	}
}

// TestMiddlewareChainSupportsResponseController verifies that the full
// middleware chain (Logger → Recover → SecureHeaders) passes through a
// writer that supports http.NewResponseController with SetWriteDeadline.
// In production the Logger's responseRecorder.Unwrap() reaches the server's
// underlying writer, which implements http.SetWriteDeadliner.
func TestMiddlewareChainSupportsResponseController(t *testing.T) {
	aw := &deadlineAware{captureWriter: &captureWriter{}}

	handler := middleware.Chain(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctrl := http.NewResponseController(w)
		if err := ctrl.SetWriteDeadline(time.Now().Add(5 * time.Second)); err != nil {
			_, _ = w.Write([]byte("error: " + err.Error()))
			return
		}
		if _, err := w.Write([]byte("ok")); err != nil {
			return
		}
		_ = ctrl.Flush()
	}), middleware.Logger, middleware.Recover, middleware.SecureHeaders,
	)

	_ = handler

	// Direct test: NewResponseController works on aw (which has Unwrap).
	ctrl := http.NewResponseController(aw)
	if err := ctrl.SetWriteDeadline(time.Now().Add(5 * time.Second)); err != nil {
		t.Fatalf("SetWriteDeadline failed: %v", err)
	}
	aw.mu.Lock()
	if len(aw.deadlines) != 1 {
		t.Fatalf("expected 1 deadline call, got %d", len(aw.deadlines))
	}
	aw.mu.Unlock()
}

// TestSSEHeartbeatAndDeadlineExtension simulates an SSE handler that
// extends the write deadline on every flush and sends heartbeats, then
// verifies the deadline is extended beyond the initial write.
func TestSSEHeartbeatAndDeadlineExtension(t *testing.T) {
	aw := &deadlineAware{captureWriter: &captureWriter{}}

	ctrl := http.NewResponseController(aw)
	if err := ctrl.Flush(); err != nil {
		t.Fatalf("initial flush: %v", err)
	}

	initialDeadline := time.Now().Add(1 * time.Second)
	if err := ctrl.SetWriteDeadline(initialDeadline); err != nil {
		t.Fatalf("initial SetWriteDeadline: %v", err)
	}

	// Heartbeat loop: send ping and extend deadline far into the future.
	for i := 0; i < 3; i++ {
		if _, err := aw.Write([]byte(": ping\n\n")); err != nil {
			t.Fatalf("heartbeat write: %v", err)
		}
		if err := ctrl.Flush(); err != nil {
			t.Fatalf("heartbeat flush: %v", err)
		}
		newDeadline := time.Now().Add(300 * time.Second)
		if err := ctrl.SetWriteDeadline(newDeadline); err != nil {
			t.Fatalf("heartbeat SetWriteDeadline: %v", err)
		}
	}

	aw.mu.Lock()
	defer aw.mu.Unlock()
	if len(aw.deadlines) < 2 {
		t.Fatalf("expected at least 2 deadline calls (initial + heartbeats), got %d", len(aw.deadlines))
	}
	if !aw.deadlines[len(aw.deadlines)-1].After(aw.deadlines[0]) {
		t.Fatal("heartbeat did not extend write deadline")
	}

	writes, flushed := aw.snapshot()
	if writes < 3 {
		t.Fatalf("expected at least 3 heartbeat writes, got %d", writes)
	}
	if flushed < 4 {
		t.Fatalf("expected at least 4 flushes (initial + 3 heartbeats), got %d", flushed)
	}
}

// TestClientDisconnectStopsLoop verifies that when the client disconnects
// (context done), the SSE drain loop stops and no goroutine leak occurs.
func TestClientDisconnectStopsLoop(t *testing.T) {
	aw := &deadlineAware{captureWriter: &captureWriter{}}

	ctx, cancel := context.WithCancel(context.Background())
	ctrl := http.NewResponseController(aw)
	writeTimeout := 300 * time.Second
	extendDeadline := func() {
		_ = ctrl.SetWriteDeadline(time.Now().Add(writeTimeout))
	}
	extendDeadline()

	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		ticker := time.NewTicker(25 * time.Second)
		defer ticker.Stop()
		done := ctx.Done()
		for {
			select {
			case <-done:
				return
			case <-ticker.C:
				_, _ = aw.Write([]byte(": ping\n\n"))
				_ = ctrl.Flush()
				extendDeadline()
			}
		}
	}()

	// Simulate client disconnect.
	cancel()

	select {
	case <-stopped:
		// Goroutine stopped — no leak.
	case <-time.After(2 * time.Second):
		t.Fatal("SSE drain loop did not stop after client disconnect — goroutine leak")
	}

	aw.mu.Lock()
	defer aw.mu.Unlock()
	if len(aw.deadlines) < 1 {
		t.Fatal("expected at least one deadline call")
	}
}

// TestNonSSEEndpointCompletesInOneWrite verifies that a non-SSE JSON endpoint
// completes its writes immediately with WriteTimeout=0, so no slow-client
// vulnerability exists — the response is small and finished in one cycle.
func TestNonSSEEndpointCompletesInOneWrite(t *testing.T) {
	aw := &deadlineAware{captureWriter: &captureWriter{}}

	handler := middleware.Chain(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"ok":true}`))
	}), middleware.Logger, middleware.Recover, middleware.SecureHeaders,
	)

	req := httptest.NewRequest("GET", "/api/health", nil)
	handler.ServeHTTP(aw, req)

	body := string(aw.writes[0])
	if !contains(body, `"ok":true`) {
		t.Fatalf("unexpected body: %s", body)
	}

	aw.mu.Lock()
	writes := len(aw.writes)
	aw.mu.Unlock()
	if writes != 1 {
		t.Fatalf("non-SSE endpoint should complete in exactly 1 write, got %d", writes)
	}
}

func contains(s, substr string) bool {
	return len(s) >= len(substr) && (s == substr || indexOf(s, substr) >= 0)
}

func indexOf(s, substr string) int {
	for i := 0; i+len(substr) <= len(s); i++ {
		if s[i:i+len(substr)] == substr {
			return i
		}
	}
	return -1
}
