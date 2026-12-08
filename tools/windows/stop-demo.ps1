<#
.SYNOPSIS
  Stops the local demo stack. Data is kept unless -DeleteData is given (asks to confirm).
  Normally started by double-clicking stop-demo.cmd in the repo root.
  [impl REQ-INFRA-006]
#>
[CmdletBinding()]
param(
  [switch]$DeleteData
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 3.0

$RepoRoot    = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$ComposeFile = Join-Path $RepoRoot 'infra\compose\compose.yaml'
$EnvFile     = Join-Path $RepoRoot '.env'
Set-Location -LiteralPath $RepoRoot

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Host 'Docker is not installed, so nothing is running.' -ForegroundColor Yellow
  exit 0
}
if (-not (Test-Path -LiteralPath $EnvFile)) {
  Write-Host 'No .env file, so the demo was never started from this folder.' -ForegroundColor Yellow
  exit 0
}

$composeArgs = @('compose', '--env-file', $EnvFile, '-f', $ComposeFile, 'down')
if ($DeleteData) {
  Write-Host 'This deletes the broker, database and Node-RED data volumes. It cannot be undone.' -ForegroundColor Red
  $answer = Read-Host 'Type DELETE to confirm'
  if ($answer -ne 'DELETE') { Write-Host 'Cancelled. Nothing was deleted.'; exit 1 }
  $composeArgs += '-v'
}

$ErrorActionPreference = 'Continue'
& docker @composeArgs
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Could not stop the stack. Is Docker Desktop running?' -ForegroundColor Red
  exit 1
}
Write-Host ''
if ($DeleteData) { Write-Host 'Demo stopped and its data deleted.' -ForegroundColor Green }
else { Write-Host 'Demo stopped. Data is kept; start-demo.cmd brings it back.' -ForegroundColor Green }
exit 0
