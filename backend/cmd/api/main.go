// Command api is the Docwright api process.
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/docwright/docwright/backend/internal/app"
	"github.com/docwright/docwright/backend/internal/platform/config"
)

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	app.Logger(cfg.LogLevel)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	a, err := app.New(ctx, cfg, false)
	if err != nil {
		return err
	}
	return app.Serve(ctx, app.Port(cfg.Port), a.Router())
}

func main() {
	if err := run(); err != nil {
		slog.Error("api stopped", "error", err)
		os.Exit(1)
	}
}
