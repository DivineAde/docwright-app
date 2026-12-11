// Command scheduler is the Docwright scheduler process.
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/docwright/docwright/backend/internal/shared"
	"github.com/riverqueue/river"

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
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		// Unique per minute, so running two schedulers is harmless.
		if _, err := a.D.Queue.Insert(ctx, shared.SweepArgs{}, &river.InsertOpts{UniqueOpts: river.UniqueOpts{ByPeriod: time.Minute}}); err != nil {
			slog.Error("schedule sweep", "error", err)
		}
		select {
		case <-ctx.Done():
			return nil
		case <-t.C:
		}
	}
}

func main() {
	if err := run(); err != nil {
		slog.Error("scheduler stopped", "error", err)
		os.Exit(1)
	}
}
