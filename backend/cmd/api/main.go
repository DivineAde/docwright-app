// Command api is the Docwright api process.
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/riverqueue/river"

	"github.com/docwright/docwright/backend/internal/app"
	"github.com/docwright/docwright/backend/internal/platform/config"
	"github.com/docwright/docwright/backend/internal/shared"
)

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	app.Logger(cfg.LogLevel)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	// EMBED_WORKER=true runs the job worker and the minute sweep inside this process,
	// so one service does everything. Meant for small or free hosts; the jobs only run
	// while the process is awake. Real deployments run cmd/worker and cmd/scheduler.
	embed := os.Getenv("EMBED_WORKER") == "true"
	a, err := app.New(ctx, cfg, embed)
	if err != nil {
		return err
	}
	if embed {
		if err := a.D.Queue.Start(ctx); err != nil {
			return err
		}
		slog.Warn("EMBED_WORKER is on: background jobs run inside the API process")
		go func() {
			t := time.NewTicker(time.Minute)
			defer t.Stop()
			for {
				if _, err := a.D.Queue.Insert(ctx, shared.SweepArgs{}, &river.InsertOpts{UniqueOpts: river.UniqueOpts{ByPeriod: time.Minute}}); err != nil {
					slog.Error("schedule sweep", "error", err)
				}
				select {
				case <-ctx.Done():
					return
				case <-t.C:
				}
			}
		}()
	}
	return app.Serve(ctx, app.Port(cfg.Port), a.Router())
}

func main() {
	if err := run(); err != nil {
		slog.Error("api stopped", "error", err)
		os.Exit(1)
	}
}
