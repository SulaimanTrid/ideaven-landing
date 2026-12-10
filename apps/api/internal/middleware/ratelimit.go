package middleware

import (
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// rateBucket counts hits inside one fixed window.
type rateBucket struct {
	windowStart time.Time
	count       int
}

// RateLimiter is a per-client fixed-window counter. It is in-memory, so the
// limit applies per API instance — appropriate for Phase 2's single-node
// deployment; a shared store becomes worthwhile once the API scales out.
type RateLimiter struct {
	mu      sync.Mutex
	buckets map[string]*rateBucket
	max     int
	window  time.Duration
	now     func() time.Time
	// trusted lists the proxy networks whose X-Forwarded-For may be honored.
	// nil/empty means the direct socket peer is always the client identity.
	trusted []*net.IPNet
}

// NewRateLimiter allows max requests per window per client IP. It trusts no
// proxy: forwarded-for headers are ignored and the socket peer is used. This is
// the safe default; use NewRateLimiterWithTrustedProxies behind a known proxy.
func NewRateLimiter(max int, window time.Duration) *RateLimiter {
	return NewRateLimiterWithTrustedProxies(max, window, nil)
}

// NewRateLimiterWithTrustedProxies allows max requests per window per client,
// honoring X-Forwarded-For only when the request's direct peer is inside one of
// the trusted networks. Requests from anywhere else are keyed by their socket
// peer, so an untrusted client cannot evade the limit by spoofing the header.
func NewRateLimiterWithTrustedProxies(max int, window time.Duration, trusted []*net.IPNet) *RateLimiter {
	limiter := &RateLimiter{
		buckets: make(map[string]*rateBucket),
		max:     max,
		window:  window,
		now:     time.Now,
		trusted: trusted,
	}
	go limiter.sweep()
	return limiter
}

// Middleware enforces the limit, answering 429 with a Retry-After header.
func (l *RateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !l.allow(l.clientIP(r)) {
			retry := int(l.window.Seconds())
			w.Header().Set("Retry-After", strconv.Itoa(retry))
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"error":{"code":"RATE_LIMITED","message":"Too many requests. Try again in a moment."}}`))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (l *RateLimiter) allow(key string) bool {
	now := l.now()
	l.mu.Lock()
	defer l.mu.Unlock()

	bucket, ok := l.buckets[key]
	if !ok || now.Sub(bucket.windowStart) >= l.window {
		l.buckets[key] = &rateBucket{windowStart: now, count: 1}
		return true
	}
	if bucket.count >= l.max {
		return false
	}
	bucket.count++
	return true
}

// sweep empties stale buckets so the map cannot grow without bound.
func (l *RateLimiter) sweep() {
	interval := l.window
	if interval < time.Minute {
		interval = time.Minute
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for range ticker.C {
		now := l.now()
		l.mu.Lock()
		for key, bucket := range l.buckets {
			if now.Sub(bucket.windowStart) >= 2*l.window {
				delete(l.buckets, key)
			}
		}
		l.mu.Unlock()
	}
}

// clientIP resolves the rate-limit key for a request. The direct socket peer
// is authoritative unless it is a configured trusted proxy, in which case the
// X-Forwarded-For chain is walked right-to-left and the first address that is
// NOT itself a trusted proxy is taken as the client. This defeats header
// spoofing: an untrusted peer's X-Forwarded-For is ignored entirely, and a
// trusted proxy's own appended entries are skipped.
func (l *RateLimiter) clientIP(r *http.Request) string {
	peer := hostOnly(r.RemoteAddr)
	if peer == "" || !l.trusts(peer) {
		// Not a trusted proxy (or unknown): the socket peer is the client.
		if peer == "" {
			return r.RemoteAddr
		}
		return peer
	}

	forwarded := r.Header.Get("X-Forwarded-For")
	if forwarded == "" {
		return peer
	}
	parts := strings.Split(forwarded, ",")
	for i := len(parts) - 1; i >= 0; i-- {
		candidate := strings.TrimSpace(parts[i])
		if candidate == "" {
			continue
		}
		if ip := net.ParseIP(candidate); ip != nil && l.trusts(candidate) {
			// Skip addresses that belong to the trusted proxy chain.
			continue
		}
		// First non-trusted address from the right is the real client.
		return candidate
	}
	// Every forwarded hop was a trusted proxy; fall back to the peer.
	return peer
}

// trusts reports whether host (an IP literal) is inside a trusted network.
func (l *RateLimiter) trusts(host string) bool {
	ip := net.ParseIP(host)
	if ip == nil {
		return false
	}
	for _, n := range l.trusted {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

// hostOnly strips a port from a socket address, tolerating bare IPs.
func hostOnly(addr string) string {
	if host, _, err := net.SplitHostPort(addr); err == nil {
		return host
	}
	return addr
}
