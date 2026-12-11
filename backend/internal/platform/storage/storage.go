// Package storage is the provider-independent object store.
package storage

import (
	"context"
	"errors"
	"time"
)

var ErrNotFound = errors.New("object not found")

type Info struct{ Size int64 }

type Part struct {
	Number int32
	ETag   string
}

// ObjectStorage is implemented by the local (development) and B2 adapters.
type ObjectStorage interface {
	CreateUploadURL(ctx context.Context, key, contentType string, ttl time.Duration) (string, error)
	CreateDownloadURL(ctx context.Context, key, filename string, ttl time.Duration) (string, error)
	HeadObject(ctx context.Context, key string) (Info, error)
	GetObject(ctx context.Context, key string, maxBytes int64) ([]byte, error)
	PutObject(ctx context.Context, key, contentType string, body []byte) error
	DeleteObject(ctx context.Context, key string) error
	CopyObject(ctx context.Context, src, dst string) error
	MultipartUpload(ctx context.Context, key, contentType string, parts int32, ttl time.Duration) (uploadID string, urls []string, err error)
	CompleteMultipartUpload(ctx context.Context, key, uploadID string, parts []Part) error
	AbortMultipartUpload(ctx context.Context, key, uploadID string) error
}
