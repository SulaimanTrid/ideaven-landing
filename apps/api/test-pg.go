package main

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

func main() {
	dsns := []string{
		"postgres://postgres@127.0.0.1:5432/postgres?sslmode=disable",
		"postgres://postgres:postgres@127.0.0.1:5432/postgres?sslmode=disable",
		"postgres://ideaven:ideaven@127.0.0.1:5432/postgres?sslmode=disable",
		"postgres://ideaven:ideaven@127.0.0.1:5432/ideaven?sslmode=disable",
	}
	for _, dsn := range dsns {
		conn, err := pgx.Connect(context.Background(), dsn)
		if err != nil {
			fmt.Printf("FAIL %s: %v\n", dsn, err)
			continue
		}
		fmt.Printf("CONNECTED: %s\n", dsn)
		var dbs []string
		rows, _ := conn.Query(context.Background(), "SELECT datname FROM pg_database WHERE datistemplate = false")
		for rows.Next() {
			var name string
			rows.Scan(&name)
			dbs = append(dbs, name)
		}
		rows.Close()
		fmt.Println("  Databases:", dbs)
		conn.Close(context.Background())
	}
}
