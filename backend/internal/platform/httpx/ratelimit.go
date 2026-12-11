package httpx

import (
	"context"
	"net/http"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

// Limiter is a fixed-window counter. Redis is used when configured so that
// limits are shared between instances; otherwise counts are kept in memory.
type Limiter struct {
	rdb   *redis.Client
	mu    sync.Mutex
	local map[string]*window
}

type window struct {
	n     int
	reset time.Time
}

func NewLimiter(redisURL string) (*Limiter, error) {
	l := &Limiter{local: map[string]*window{}}
	if redisURL != "" {
		opt, err := redis.ParseURL(redisURL)
		if err != nil {
			return nil, err
		}
		l.rdb = redis.NewClient(opt)
	}
	return l, nil
}

func (l *Limiter) Ping(ctx context.Context) error {
	if l.rdb == nil {
		return nil
	}
	return l.rdb.Ping(ctx).Err()
}

// Allow records one hit and reports whether it is within max per period.
func (l *Limiter) Allow(ctx context.Context, key string, max int, per time.Duration) bool {
	if l.rdb != nil {
		k := "dw:rl:" + key
		n, err := l.rdb.Incr(ctx, k).Result()
		if err == nil {
			if n == 1 {
				l.rdb.Expire(ctx, k, per)
			}
			return n <= int64(max)
		}
		// Redis is not the source of truth: fall back to the local window.
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if len(l.local) > 50_000 {
		for k, w := range l.local {
			if now.After(w.reset) {
				delete(l.local, k)
			}
		}
	}
	w := l.local[key]
	if w == nil || now.After(w.reset) {
		w = &window{reset: now.Add(per)}
		l.local[key] = w
	}
	w.n++
	return w.n <= max
}

var ErrRateLimited = E(http.StatusTooManyRequests, "API_RATE_LIMIT_EXCEEDED", "Too many requests. Wait a minute and try again.")

// PerIP limits a route group by client address.
func (l *Limiter) PerIP(name string, max int, per time.Duration) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !l.Allow(r.Context(), name+":"+ClientIP(r), max, per) {
				Fail(w, r, ErrRateLimited)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
