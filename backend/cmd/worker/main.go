// Command worker is the Docwright worker process.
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
	a, err := app.New(ctx, cfg, true)
	if err != nil {
		return err
	}
	if err := a.D.Queue.Start(ctx); err != nil {
		return err
	}
	<-a.D.Queue.Stopped()
	return nil
}

func main() {
	if err := run(); err != nil {
		slog.Error("worker stopped", "error", err)
		os.Exit(1)
	}
}
