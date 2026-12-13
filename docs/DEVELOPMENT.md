# Local development (Windows) — PostgreSQL, API, and web app

This guide takes a fresh Windows machine from zero to a running IDEAVEN
backend + frontend with a seeded development test account. It covers a
**native PostgreSQL** install (no Docker required) and an **optional**
Docker Compose path.

> Development only. Never point these commands at a production database,
> and never enable the test account in production (the API refuses to start).

## 1. Install PostgreSQL (native, no Docker)

1. Install PostgreSQL 17 with winget (or the EDB installer):

   ```powershell
   winget install --id PostgreSQL.PostgreSQL.17 --silent `
     --accept-package-agreements --accept-source-agreements
   ```

   The installer creates a Windows service `postgresql-x64-17` listening on
   `127.0.0.1:5432` with a `postgres` superuser. Set a password for `postgres`
   during install (or via `pgAdmin`) if you keep the service.

2. Verify the binaries and service:

   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" --version
   Get-Service postgresql-x64-17
   ```

### 1a. (Alternative) Isolated throwaway cluster — no service, no superuser password

If you do not want to touch the system service, run a private cluster on a
spare port entirely under your user account:

```powershell
$bin  = "C:\Program Files\PostgreSQL\17\bin"
$data = "$env:LOCALAPPDATA\Temp\kilo\pgdata"
& "$bin\initdb.exe" -D $data -U postgres --auth-local=trust --auth-host=trust -E UTF8
& "$bin\pg_ctl.exe" -D $data -o "-p 55432" -l "$env:LOCALAPPDATA\Temp\kilo\pg.log" start
```

Then use port `55432` in the DSNs below. Stop it with
`& "$bin\pg_ctl.exe" -D $data stop`.

## 2. Create the databases

The API auto-creates the application database in development
(`database.EnsureDatabase`), but the integration tests use a separate
`ideaven_test` database. Create it once:

```powershell
$bin = "C:\Program Files\PostgreSQL\17\bin"
& "$bin\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -d postgres -c "CREATE DATABASE ideaven;"
& "$bin\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -d postgres -c "CREATE DATABASE ideaven_test;"
```

## 3. Configure the environment

Copy `apps/api/.env.example` to `apps/api/.env` and set at least:

```ini
API_ENV=development
DATABASE_URL=postgres://postgres:YOUR_PASSWORD@127.0.0.1:5432/ideaven?sslmode=disable
API_DEV_ADMIN=true
API_ALLOWED_ORIGINS=http://localhost:3000
APP_URL=http://localhost:3000
# API_TRUSTED_PROXIES=   # leave empty unless a reverse proxy fronts the API
```

Credentials live only in `.env` (gitignored). Never commit real passwords.

## 4. Migrations

Migrations are embedded and applied automatically on API start, in filename
order, each in its own transaction, guarded by a Postgres advisory lock. The
`schema_migrations` table records applied versions; re-running is a no-op.

- Apply (implicit): just start the API (step 5). Logs show
  `migration applied id=...` for each new version.
- Inspect status:

  ```powershell
  & "$bin\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -d ideaven `
    -c "SELECT id, applied_at FROM schema_migrations ORDER BY id;"
  ```

A failed migration aborts startup and rolls back that migration only; fix the
error and restart. Existing data is never dropped.

## One command (Windows, recommended)

```powershell
# from the repo root — starts PostgreSQL, builds + starts the Go API
# (:8090), and starts the web app (:3000). Idempotent: services that are
# already healthy are left alone.
pnpm dev:full
# equivalent:
powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
```

Stop everything (PostgreSQL keeps running unless `-Postgres` is passed):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\stop-dev.ps1
```

Check status at any time:

```powershell
Invoke-WebRequest http://localhost:8090/api/health   # {"status":"ok",...}
Invoke-WebRequest http://localhost:3000              # 200
```

`scripts/dev.ps1` resolves the toolchain in this order: portable copies in
`<workspace>/tools` (`go/bin`, `pgsql/bin` + `pgdata`, `node-*-win-x64`),
then the system PATH. A system Go with modules download plus any reachable
PostgreSQL matching `DATABASE_URL` works too — the portable cluster is a
convenience, not a requirement. Secrets stay in `apps/api/.env` /
`apps/api/.env.local` (gitignored) and in `apps/web/.env.local`; never commit
them. On macOS/Linux use `pnpm dev:all` (`scripts/dev.sh`) with Go and
PostgreSQL on PATH.

## 5. Start the API

```powershell
cd apps/api
go run ./cmd/api
```

Expected: `migration applied ...`, `development test account is ready
(username: admin)`, `api listening addr=:8080 env=development`.

## 6. Start the web app

The dev server proxies `/api/*` to the API (development only, via
`next.config.ts` rewrites) so the session cookie stays first-party.

```powershell
# from the repo root
pnpm install
pnpm dev            # http://localhost:3000
```

Override the proxy target with `IDEAVEN_API_PROXY_TARGET` if the API is not on
`http://127.0.0.1:8090`.

## 7. Development test account

With `API_DEV_ADMIN=true` in development, the API seeds `admin` / `admin` on
startup (bcrypt-hashed, idempotent, never overwrites an existing account, no
elevated privileges). Log in at `http://localhost:3000/login`. The account is
never created in production — `config.Load` and `EnsureDevAdmin` both refuse.

## 8. Running the integration tests

```powershell
# from apps/api
$env:TEST_DATABASE_URL = "postgres://postgres:YOUR_PASSWORD@127.0.0.1:5432/ideaven_test?sslmode=disable"
go test -count=1 -p 1 ./...        # -p 1: packages share one test DB
```

Live HTTP + UI suites (require the API and web app running):

```powershell
node scripts/e2e-live-api.mjs http://127.0.0.1:8090
node scripts/e2e-journey.mjs   http://localhost:3000
node scripts/e2e-blockly.mjs
```

## 9. Troubleshooting

- **`dial tcp 127.0.0.1:5432: ... actively refused`** — PostgreSQL is not
  running. Start the service (`Start-Service postgresql-x64-17`) or your
  isolated cluster.
- **`password authentication failed`** — `DATABASE_URL` password does not match
  the `postgres` role; reset it in `pgAdmin` or use the isolated cluster
  (trust auth).
- **`database "ideaven_test" does not exist`** — run step 2.
- **Login does nothing / 401 in the browser** — the API is not reachable
  through the dev proxy; check `IDEAVEN_API_PROXY_TARGET` and that the API is
  on `:8090`.
- **Port 5432 already in use** — another Postgres (or the system service) owns
  it; use the isolated cluster on `55432`.

## Optional: Docker Compose

If you already have Docker, `docker-compose.yml` (repo root) starts an
equivalent local database:

```powershell
docker compose up -d
# DATABASE_URL=postgres://ideaven:ideaven@127.0.0.1:5432/ideaven?sslmode=disable
docker compose down      # stop; the named volume preserves data
```

Compose is optional; native PostgreSQL needs no Docker.