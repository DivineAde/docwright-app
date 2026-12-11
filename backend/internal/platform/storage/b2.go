package storage

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
)

// B2 talks to Backblaze B2 through its S3-compatible API.
type B2 struct {
	client  *s3.Client
	presign *s3.PresignClient
	bucket  string
}

func NewB2(endpoint, region, bucket, keyID, secret string) *B2 {
	c := s3.New(s3.Options{
		Region: region, BaseEndpoint: aws.String(endpoint), UsePathStyle: true,
		Credentials: credentials.NewStaticCredentialsProvider(keyID, secret, ""),
		// B2 rejects the SDK's newer default checksum headers.
		RequestChecksumCalculation: aws.RequestChecksumCalculationWhenRequired,
		ResponseChecksumValidation: aws.ResponseChecksumValidationWhenRequired,
	})
	return &B2{client: c, presign: s3.NewPresignClient(c), bucket: bucket}
}

func (b *B2) CreateUploadURL(ctx context.Context, key, ct string, ttl time.Duration) (string, error) {
	r, err := b.presign.PresignPutObject(ctx, &s3.PutObjectInput{Bucket: &b.bucket, Key: &key, ContentType: &ct}, s3.WithPresignExpires(ttl))
	if err != nil {
		return "", err
	}
	return r.URL, nil
}

func (b *B2) CreateDownloadURL(ctx context.Context, key, name string, ttl time.Duration) (string, error) {
	in := &s3.GetObjectInput{Bucket: &b.bucket, Key: &key}
	if name != "" {
		in.ResponseContentDisposition = aws.String("attachment; filename*=UTF-8''" + url.PathEscape(name))
	}
	r, err := b.presign.PresignGetObject(ctx, in, s3.WithPresignExpires(ttl))
	if err != nil {
		return "", err
	}
	return r.URL, nil
}

func (b *B2) HeadObject(ctx context.Context, key string) (Info, error) {
	out, err := b.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: &b.bucket, Key: &key})
	var nf *types.NotFound
	if errors.As(err, &nf) {
		return Info{}, ErrNotFound
	}
	if err != nil {
		return Info{}, err
	}
	return Info{Size: aws.ToInt64(out.ContentLength)}, nil
}

func (b *B2) GetObject(ctx context.Context, key string, max int64) ([]byte, error) {
	out, err := b.client.GetObject(ctx, &s3.GetObjectInput{Bucket: &b.bucket, Key: &key})
	if err != nil {
		return nil, err
	}
	defer out.Body.Close()
	data, err := io.ReadAll(io.LimitReader(out.Body, max+1))
	if err == nil && int64(len(data)) > max {
		err = fmt.Errorf("object exceeds %d bytes", max)
	}
	return data, err
}

func (b *B2) PutObject(ctx context.Context, key, ct string, body []byte) error {
	_, err := b.client.PutObject(ctx, &s3.PutObjectInput{Bucket: &b.bucket, Key: &key, ContentType: &ct, Body: bytes.NewReader(body)})
	return err
}

func (b *B2) DeleteObject(ctx context.Context, key string) error {
	_, err := b.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: &b.bucket, Key: &key})
	return err
}

func (b *B2) CopyObject(ctx context.Context, src, dst string) error {
	_, err := b.client.CopyObject(ctx, &s3.CopyObjectInput{Bucket: &b.bucket, Key: &dst, CopySource: aws.String(b.bucket + "/" + url.PathEscape(src))})
	return err
}

func (b *B2) MultipartUpload(ctx context.Context, key, ct string, parts int32, ttl time.Duration) (string, []string, error) {
	out, err := b.client.CreateMultipartUpload(ctx, &s3.CreateMultipartUploadInput{Bucket: &b.bucket, Key: &key, ContentType: &ct})
	if err != nil {
		return "", nil, err
	}
	id := aws.ToString(out.UploadId)
	urls := make([]string, 0, parts)
	for n := int32(1); n <= parts; n++ {
		r, err := b.presign.PresignUploadPart(ctx, &s3.UploadPartInput{Bucket: &b.bucket, Key: &key, UploadId: &id, PartNumber: aws.Int32(n)}, s3.WithPresignExpires(ttl))
		if err != nil {
			return "", nil, err
		}
		urls = append(urls, r.URL)
	}
	return id, urls, nil
}

func (b *B2) CompleteMultipartUpload(ctx context.Context, key, id string, parts []Part) error {
	done := make([]types.CompletedPart, len(parts))
	for i, p := range parts {
		done[i] = types.CompletedPart{PartNumber: aws.Int32(p.Number), ETag: aws.String(p.ETag)}
	}
	_, err := b.client.CompleteMultipartUpload(ctx, &s3.CompleteMultipartUploadInput{Bucket: &b.bucket, Key: &key, UploadId: &id, MultipartUpload: &types.CompletedMultipartUpload{Parts: done}})
	return err
}

func (b *B2) AbortMultipartUpload(ctx context.Context, key, id string) error {
	_, err := b.client.AbortMultipartUpload(ctx, &s3.AbortMultipartUploadInput{Bucket: &b.bucket, Key: &key, UploadId: &id})
	return err
}
