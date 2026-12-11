package tests

import (
	"bytes"
	"context"
	"testing"

	"github.com/docwright/docwright/backend/internal/app"
	"github.com/docwright/docwright/backend/internal/platform/config"
)

func newApp(t *testing.T, db, apiURL string) *app.App {
	t.Helper()
	a, err := app.New(context.Background(), config.Config{Env: "test", AppURL: "http://app.test", APIURL: apiURL, DatabaseURL: db, DatabaseMaxConns: 4,
		EncryptionKey: bytes.Repeat([]byte{7}, 32), StorageDir: t.TempDir()}, false)
	if err != nil {
		t.Fatal(err)
	}
	return a
}
