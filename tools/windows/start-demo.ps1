<#
.SYNOPSIS
  Checks the requirements, then builds and starts the local demo stack.
  Normally started by double-clicking start-demo.cmd in the repo root.
  Safe to run again: it only creates .env once and re-uses running containers.
  [impl REQ-INFRA-006]
#>
[CmdletBinding()]
param(
  [switch]$SkipPortCheck,
  [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 3.0

$RepoRoot    = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$ComposeFile = Join-Path $RepoRoot 'infra\compose\compose.yaml'
$EnvFile     = Join-Path $RepoRoot '.env'
$EnvExample  = Join-Path $RepoRoot '.env.example'
$LogDir      = Join-Path $RepoRoot 'logs'
$LogFile     = Join-Path $LogDir 'start-demo.log'
$Ports       = @(
  @{ Port = 1883; Service = 'mosquitto';   What = 'MQTT broker' },
  @{ Port = 1880; Service = 'node-red';    What = 'Node-RED' },
  @{ Port = 5432; Service = 'timescaledb'; What = 'TimescaleDB' },
  @{ Port = 8090; Service = 'dashboard';   What = 'demo dashboard' },
  @{ Port = 8091; Service = 'command';     What = 'command service' }
)
$script:Failed = $false

function Write-Step([string]$Text) { Write-Host ''; Write-Host "==> $Text" -ForegroundColor Cyan }
function Write-Ok([string]$Text)   { Write-Host "  [ OK ] $Text" -ForegroundColor Green }
function Write-Warn2([string]$Text){ Write-Host "  [WARN] $Text" -ForegroundColor Yellow }
function Write-Fail([string]$Text, [string]$Fix) {
  Write-Host "  [FAIL] $Text" -ForegroundColor Red
  if ($Fix) { Write-Host "         Fix: $Fix" -ForegroundColor Yellow }
  $script:Failed = $true
}

# Runs a native command and returns its exit code; output goes to the log file only.
function Invoke-Quiet([string]$Exe, [string[]]$Arguments) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $Exe @Arguments 2>&1 | Out-File -FilePath $LogFile -Append -Encoding utf8
    return $LASTEXITCODE
  } finally { $ErrorActionPreference = $old }
}

function Test-DockerEngine { return (Invoke-Quiet 'docker' @('info', '--format', '{{.ServerVersion}}')) -eq 0 }

# Free only if we can listen on it both on 127.0.0.1 and on all interfaces.
function Test-PortFree([int]$Port) {
  foreach ($address in @([System.Net.IPAddress]::Loopback, [System.Net.IPAddress]::Any)) {
    $listener = $null
    try {
      $listener = New-Object System.Net.Sockets.TcpListener -ArgumentList $address, $Port
      $listener.Start()
    } catch { return $false }
    finally { if ($listener) { $listener.Stop() } }
  }
  return $true
}

