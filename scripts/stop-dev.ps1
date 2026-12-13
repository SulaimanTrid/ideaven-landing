# Stop the local IDEAVEN development stack started by scripts\dev.ps1.
#
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\stop-dev.ps1
#         powershell -ExecutionPolicy Bypass -File scripts\stop-dev.ps1 -Postgres
#
# PostgreSQL keeps running by default (it is a shared local cluster);
# pass -Postgres to stop it too.
param([switch]$Postgres)

$ErrorActionPreference = "Continue"
$repoRoot  = Split-Path $PSScriptRoot -Parent
$workspace = Split-Path $repoRoot -Parent
$pgData    = Join-Path $workspace "tools\pgdata"
$pgCtl     = Join-Path $workspace "tools\pgsql\bin\pg_ctl.exe"

function Stop-PortOwner([int]$Port, [string]$What) {
  $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) {
    Write-Host "[stop] Stopping $What (port $Port, pid $($conn.OwningProcess))..."
    Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue
  } else {
    Write-Host "[stop] $What not listening on port $Port (already stopped)."
  }
}

Stop-PortOwner 3000 "Web (Next.js)"
Stop-PortOwner 8090 "API (Go)"

if ($Postgres) {
  if ((Test-Path $pgCtl) -and (Test-Path $pgData)) {
    Write-Host "[stop] Stopping PostgreSQL..."
    & $pgCtl -D $pgData stop
  }
} else {
  Write-Host "[stop] PostgreSQL left running. Re-run with -Postgres to stop it too."
}

Write-Host "[stop] Done."
