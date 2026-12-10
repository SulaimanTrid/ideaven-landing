package middleware

import (
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"
)

// mustCIDR parses a CIDR or returns a /32 (or /128) for a bare IP.
func mustCIDR(t *testing.T, s string) *net.IPNet {
	t.Helper()
	if _, n, err := net.ParseCIDR(s); err == nil {
		return n
	}
	ip := net.ParseIP(s)
	if ip == nil {
		t.Fatalf("bad test IP %q", s)
	}
	bits := 32
	if ip.To4() == nil {
		bits = 128
	}
	return &net.IPNet{IP: ip, Mask: net.CIDRMask(bits, bits)}
}

// sendOnce drives one request through the limiter and returns the status.
func sendOnce(h http.Handler, remoteAddr, xff string) int {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/auth/register", nil)
	req.RemoteAddr = remoteAddr
	if xff != "" {
		req.Header.Set("X-Forwarded-For", xff)
	}
	h.ServeHTTP(rec, req)
	return rec.Code
}

// The limiter must allow exactly max requests per IP per window, then 429 with
// a Retry-After header - the mechanism that protects /api/auth/register.
func TestRateLimiterBlocksAfterMax(t *testing.T) {
	const max = 5
	limiter := NewRateLimiter(max, time.Minute)
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	handler := limiter.Middleware(next)

	for i := 0; i < max; i++ {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/auth/register", nil)
		req.RemoteAddr = "203.0.113.7:1234"
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("request %d: status %d, want 200", i+1, rec.Code)
		}
	}

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/auth/register", nil)
	req.RemoteAddr = "203.0.113.7:1234"
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("status %d, want 429", rec.Code)
	}
	if rec.Header().Get("Retry-After") == "" {
		t.Fatal("missing Retry-After header")
	}
	if _, err := strconv.Atoi(rec.Header().Get("Retry-After")); err != nil {
		t.Fatalf("Retry-After not numeric: %q", rec.Header().Get("Retry-After"))
	}
}

// A different IP is unaffected (per-client isolation).
func TestRateLimiterIsolatesClients(t *testing.T) {
	limiter := NewRateLimiter(1, time.Minute)
	handler := limiter.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	send := func(ip string) int {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/", nil)
		req.RemoteAddr = ip + ":1"
		handler.ServeHTTP(rec, req)
		return rec.Code
	}
	if c := send("198.51.100.1"); c != http.StatusOK {
		t.Fatalf("first IP status %d", c)
	}
	if c := send("198.51.100.1"); c != http.StatusTooManyRequests {
		t.Fatalf("second same-IP status %d, want 429", c)
	}
	if c := send("198.51.100.2"); c != http.StatusOK {
		t.Fatalf("other IP status %d, want 200", c)
	}
}

// 1. Direct request with a spoofed X-Forwarded-For (peer NOT trusted): the
// header is ignored, so varying it cannot reset the per-IP counter.
func TestSpoofedForwardedForIgnoredWhenUntrusted(t *testing.T) {
	h := NewRateLimiter(3, time.Minute).Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	peer := "203.0.113.9:5000"
	for i := 0; i < 3; i++ {
		if c := sendOnce(h, peer, "1.2.3."+strconv.Itoa(i)); c != http.StatusOK {
			t.Fatalf("req %d status %d, want 200", i+1, c)
		}
	}
	// Same peer, brand-new spoofed header - still limited.
	if c := sendOnce(h, peer, "9.9.9.9"); c != http.StatusTooManyRequests {
		t.Fatalf("spoofed header bypassed limit: status %d, want 429", c)
	}
}