function New-EnvFile {
  # Same rule as tools/gen-env.mjs: every CHANGE_ME becomes a 32-character random value. [impl REQ-INFRA-005]
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $count = 0
  $lines = foreach ($line in (Get-Content -LiteralPath $EnvExample)) {
    if ($line -match '^([A-Z0-9_]+)=CHANGE_ME$') {
      $bytes = New-Object byte[] 24
      $rng.GetBytes($bytes)
      $value = [Convert]::ToBase64String($bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=')
      $count++
      "$($Matches[1])=$value"
    } else { $line }
  }
  [System.IO.File]::WriteAllText($EnvFile, (($lines -join "`n") + "`n"), (New-Object System.Text.UTF8Encoding($false)))
  return $count
}

# Appends variables that are new in .env.example (new services); existing values never change.
function Add-MissingEnv {
  $have = @{}
  foreach ($line in (Get-Content -LiteralPath $EnvFile)) { if ($line -match '^([A-Z0-9_]+)=') { $have[$Matches[1]] = $true } }
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $added = @()
  foreach ($line in (Get-Content -LiteralPath $EnvExample)) {
    if ($line -notmatch '^([A-Z0-9_]+)=(.*)$' -or $have.ContainsKey($Matches[1])) { continue }
    $name = $Matches[1]; $value = $Matches[2]
    if ($value -eq 'CHANGE_ME') {
      $bytes = New-Object byte[] 24
      $rng.GetBytes($bytes)
      $value = [Convert]::ToBase64String($bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=')
    }
    $added += "$name=$value"
  }
  if ($added.Count -gt 0) {
    $text = [System.IO.File]::ReadAllText($EnvFile)
    if ($text.Length -gt 0 -and -not $text.EndsWith("`n")) { $text += "`n" }
    $text += "# Added by start-demo on $(Get-Date -Format yyyy-MM-dd)`n" + ($added -join "`n") + "`n"
    [System.IO.File]::WriteAllText($EnvFile, $text, (New-Object System.Text.UTF8Encoding($false)))
  }
  return @($added | ForEach-Object { $_.Split('=')[0] })
}

# ---------------------------------------------------------------------------
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
"=== start-demo $(Get-Date -Format o) ===" | Out-File -FilePath $LogFile -Encoding utf8
Set-Location -LiteralPath $RepoRoot
# From here on, failures are checked explicitly. 'Continue' also stops Windows PowerShell 5.1
# from turning harmless stderr lines of docker/node into terminating errors.
$ErrorActionPreference = 'Continue'

Write-Host 'iot-platform: start the local demo' -ForegroundColor White
Write-Host "Repo: $RepoRoot"

# 1. Project files ------------------------------------------------------------
Write-Step 'Checking project files'
foreach ($f in @($ComposeFile, $EnvExample, (Join-Path $RepoRoot 'infra\docker\node-service.Dockerfile'), (Join-Path $RepoRoot 'pnpm-lock.yaml'))) {
  if (Test-Path -LiteralPath $f) { Write-Ok ("Found " + $f.Substring($RepoRoot.Length + 1)) }
  else { Write-Fail "Missing $f" 'Run the script from a complete checkout of the repo (git status, git switch feat/demo-foundation).' }
}
if ($RepoRoot -match '\s') { Write-Warn2 'The repo path contains spaces; Docker bind mounts usually cope, but CLAUDE.md asks for paths without spaces.' }
if ($script:Failed) { exit 1 }

# 2. Docker --------------------------------------------------------------------
Write-Step 'Checking Docker'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Fail 'Docker is not installed (docker command not found).' 'Install Docker Desktop from https://www.docker.com/products/docker-desktop/ and start it once.'
  exit 1
}
if (-not (Test-DockerEngine)) {
  $desktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path -LiteralPath $desktop) {
    Write-Warn2 'Docker engine is not running. Starting Docker Desktop (this can take a minute)...'
    Start-Process -FilePath $desktop | Out-Null
    $deadline = (Get-Date).AddSeconds(180)
    while (-not (Test-DockerEngine)) {
      if ((Get-Date) -gt $deadline) { break }
      Start-Sleep -Seconds 3
      Write-Host '.' -NoNewline
    }
    Write-Host ''
  }
}
if (Test-DockerEngine) { Write-Ok ('Docker engine running (version ' + (docker info --format '{{.ServerVersion}}' 2>$null) + ')') }
else { Write-Fail 'Docker engine is not running.' 'Open Docker Desktop, wait for "Engine running", then double-click start-demo.cmd again.'; exit 1 }

if ((Invoke-Quiet 'docker' @('compose', 'version')) -eq 0) { Write-Ok ('Docker Compose ' + (docker compose version --short 2>$null)) }
else { Write-Fail 'Docker Compose v2 is missing.' 'Update Docker Desktop.'; exit 1 }

