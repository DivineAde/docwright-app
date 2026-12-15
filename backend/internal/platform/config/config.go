// Package config loads and validates process configuration from the environment.
package config

import (
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Env, AppURL, APIURL, Port, LogLevel string
	DatabaseURL                         string
	DatabaseMaxConns                    int32
	RedisURL, CookieDomain              string
	EncryptionKey                       []byte

	StorageDriver, StorageDir                            string
	B2Endpoint, B2Region, B2Bucket, B2KeyID, B2KeySecret string

	EmailProvider, EmailFrom, SMTPAddr, SMTPUser, SMTPPassword string
	ClamAVAddr                                                 string

	PaystackSecret, FlutterwaveSecret, FlutterwaveWebhookHash string
	AllowPrivateWebhooks                                      bool
	// AllowNoMalwareScan lets production run without ClamAV. Uploads are then not scanned.
	AllowNoMalwareScan bool

	// TrustedProxyHops is how many reverse proxies sit in front of the API.
	TrustedProxyHops int
}

func (c Config) Production() bool { return c.Env == "production" }

func get(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

// Load reads the environment and returns every problem at once.
func Load() (Config, error) {
	c := Config{
		Env: get("APP_ENV", "development"), AppURL: strings.TrimRight(get("APP_URL", "http://localhost:3000"), "/"),
		APIURL: strings.TrimRight(get("API_URL", "http://localhost:8080"), "/"), Port: get("API_PORT", "8080"), LogLevel: get("LOG_LEVEL", "info"),
		DatabaseURL: os.Getenv("DATABASE_URL"), RedisURL: os.Getenv("REDIS_URL"), CookieDomain: os.Getenv("AUTH_COOKIE_DOMAIN"),
		StorageDriver: get("STORAGE_DRIVER", "local"), StorageDir: get("STORAGE_DIR", "./.data/storage"),
		B2Endpoint: os.Getenv("B2_ENDPOINT"), B2Region: os.Getenv("B2_REGION"), B2Bucket: os.Getenv("B2_BUCKET"),
		B2KeyID: os.Getenv("B2_ACCESS_KEY_ID"), B2KeySecret: os.Getenv("B2_SECRET_ACCESS_KEY"),
		EmailProvider: get("EMAIL_PROVIDER", "log"), EmailFrom: get("EMAIL_FROM", "Docwright <no-reply@localhost>"),
		SMTPAddr: os.Getenv("SMTP_ADDR"), SMTPUser: os.Getenv("SMTP_USER"), SMTPPassword: os.Getenv("SMTP_PASSWORD"),
		ClamAVAddr: os.Getenv("CLAMAV_ADDR"), PaystackSecret: os.Getenv("PAYSTACK_SECRET_KEY"),
		FlutterwaveSecret: os.Getenv("FLUTTERWAVE_SECRET_KEY"), FlutterwaveWebhookHash: os.Getenv("FLUTTERWAVE_WEBHOOK_SECRET"),
		AllowPrivateWebhooks: os.Getenv("ALLOW_PRIVATE_WEBHOOKS") == "true",
		AllowNoMalwareScan:   os.Getenv("ALLOW_NO_MALWARE_SCAN") == "true",
	}
	var errs []error
	n, err := strconv.Atoi(get("DATABASE_MAX_CONNECTIONS", "20"))
	if err != nil || n < 1 {
		errs = append(errs, errors.New("DATABASE_MAX_CONNECTIONS must be a positive integer"))
	}
	c.DatabaseMaxConns = int32(n)
	if c.TrustedProxyHops, err = strconv.Atoi(get("TRUSTED_PROXY_HOPS", "0")); err != nil || c.TrustedProxyHops < 0 {
		errs = append(errs, errors.New("TRUSTED_PROXY_HOPS must be zero or a positive integer"))
	}
	if c.DatabaseURL == "" {
		errs = append(errs, errors.New("DATABASE_URL is required"))
	}
	key, err := base64.StdEncoding.DecodeString(os.Getenv("ENCRYPTION_KEY"))
	if err != nil || len(key) != 32 {
		errs = append(errs, errors.New("ENCRYPTION_KEY must be 32 bytes, base64 encoded (openssl rand -base64 32)"))
	}
	c.EncryptionKey = key
	switch c.StorageDriver {
	case "local":
	case "b2":
		for k, v := range map[string]string{"B2_ENDPOINT": c.B2Endpoint, "B2_REGION": c.B2Region, "B2_BUCKET": c.B2Bucket, "B2_ACCESS_KEY_ID": c.B2KeyID, "B2_SECRET_ACCESS_KEY": c.B2KeySecret} {
			if v == "" {
				errs = append(errs, fmt.Errorf("%s is required when STORAGE_DRIVER=b2", k))
			}
		}
	default:
		errs = append(errs, errors.New("STORAGE_DRIVER must be local or b2"))
	}
	if c.EmailProvider != "log" && c.EmailProvider != "smtp" {
		errs = append(errs, errors.New("EMAIL_PROVIDER must be log or smtp"))
	}
	if c.EmailProvider == "smtp" && c.SMTPAddr == "" {
		errs = append(errs, errors.New("SMTP_ADDR is required when EMAIL_PROVIDER=smtp"))
	}
	if c.Production() {
		if c.StorageDriver != "b2" {
			errs = append(errs, errors.New("production requires STORAGE_DRIVER=b2"))
		}
		if c.EmailProvider == "log" {
			errs = append(errs, errors.New("production requires a real EMAIL_PROVIDER"))
		}
		if c.ClamAVAddr == "" && !c.AllowNoMalwareScan {
			errs = append(errs, errors.New("production requires CLAMAV_ADDR for malware scanning, or ALLOW_NO_MALWARE_SCAN=true to run without it"))
		}
		if c.RedisURL == "" {
			errs = append(errs, errors.New("production requires REDIS_URL for shared rate limiting"))
		}
		if c.AllowPrivateWebhooks {
			errs = append(errs, errors.New("ALLOW_PRIVATE_WEBHOOKS must not be set in production"))
		}
		if !strings.HasPrefix(c.AppURL, "https://") || !strings.HasPrefix(c.APIURL, "https://") {
			errs = append(errs, errors.New("production requires https APP_URL and API_URL"))
		}
	}
	return c, errors.Join(errs...)
}
