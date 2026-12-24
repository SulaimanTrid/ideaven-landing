package database

import (
	"strconv"
	"strings"
	"testing"
)

func TestMigrationsEmbedded(t *testing.T) {
	found, err := migrationsFS()
	if err != nil {
		t.Fatalf("migrationsFS: %v", err)
	}
	if len(found) < 3 {
		t.Fatalf("expected at least 3 migrations, got %d", len(found))
	}
	for i, m := range found {
		if !strings.HasSuffix(m.ID, ".sql") {
			t.Errorf("migration %q is not .sql", m.ID)
		}
		if strings.TrimSpace(m.SQL) == "" {
			t.Errorf("migration %q is empty", m.ID)
		}
		if i > 0 && found[i-1].ID >= m.ID {
			t.Errorf("migrations not sorted: %q before %q", found[i-1].ID, m.ID)
		}
	}
}

// Every migration uses a unique zero-padded three-digit prefix so lexical sort
// equals numeric apply order. Historical gaps (for example 024-055) are fine;
// duplicate prefixes or malformed names are not.
func TestMigrationNumbering(t *testing.T) {
	found, err := migrationsFS()
	if err != nil {
		t.Fatalf("migrationsFS: %v", err)
	}
	seen := map[int]string{}
	prev := 0
	for _, m := range found {
		prefix, _, ok := strings.Cut(m.ID, "_")
		if !ok || len(prefix) != 3 {
			t.Errorf("migration %q does not start with a three-digit prefix", m.ID)
			continue
		}
		n, err := strconv.Atoi(prefix)
		if err != nil || n < 0 {
			t.Errorf("migration %q has a non-numeric prefix", m.ID)
			continue
		}
		if other, dup := seen[n]; dup {
			t.Errorf("duplicate migration number %d: %q and %q", n, other, m.ID)
		}
		seen[n] = m.ID
		if n <= prev {
			t.Errorf("migration number not ascending: %d after %d (%q)", n, prev, m.ID)
		}
		prev = n
	}
}
