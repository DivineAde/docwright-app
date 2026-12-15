package config

import (
	"encoding/base64"
	"strings"
	"testing"
)

func productionEnv(t *testing.T) {
	t.Helper()
	t.Setenv("APP_ENV", "production")
	t.Setenv("APP_URL", "https://app.example.com")
	t.Setenv("API_URL", "https://api.example.com")
	t.Setenv("DATABASE_URL", "postgres://u:p@h/db")
	t.Setenv("REDIS_URL", "redis://h:6379")
	t.Setenv("ENCRYPTION_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	t.Setenv("STORAGE_DRIVER", "b2")
	t.Setenv("EMAIL_PROVIDER", "smtp")
	t.Setenv("SMTP_ADDR", "smtp.example.com:587")
	t.Setenv("CLAMAV_ADDR", "")
	t.Setenv("ALLOW_NO_MALWARE_SCAN", "")
}

func TestProductionNeedsScannerUnlessWaived(t *testing.T) {
	productionEnv(t)
	_, err := Load()
	if err == nil || !strings.Contains(err.Error(), "CLAMAV_ADDR") {
		t.Fatalf("expected a CLAMAV_ADDR error, got %v", err)
	}
	t.Setenv("ALLOW_NO_MALWARE_SCAN", "true")
	if _, err := Load(); err != nil && strings.Contains(err.Error(), "CLAMAV_ADDR") {
		t.Fatalf("the waiver should remove the CLAMAV_ADDR error, got %v", err)
	}
}
