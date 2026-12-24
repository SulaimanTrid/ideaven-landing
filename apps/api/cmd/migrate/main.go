// Command migrate runs IDEAVEN database migrations against the configured
// DATABASE_URL and exits. It does not start the HTTP server.
package main

import (
	"context"
	"fmt"
	"os"

	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/database"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintln(os.Stderr, "migrate:", err)
		os.Exit(1)
	}

	if !cfg.IsProduction() {
		if err := database.EnsureDatabase(context.Background(), cfg.DatabaseURL); err != nil {
			fmt.Fprintln(os.Stderr, "migrate:", err)
			os.Exit(1)
		}
	}

	db, err := database.Connect(context.Background(), cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintln(os.Stderr, "migrate:", err)
		os.Exit(1)
	}
	defer db.Close()

	if err := database.Migrate(db); err != nil {
		fmt.Fprintln(os.Stderr, "migrate:", err)
		os.Exit(1)
	}

	fmt.Fprintln(os.Stdout, "migrate: all migrations applied successfully")
}
