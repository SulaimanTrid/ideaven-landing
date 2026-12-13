# Runs the prebuilt Go API binary on :8090. Paths are resolved relative to
# this script. Prefer scripts\dev.ps1 (builds fresh + starts Postgres/web).
$ErrorActionPreference = "Continue"
$repoRoot = Split-Path $PSScriptRoot -Parent
$workspace = Split-Path $repoRoot -Parent
Set-Location (Join-Path $repoRoot "apps\api")
$env:Path = (Join-Path $workspace "tools\go\bin") + ";" + $env:Path
$env:API_ADDR = ":8090"
$env:API_ALLOWED_ORIGINS = "http://localhost:3000,http://127.0.0.1:8787,http://localhost:8787"
& .\ideaven-api.exe
