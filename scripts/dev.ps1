# IDEAVEN one-command local development stack (Windows).
#
# Starts, idempotently:
#   1. PostgreSQL   (portable cluster in ../tools/pgdata, port 5432)
#   2. Go API       (apps/api, http://localhost:8090, auto-migrates on boot)
#   3. Next.js web  (apps/web, http://localhost:3000)
#
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
# Stop:   powershell -ExecutionPolicy Bypass -File scripts\stop-dev.ps1
#         (add -Postgres to also stop PostgreSQL)
#
# Toolchain resolution: portable copies under <workspace>\tools are used when
# present (go\bin, pgsql\bin, pgdata, node-*); otherwise the system PATH is
# used (a system Go + reachable PostgreSQL work too). Nothing is downloaded
# except Go module dependencies on the first build.
param([switch]$SkipBuild)

$ErrorActionPreference = "Stop"

$repoRoot  = Split-Path $PSScriptRoot -Parent
$workspace = Split-Path $repoRoot -Parent
$toolsDir  = Join-Path $workspace "tools"
$pgBin     = Join-Path $toolsDir "pgsql\bin"
$pgData    = Join-Path $toolsDir "pgdata"
$goBinDir  = Join-Path $toolsDir "go\bin"
$apiDir    = Join-Path $repoRoot "apps\api"
$webDir    = Join-Path $repoRoot "apps\web"

function Test-HttpOk([string]$Url) {
  try { return (Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 }
  catch { return $false }
}

function Wait-HttpOk([string]$Url, [int]$Attempts, [string]$What) {
  for ($i = 1; $i -le $Attempts; $i++) {
    if (Test-HttpOk $Url) { return $true }
    Start-Sleep -Seconds 2
  }
  Write-Host "[dev] ERROR: $What did not become healthy at $Url" -ForegroundColor Red
  return $false
}

function Resolve-Tool([string]$ExeName, [string[]]$Candidates) {
  foreach ($candidate in $Candidates) {
    if ($candidate -and (Test-Path $candidate)) { return $candidate }
  }
  $cmd = Get-Command $ExeName -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

$goExe = Resolve-Tool "go.exe" @((Join-Path $goBinDir "go.exe"))
$pgCtl = Join-Path $pgBin "pg_ctl.exe"
$nodeExe = Resolve-Tool "node.exe" @(
  (Get-ChildItem (Join-Path $toolsDir "node-*-win-x64\node.exe") -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName),
  "D:\Program Files\nodejs\node.exe",
  "C:\Program Files\nodejs\node.exe"
)

# Children inherit this PATH: the API shells out to `go run` for extension
# builds, and pg_ctl/psql stay available for manual debugging.
$extraPath = @($goBinDir, $pgBin) | Where-Object { Test-Path $_ }
if ($extraPath) { $env:Path = ($extraPath -join ";") + ";" + $env:Path }

Write-Host "[dev] IDEAVEN local stack starting..." -ForegroundColor Cyan

# --- 1. PostgreSQL -----------------------------------------------------------
if ((Test-Path $pgCtl) -and (Test-Path $pgData)) {
  & $pgCtl -D $pgData status 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host "[dev] Starting PostgreSQL (portable cluster)..."
    & $pgCtl -D $pgData -l (Join-Path $pgData "server.log") start
    if ($LASTEXITCODE -ne 0) {
      throw "PostgreSQL failed to start. See $(Join-Path $pgData 'server.log')."
    }
  } else {
    Write-Host "[dev] PostgreSQL already running."
  }
} else {
  Write-Host "[dev] No portable PostgreSQL found; assuming a system PostgreSQL is reachable (see DATABASE_URL in apps/api/.env)."
}

# --- 2. Go API ---------------------------------------------------------------
$apiExe = Join-Path $apiDir "ideaven-api.exe"
if (Test-HttpOk "http://localhost:8090/api/health") {
  Write-Host "[dev] API already healthy at http://localhost:8090"
} else {
  if (-not $goExe) {
    throw "Go toolchain not found. Install Go (https://go.dev/dl/) or place a portable copy at $goBinDir, then re-run."
  }
  if (-not $SkipBuild) {
    Write-Host "[dev] Building API ($goExe build -o ideaven-api.exe ./cmd/api)..."
    Push-Location $apiDir
    try {
      & $goExe build -o ideaven-api.exe ./cmd/api
      if ($LASTEXITCODE -ne 0) { throw "Go build failed (exit $LASTEXITCODE). Fix the compiler errors above and re-run." }
    } finally { Pop-Location }
  }
  if (-not (Test-Path $apiExe)) {
    throw "API binary not found at $apiExe. Re-run without -SkipBuild."
  }
  # Pin the API port so a PORT value inherited from the shell (for example
  # PORT=0) cannot make the API bind a random port.
  $env:PORT = "8090"
  $env:API_ADDR = ":8090"
  Write-Host "[dev] Starting API on :8090 (its console window shows migration + startup logs)..."
  Start-Process -FilePath $apiExe -WorkingDirectory $apiDir
  if (-not (Wait-HttpOk "http://localhost:8090/api/health" 45 "API")) {
    throw "API did not become healthy. Check the API console window and apps/api/.env (DATABASE_URL must point at a running PostgreSQL)."
  }
  Write-Host "[dev] API healthy: http://localhost:8090/api/health"
}

# --- 3. Web ------------------------------------------------------------------
if (Test-HttpOk "http://localhost:3000/") {
  Write-Host "[dev] Web already serving at http://localhost:3000"
} else {
  $nextBin = Join-Path $webDir "node_modules\next\dist\bin\next"
  if (-not $nodeExe) {
    throw "Node.js not found. Install Node >= 20 (https://nodejs.org/) or place a portable copy under $toolsDir, run pnpm install, then re-run."
  }
  if (-not (Test-Path $nextBin)) {
    throw "Web dependencies missing ($nextBin). Run 'pnpm install' from the repo root first, then re-run."
  }
  Write-Host "[dev] Starting web on :3000 (direct next binary; avoids pnpm deps-check side effects)..."
  Start-Process -FilePath $nodeExe -ArgumentList "`"node_modules\next\dist\bin\next`" dev -p 3000" -WorkingDirectory $webDir
  if (-not (Wait-HttpOk "http://localhost:3000/" 90 "Web")) {
    throw "Web did not become healthy. Check port 3000 listeners and re-run; first compile can take over a minute."
  }
  Write-Host "[dev] Web healthy: http://localhost:3000"
}

Write-Host ""
Write-Host "[dev] Ready." -ForegroundColor Green
Write-Host "  Web:        http://localhost:3000"
Write-Host "  API health: http://localhost:8090/api/health"
Write-Host "  Login:      admin / admin (API_DEV_ADMIN=true in apps/api/.env), or the Developer-mode button on /login"
Write-Host "  Stop all:   powershell -ExecutionPolicy Bypass -File scripts\stop-dev.ps1"
