package clouddb

import (
	"encoding/json"
	"testing"
	"time"
)

func TestValidateKey(t *testing.T) {
	ok := []string{"a", "score", "a.b-c_d", "K1"}
	for _, k := range ok {
		if err := validateKey(k); err != nil {
			t.Fatalf("key %q should be valid: %v", k, err)
		}
	}
	bad := []string{"", "has space", "bad!", string(make([]byte, 65))}
	for _, k := range bad {
		if err := validateKey(k); err == nil {
			t.Fatalf("key %q should be invalid", k)
		}
	}
}

func TestValidateValue(t *testing.T) {
	if err := validateValue(json.RawMessage(`{"a":1}`)); err != nil {
		t.Fatalf("object value should be valid: %v", err)
	}
	if err := validateValue(json.RawMessage(`not json`)); err == nil {
		t.Fatal("non-JSON value should be invalid")
	}
	if err := validateValue(json.RawMessage(``)); err == nil {
		t.Fatal("empty value should be invalid")
	}
	big := make([]byte, maxValueBytes+1)
	for i := range big {
		big[i] = ' '
	}
	if err := validateValue(json.RawMessage(big)); err == nil {
		t.Fatal("oversized value should be invalid")
	}
}

func TestNormalizeNS(t *testing.T) {
	if normalizeNS("") != "default" || normalizeNS("  ") != "default" {
		t.Fatal("empty namespace must normalize to default")
	}
	if normalizeNS(" ns ") != "ns" {
		t.Fatal("namespace must be trimmed")
	}
}

// The realtime hub delivers to subscribers and cleans up on cancel.
func TestHubSubscribePublish(t *testing.T) {
	h := newHub()
	ch, cancel := h.subscribe("p1", "s1")

	h.publish("p1", Event{Type: "put", Namespace: "ns", Key: "k", Value: json.RawMessage(`1`)})
	select {
	case ev := <-ch:
		if ev.Type != "put" || ev.Key != "k" {
			t.Fatalf("wrong event: %+v", ev)
		}
	case <-time.After(time.Second):
		t.Fatal("no event delivered")
	}

	// A different project's subscriber must not receive p1 events.
	other, cancelOther := h.subscribe("p2", "s2")
	h.publish("p1", Event{Type: "delete", Namespace: "ns", Key: "k"})
	select {
	case ev := <-other:
		t.Fatalf("p2 subscriber leaked p1 event: %+v", ev)
	case <-time.After(100 * time.Millisecond):
	}

	cancel()
	cancelOther()
	// After cancel the channel is closed (drain any buffered events first).
	for range ch {
	}
	if _, open := <-ch; open {
		t.Fatal("channel should be closed after cancel")
	}
}

// A slow subscriber does not block the publisher (backpressure drop).
func TestHubBackpressure(t *testing.T) {
	h := newHub()
	_, cancel := h.subscribe("p1", "slow")
	defer cancel()
	done := make(chan struct{})
	go func() {
		for i := 0; i < 100; i++ {
			h.publish("p1", Event{Type: "put", Key: "k"})
		}
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("publish blocked on a full subscriber buffer")
	}
}