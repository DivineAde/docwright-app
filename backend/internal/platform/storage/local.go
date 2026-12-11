package storage

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Local keeps objects on disk and serves HMAC-signed URLs through the API.
// It exists for development; configuration forbids it in production.
type Local struct {
	Dir, BaseURL string
	Secret       []byte
	MaxUpload    int64
}

func (l *Local) path(key string) (string, error) {
	if key == "" || strings.Contains(key, "..") || strings.HasPrefix(key, "/") {
		return "", errors.New("invalid object key")
	}
	return filepath.Join(l.Dir, filepath.FromSlash(key)), nil
}

func (l *Local) sign(method, key, name string, exp int64) string {
	m := hmac.New(sha256.New, l.Secret)
	fmt.Fprintf(m, "storage\n%s\n%s\n%s\n%d", method, key, name, exp)
	return hex.EncodeToString(m.Sum(nil))
}

func (l *Local) url(method, key, name string, ttl time.Duration) string {
	exp := time.Now().Add(ttl).Unix()
	q := url.Values{"key": {key}, "exp": {strconv.FormatInt(exp, 10)}, "name": {name}, "sig": {l.sign(method, key, name, exp)}}
	return l.BaseURL + "/v1/local-storage?" + q.Encode()
}

func (l *Local) CreateUploadURL(_ context.Context, key, _ string, ttl time.Duration) (string, error) {
	return l.url(http.MethodPut, key, "", ttl), nil
}

func (l *Local) CreateDownloadURL(_ context.Context, key, name string, ttl time.Duration) (string, error) {
	return l.url(http.MethodGet, key, name, ttl), nil
}

func (l *Local) HeadObject(_ context.Context, key string) (Info, error) {
	p, err := l.path(key)
	if err != nil {
		return Info{}, err
	}
	st, err := os.Stat(p)
	if errors.Is(err, fs.ErrNotExist) {
		return Info{}, ErrNotFound
	}
	if err != nil {
		return Info{}, err
	}
	return Info{Size: st.Size()}, nil
}

func (l *Local) GetObject(ctx context.Context, key string, max int64) ([]byte, error) {
	info, err := l.HeadObject(ctx, key)
	if err != nil {
		return nil, err
	}
	if info.Size > max {
		return nil, fmt.Errorf("object exceeds %d bytes", max)
	}
	p, _ := l.path(key)
	return os.ReadFile(p)
}

func (l *Local) PutObject(_ context.Context, key, _ string, body []byte) error {
	p, err := l.path(key)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(p), ".put-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(body); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), p)
}

func (l *Local) DeleteObject(_ context.Context, key string) error {
	p, err := l.path(key)
	if err != nil {
		return err
	}
	if err := os.Remove(p); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

func (l *Local) CopyObject(ctx context.Context, src, dst string) error {
	b, err := l.GetObject(ctx, src, l.MaxUpload*2)
	if err != nil {
		return err
	}
	return l.PutObject(ctx, dst, "", b)
}

var errNoMultipart = errors.New("multipart upload is not available with local storage")

func (l *Local) MultipartUpload(context.Context, string, string, int32, time.Duration) (string, []string, error) {
	return "", nil, errNoMultipart
}
func (l *Local) CompleteMultipartUpload(context.Context, string, string, []Part) error {
	return errNoMultipart
}
func (l *Local) AbortMultipartUpload(context.Context, string, string) error { return errNoMultipart }

// ServeHTTP handles the signed URLs.
func (l *Local) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	key, name := q.Get("key"), q.Get("name")
	exp, _ := strconv.ParseInt(q.Get("exp"), 10, 64)
	if time.Now().Unix() > exp || !hmac.Equal([]byte(q.Get("sig")), []byte(l.sign(r.Method, key, name, exp))) {
		http.Error(w, "link expired or invalid", http.StatusForbidden)
		return
	}
	switch r.Method {
	case http.MethodPut:
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, l.MaxUpload))
		if err != nil {
			http.Error(w, "file too large", http.StatusRequestEntityTooLarge)
			return
		}
		// An upload URL may not overwrite an object that already exists.
		if _, err := l.HeadObject(r.Context(), key); err == nil {
			http.Error(w, "object already uploaded", http.StatusConflict)
			return
		}
		if err := l.PutObject(r.Context(), key, "", body); err != nil {
			http.Error(w, "upload failed", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusOK)
	case http.MethodGet:
		b, err := l.GetObject(r.Context(), key, l.MaxUpload*2)
		if err != nil {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "application/pdf")
		w.Header().Set("Cache-Control", "private, no-store")
		if name != "" {
			w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", name))
		}
		_, _ = w.Write(b)
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}