// 2. Request from a trusted proxy: X-Forwarded-For is honored per client.
func TestTrustedProxyHonorsForwardedFor(t *testing.T) {
	trusted := []*net.IPNet{mustCIDR(t, "10.0.0.0/8")}
	h := NewRateLimiterWithTrustedProxies(2, time.Minute, trusted).Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	proxy := "10.1.2.3:443"
	// Two different clients behind the proxy each get their own budget.
	if c := sendOnce(h, proxy, "198.51.100.1"); c != http.StatusOK {
		t.Fatalf("client A req1 status %d", c)
	}
	if c := sendOnce(h, proxy, "198.51.100.2"); c != http.StatusOK {
		t.Fatalf("client B req1 status %d", c)
	}
	if c := sendOnce(h, proxy, "198.51.100.1"); c != http.StatusOK {
		t.Fatalf("client A req2 status %d", c)
	}
	if c := sendOnce(h, proxy, "198.51.100.1"); c != http.StatusTooManyRequests {
		t.Fatalf("client A req3 status %d, want 429", c)
	}
	// Client B is unaffected by A exhausting its budget.
	if c := sendOnce(h, proxy, "198.51.100.2"); c != http.StatusOK {
		t.Fatalf("client B req2 status %d, want 200", c)
	}
}

// 3. Request from an UNTRUSTED proxy: forwarded header ignored, keyed by peer.
func TestUntrustedProxyForwardedForIgnored(t *testing.T) {
	trusted := []*net.IPNet{mustCIDR(t, "10.0.0.0/8")}
	h := NewRateLimiterWithTrustedProxies(2, time.Minute, trusted).Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	peer := "192.0.2.5:8080" // not in 10.0.0.0/8
	sendOnce(h, peer, "198.51.100.1")
	sendOnce(h, peer, "198.51.100.2")
	// Third request from same untrusted peer, new spoofed client - still limited.
	if c := sendOnce(h, peer, "198.51.100.3"); c != http.StatusTooManyRequests {
		t.Fatalf("untrusted proxy spoof bypassed limit: status %d", c)
	}
}

// 4. Multiple forwarded addresses: the right-most non-trusted hop is the client.
func TestMultipleForwardedHopsPicksRealClient(t *testing.T) {
	trusted := []*net.IPNet{mustCIDR(t, "10.0.0.0/8")}
	h := NewRateLimiterWithTrustedProxies(1, time.Minute, trusted).Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	proxy := "10.0.0.1:443"
	// chain: client, inner-proxy(trusted) - client is the left-most non-trusted.
	if c := sendOnce(h, proxy, "198.51.100.7, 10.0.0.9"); c != http.StatusOK {
		t.Fatalf("req1 status %d", c)
	}
	// Same real client, different inner proxy - still the same client budget.
	if c := sendOnce(h, proxy, "198.51.100.7, 10.0.0.8"); c != http.StatusTooManyRequests {
		t.Fatalf("real client not identified across hops: status %d, want 429", c)
	}
}

// 5. Missing or malformed forwarded header falls back to the socket peer.
func TestMalformedForwardedForFallsBackToPeer(t *testing.T) {
	trusted := []*net.IPNet{mustCIDR(t, "10.0.0.0/8")}
	h := NewRateLimiterWithTrustedProxies(5, time.Minute, trusted).Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	proxy := "10.0.0.1:443"
	if c := sendOnce(h, proxy, ""); c != http.StatusOK {
		t.Fatalf("missing header status %d", c)
	}
	if c := sendOnce(h, proxy, "not-an-ip, garbage"); c != http.StatusOK {
		t.Fatalf("malformed header status %d", c)
	}
}

// 6. Rate-limit isolation between legitimate client IPs behind one proxy.
func TestForwardedClientIsolation(t *testing.T) {
	trusted := []*net.IPNet{mustCIDR(t, "10.0.0.0/8")}
	h := NewRateLimiterWithTrustedProxies(1, time.Minute, trusted).Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	proxy := "10.0.0.1:443"
	if c := sendOnce(h, proxy, "198.51.100.20"); c != http.StatusOK {
		t.Fatalf("A req1 %d", c)
	}
	if c := sendOnce(h, proxy, "198.51.100.21"); c != http.StatusOK {
		t.Fatalf("B req1 %d (isolation broken)", c)
	}
	if c := sendOnce(h, proxy, "198.51.100.20"); c != http.StatusTooManyRequests {
		t.Fatalf("A req2 %d, want 429", c)
	}
}