# 3. Node and pnpm (only needed for tests, so warnings only) ------------------
Write-Step 'Checking Node.js and pnpm (needed for tests, not for running the demo)'
$wantNode = (Get-Content -LiteralPath (Join-Path $RepoRoot '.nvmrc') -Raw).Trim()
if (Get-Command node -ErrorAction SilentlyContinue) {
  $node = (node --version).TrimStart('v')
  if ($node.Split('.')[0] -eq $wantNode.Split('.')[0]) { Write-Ok "Node $node" }
  else { Write-Warn2 "Node $node found, the repo pins $wantNode. Tests may not run; the demo itself runs in Docker." }
} else { Write-Warn2 "Node not found. Install Node $wantNode to run the tests." }
if (Get-Command pnpm -ErrorAction SilentlyContinue) { Write-Ok ('pnpm ' + (pnpm --version)) }
else { Write-Warn2 'pnpm not found. Install it with: npm install -g pnpm@12.26.0' }

# 4. Secrets file ---------------------------------------------------------------
Write-Step 'Checking .env (local secrets, never committed)'
if (Test-Path -LiteralPath $EnvFile) {
  $placeholders = @(Get-Content -LiteralPath $EnvFile | Where-Object { $_ -match '=CHANGE_ME$' })
  if ($placeholders.Count -gt 0) {
    Write-Fail '.env still contains CHANGE_ME placeholders.' 'Delete .env and run this script again; it will generate new random values.'
    exit 1
  }
  $new = @(Add-MissingEnv)
  if ($new.Count -gt 0) { Write-Ok (".env exists; added new setting(s): " + ($new -join ', ')) }
  else { Write-Ok '.env exists (kept as is)' }
} else {
  $n = New-EnvFile
  Write-Ok ".env created with $n random secrets"
}

# 5. Ports ----------------------------------------------------------------------
Write-Step 'Checking ports'
$running = @()
$old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try { $running = @(docker compose --env-file $EnvFile -f $ComposeFile ps --status running --services 2>$null) } finally { $ErrorActionPreference = $old }
foreach ($p in $Ports) {
  if ($SkipPortCheck) { break }
  if ($running -contains $p.Service) { Write-Ok "$($p.Port) ($($p.What)) is ours, already running"; continue }
  if (Test-PortFree $p.Port) { Write-Ok "$($p.Port) ($($p.What)) is free" }
  else { Write-Fail "Port $($p.Port) is used by another program." "Stop the other $($p.What) (for example a local Mosquitto/PostgreSQL/Node-RED service) or find it with: Get-NetTCPConnection -LocalPort $($p.Port) | Select-Object OwningProcess" }
}
if ($script:Failed) { exit 1 }

# 6. Build and start -------------------------------------------------------------
Write-Step 'Building and starting the stack (first run downloads images, a few minutes)'
$old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try {
  docker compose --env-file $EnvFile -f $ComposeFile up -d --build --wait --wait-timeout 180
  $code = $LASTEXITCODE
} finally { $ErrorActionPreference = $old }
if ($code -ne 0) {
  Write-Fail 'The stack did not become healthy.' 'See the logs below, then run stop-demo.cmd and try again. Details: docs/runbooks/demo-stage-1-2.md (Troubleshooting).'
  docker compose --env-file $EnvFile -f $ComposeFile ps -a
  docker compose --env-file $EnvFile -f $ComposeFile logs --tail 30
  exit 1
}
docker compose --env-file $EnvFile -f $ComposeFile ps --format 'table {{.Service}}\t{{.Status}}'

# 7. Open the tools ------------------------------------------------------------------
Write-Host ''
Write-Host 'The demo is running.' -ForegroundColor Green
Write-Host 'Logs : docker compose --env-file .env -f infra/compose/compose.yaml logs -f simulator'
Write-Host 'Stop : double-click stop-demo.cmd'
if (-not $NoOpen) {
  # Opens MQTTX (connection prepared from .env), Node-RED and the dashboard (last, in front); passwords are never printed.
  & (Join-Path $PSScriptRoot 'open-demo.ps1')
} else {
  Write-Host 'MQTTX, Node-RED and the dashboard were not opened (-NoOpen). Dashboard: http://localhost:8090'
}
exit 0
