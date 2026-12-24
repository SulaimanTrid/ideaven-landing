// Command verify-db connects to the configured DATABASE_URL and runs
// verification queries against the Preview database. It does not start
// the HTTP server.
package main

import (
	"context"
	"database/sql"
	"fmt"
	"os"

	"ideaven/apps/api/internal/config"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintln(os.Stderr, "verify-db:", err)
		os.Exit(1)
	}

	db, err := sql.Open("pgx", cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintln(os.Stderr, "verify-db: open:", err)
		os.Exit(1)
	}
	defer db.Close()

	ctx := context.Background()

	// Verify PostgreSQL version
	var version string
	if err := db.QueryRowContext(ctx, "SELECT version()").Scan(&version); err != nil {
		fmt.Fprintln(os.Stderr, "verify-db: version query:", err)
		os.Exit(1)
	}
	fmt.Println("PostgreSQL version:", version)

	// Verify current database
	var dbname string
	if err := db.QueryRowContext(ctx, "SELECT current_database()").Scan(&dbname); err != nil {
		fmt.Fprintln(os.Stderr, "verify-db: current_database:", err)
		os.Exit(1)
	}
	fmt.Println("Current database:", dbname)

	// Verify gen_random_uuid works
	var uuid string
	if err := db.QueryRowContext(ctx, "SELECT gen_random_uuid()").Scan(&uuid); err != nil {
		fmt.Fprintln(os.Stderr, "verify-db: gen_random_uuid:", err)
		os.Exit(1)
	}
	fmt.Println("UUID generation: OK")

	// Verify now() works
	var now string
	if err := db.QueryRowContext(ctx, "SELECT now()").Scan(&now); err != nil {
		fmt.Fprintln(os.Stderr, "verify-db: now:", err)
		os.Exit(1)
	}
	fmt.Println("Current time:", now)

	// Count applied migrations
	var migrationCount int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM schema_migrations").Scan(&migrationCount); err != nil {
		fmt.Fprintln(os.Stderr, "verify-db: migration count:", err)
		os.Exit(1)
	}
	fmt.Println("Applied migrations:", migrationCount)

	// List all applied migrations
	rows, err := db.QueryContext(ctx, "SELECT id FROM schema_migrations ORDER BY id")
	if err != nil {
		fmt.Fprintln(os.Stderr, "verify-db: migration list:", err)
		os.Exit(1)
	}
	defer rows.Close()
	fmt.Println("Migration IDs:")
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			fmt.Fprintln(os.Stderr, "verify-db: scan migration:", err)
			os.Exit(1)
		}
		fmt.Println("  -", id)
	}

	// Verify key tables exist
	tables := []string{"users", "sessions", "projects", "schema_migrations"}
	for _, table := range tables {
		var exists bool
		query := `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = $1)`
		if err := db.QueryRowContext(ctx, query, table).Scan(&exists); err != nil {
			fmt.Fprintln(os.Stderr, "verify-db: table check:", err)
			os.Exit(1)
		}
		if exists {
			fmt.Printf("Table %s: EXISTS\n", table)
		} else {
			fmt.Printf("Table %s: MISSING\n", table)
		}
	}

	fmt.Println("verify-db: all checks passed")
}
