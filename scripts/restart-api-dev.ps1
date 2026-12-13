$ErrorActionPreference = "Continue"
# TASK 64 helper: stop any API on 8090, then start the freshly built binary
# with go on PATH (the extbuild worker shells out to `go run`).
# Paths are resolved relative to this script.
$repoRoot = Split-Path $PSScriptRoot -Parent
$workspace = Split-Path $repoRoot -Parent
$c = Get-NetTCPConnection -LocalPort 8090 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($c) { Stop-Process -Id $c.OwningProcess -Force; Start-Sleep -Seconds 1 }
Set-Location (Join-Path $repoRoot "apps\api")
$env:Path = (Join-Path $workspace "tools\go\bin") + ";" + $env:Path
$env:API_ADDR = ":8090"
$env:API_ALLOWED_ORIGINS = "http://localhost:3000,http://127.0.0.1:8787,http://localhost:8787"
& .\ideaven-api.exe
