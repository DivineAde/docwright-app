package tests

import (
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

// Every route must be documented and every documented operation must exist.
func TestRoutesMatchOpenAPI(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	spec, err := os.ReadFile("../../contracts/openapi/docwright.yaml")
	if err != nil {
		t.Fatal(err)
	}
	documented := map[string]bool{}
	path, inPaths := "", false
	pathLine := regexp.MustCompile(`^  (/\S+):$`)
	method := regexp.MustCompile(`^    (get|post|put|patch|delete):$`)
	for _, line := range strings.Split(string(spec), "\n") {
		if !strings.HasPrefix(line, " ") {
			inPaths = line == "paths:"
			continue
		}
		if !inPaths {
			continue
		}
		if m := pathLine.FindStringSubmatch(line); m != nil {
			path = m[1]
		} else if m := method.FindStringSubmatch(line); m != nil {
			documented[strings.ToUpper(m[1])+" "+path] = true
		}
	}
	a := newApp(t, url, "http://localhost")
	defer a.D.DB.Close()
	served := map[string]bool{}
	err = chi.Walk(a.Router().(chi.Routes), func(m, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		route = strings.TrimSuffix(strings.TrimPrefix(route, "/v1"), "/")
		if route != "/healthz" && route != "/readyz" && route != "/local-storage" {
			served[m+" "+route] = true
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for k := range served {
		if !documented[k] {
			t.Error("not documented:", k)
		}
	}
	for k := range documented {
		if !served[k] {
			t.Error("documented but not served:", k)
		}
	}
}
