# Starts the portable PostgreSQL cluster in <workspace>/tools/pgdata when
# it is not already running. Paths are resolved relative to this script, so
# the repository can live anywhere. Prefer scripts\dev.ps1 for the full stack.
$workspace = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$pgBin = Join-Path $workspace "tools\pgsql\bin"
$pgData = Join-Path $workspace "tools\pgdata"
$env:Path = "$pgBin;" + $env:Path
& pg_ctl -D $pgData status
if ($LASTEXITCODE -ne 0) {
  & pg_ctl -D $pgData -l "$pgData\server.log" start
  Start-Sleep -Seconds 4
  & pg_ctl -D $pgData status
}
