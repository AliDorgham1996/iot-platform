<#
.SYNOPSIS
  Opens the tools for watching the running demo: MQTTX (connection prepared from .env),
  Node-RED and, last so it is the tab in front, the demo dashboard in the browser. Called at the end of start-demo.ps1 (start-demo.cmd).
  Never prints passwords. The MQTTX import file is written to .local\ (git-ignored).
  [impl REQ-INFRA-007]
#>
[CmdletBinding()]
param(
  [switch]$NoNodeRed
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Continue'

$RepoRoot    = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$ComposeFile = Join-Path $RepoRoot 'infra\compose\compose.yaml'
$EnvFile     = Join-Path $RepoRoot '.env'
$LocalDir    = Join-Path $RepoRoot '.local'
$ImportFile  = Join-Path $LocalDir 'mqttx-iotp-local.json'
$MarkerFile  = Join-Path $LocalDir 'mqttx-imported.sha256'
# Fixed id: importing again updates the same MQTTX connection instead of adding a copy.
$ConnectionId = '6f3b2c1e-8d4a-4e5b-9f10-2a7c3d9e1b01'
$Stamp        = '2026-12-08 00:00:00'

function Write-Step([string]$Text) { Write-Host ''; Write-Host "==> $Text" -ForegroundColor Cyan }
function Write-Ok([string]$Text)   { Write-Host "  [ OK ] $Text" -ForegroundColor Green }
function Write-Warn2([string]$Text){ Write-Host "  [WARN] $Text" -ForegroundColor Yellow }

# Every step is also written to logs\open-demo.log, so a problem can be diagnosed afterwards.
$OpenLog = Join-Path $RepoRoot 'logs\open-demo.log'
function Write-Log([string]$Text) {
  try {
    New-Item -ItemType Directory -Force -Path (Split-Path $OpenLog) | Out-Null
    Add-Content -LiteralPath $OpenLog -Value ((Get-Date -Format 'yyyy-MM-ddTHH:mm:ss.fffzzz') + ' ' + $Text) -Encoding ascii
  } catch { }
}

# Opens a URL in the default browser. Falls back to explorer.exe, which uses the same
# file association, if Start-Process fails. Returns $true when a launch call succeeded.
function Open-Url([string]$Url) {
  try {
    Start-Process -FilePath $Url -ErrorAction Stop | Out-Null
    Write-Log "open: Start-Process $Url ok"
    return $true
  } catch {
    Write-Log "open: Start-Process $Url failed: $($_.Exception.Message)"
  }
  try {
    Start-Process -FilePath 'explorer.exe' -ArgumentList $Url -ErrorAction Stop | Out-Null
    Write-Log "open: explorer.exe $Url ok"
    return $true
  } catch {
    Write-Log "open: explorer.exe $Url failed: $($_.Exception.Message)"
    return $false
  }
}

function Get-EnvValue([string]$Name, [string]$Default) {
  $line = Get-Content -LiteralPath $EnvFile | Where-Object { $_ -match "^$Name=" } | Select-Object -First 1
  if ($line) { return $line.Substring($Name.Length + 1) }
  return $Default
}

function Find-Mqttx {
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\MQTTX\MQTTX.exe'),
    (Join-Path $env:ProgramFiles 'MQTTX\MQTTX.exe')
  )
  if (${env:ProgramFiles(x86)}) { $candidates += (Join-Path ${env:ProgramFiles(x86)} 'MQTTX\MQTTX.exe') }
  foreach ($c in $candidates) { if (Test-Path -LiteralPath $c) { return @{ Path = $c } } }
  # Start menu shortcut (any installer) or Microsoft Store app.
  if (Get-Command Get-StartApps -ErrorAction SilentlyContinue) {
    $app = Get-StartApps | Where-Object { $_.Name -like 'MQTTX*' } | Select-Object -First 1
    if ($app) { return @{ Path = "shell:AppsFolder\$($app.AppID)" } }
  }
  return $null
}

Set-Location -LiteralPath $RepoRoot
Write-Log "=== open-demo (PowerShell $($PSVersionTable.PSVersion)) ==="

# 1. Is the demo running? ---------------------------------------------------------
Write-Step 'Checking the demo is running'
if (-not (Test-Path -LiteralPath $EnvFile)) {
  Write-Host '  [FAIL] No .env yet. Double-click start-demo.cmd first.' -ForegroundColor Red
  exit 1
}
$running = @(docker compose --env-file $EnvFile -f $ComposeFile ps --status running --services 2>$null)
if ($running -notcontains 'mosquitto') {
  Write-Host '  [FAIL] The broker is not running. Double-click start-demo.cmd first.' -ForegroundColor Red
  exit 1
}
Write-Ok ('Running: ' + ($running -join ', '))

# 2. MQTTX connection file ------------------------------------------------------------
Write-Step 'Preparing the MQTTX connection'
$org = Get-EnvValue 'IOTP_SIM_ORG_ID' 'demo-org'
$subscription = {
  param([string]$Topic, [string]$Alias, [string]$Color)
  [ordered]@{ topic = $Topic; qos = 1; disabled = $false; alias = $Alias; color = $Color; createAt = $Stamp }
}
$connection = [ordered]@{
  id                 = $ConnectionId
  name               = 'iotp-local'
  clientId           = 'mqttx-iotp'
  clientIdWithTime   = $true
  host               = 'localhost'
  port               = 1883
  protocol           = 'mqtt'
  path               = '/mqtt'
  ssl                = $false
  certType           = ''
  rejectUnauthorized = $true
  ca                 = ''
  cert               = ''
  key                = ''
  clean              = $true
  keepalive          = 60
  connectTimeout     = 10
  reconnect          = $false
  reconnectPeriod    = 4000
  username           = 'dev-viewer'
  password           = (Get-EnvValue 'IOTP_MQTT_VIEWER_PASSWORD' '')
  mqttVersion        = '5.0'
  unreadMessageCount = 0
  messages           = @()
  subscriptions      = @(
    (& $subscription "org/$org/dev/+/telemetry" 'telemetry' '#34C388'),
    (& $subscription "org/$org/dev/+/status" 'status' '#6ECBEE')
  )
  will               = [ordered]@{ lastWillTopic = ''; lastWillPayload = ''; lastWillQos = 0; lastWillRetain = $false; properties = @{} }
  properties         = @{}
  parentId           = $null
  isCollection       = $false
  createAt           = $Stamp
  updateAt           = $Stamp
}
New-Item -ItemType Directory -Force -Path $LocalDir | Out-Null
$json = ConvertTo-Json -InputObject @($connection) -Depth 6
[System.IO.File]::WriteAllText($ImportFile, $json, (New-Object System.Text.UTF8Encoding($false)))
$hash = (Get-FileHash -LiteralPath $ImportFile -Algorithm SHA256).Hash
$imported = (Test-Path -LiteralPath $MarkerFile) -and ((Get-Content -LiteralPath $MarkerFile -Raw).Trim() -eq $hash)
Write-Ok 'Connection file ready: .local\mqttx-iotp-local.json (git-ignored, contains the viewer password)'

# 3. Open MQTTX ------------------------------------------------------------------------
Write-Step 'Opening MQTTX'
$mqttx = Find-Mqttx
if ($mqttx) {
  Start-Process -FilePath $mqttx.Path | Out-Null
  Write-Ok 'MQTTX started'
} else {
  Write-Warn2 'MQTTX not found. Install it with: winget install EMQX.MQTTX   (or from https://mqttx.app)'
}

if ($imported) {
  Write-Host '  In MQTTX: click the connection "iotp-local", then Connect. The data appears every 5 s.'
} else {
  Set-Clipboard -Value $ImportFile
  Write-Host ''
  Write-Host '  One-time import (MQTTX has no way to add a connection from outside):' -ForegroundColor White
  Write-Host '    1. In MQTTX click Settings (gear icon, bottom left), then Data Recovery (under Advanced).'
  Write-Host '    2. Format: JSON.'
  Write-Host '    3. Click the file field and press Ctrl+V: the file path is already on your clipboard.'
  Write-Host '       (Or browse to .local\mqttx-iotp-local.json in the repo.)'
  Write-Host '    4. Click Confirm. Then open the connection "iotp-local" and click Connect.'
  Write-Host '       The subscriptions to telemetry and status are already included.'
  Write-Host ''
  $answer = Read-Host '  Press Enter when the import is done (type S to skip for now)'
  if ($answer -notmatch '^[sS]') {
    Set-Content -LiteralPath $MarkerFile -Value $hash -Encoding ascii
    Write-Ok 'Import remembered. Next time MQTTX just opens; no import needed unless .env changes.'
  }
}

# 4. Node-RED -------------------------------------------------------------------------
if (-not $NoNodeRed) {
  Write-Step 'Opening Node-RED'
  Set-Clipboard -Value (Get-EnvValue 'IOTP_NODERED_ADMIN_PASSWORD' '')
  if (Open-Url 'http://localhost:1880/') { Write-Ok 'Browser opened at http://localhost:1880' }
  else { Write-Warn2 'Could not open the browser. Open http://localhost:1880 yourself.' }
  Write-Host '  Log in as "admin". The password is on your clipboard: click the password field and press Ctrl+V.'
  Write-Host '  Tip: let the browser save it, then you never need to paste it again.'
}

# 5. Dashboard (opened last, so its tab is the one in front) ----------------------------
Write-Step 'Opening the demo dashboard'
$DashboardUrl = 'http://localhost:8090/'
Write-Log "dashboard: waiting for $DashboardUrl"
Write-Host '  Waiting for the dashboard to answer (up to 20 s)...'
$ready = $false
for ($i = 0; $i -lt 20 -and -not $ready; $i++) {
  try {
    # 127.0.0.1, not localhost: Docker publishes the port on IPv4 only.
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8090/healthz' -UseBasicParsing -TimeoutSec 1 -ErrorAction Stop
    $ready = ($r.StatusCode -eq 200)
  } catch {
    Write-Log "dashboard: health check $($i + 1) failed: $($_.Exception.Message)"
    Start-Sleep -Seconds 1
  }
}
Write-Log "dashboard: ready=$ready"
if ($ready) { Write-Ok 'Dashboard is answering' }
else { Write-Warn2 'The dashboard did not answer within 20 s; opening it anyway. If the page is empty, reload it in a few seconds.' }
$opened = Open-Url $DashboardUrl
if ($opened) { Write-Ok "Browser opened at $DashboardUrl (live temperature and humidity chart, no login on localhost)" }
else { Write-Warn2 "Could not open the browser. Open $DashboardUrl yourself and send logs\open-demo.log." }

Write-Host ''
Write-Host '  Dashboard : http://localhost:8090' -ForegroundColor White
Write-Host '  Node-RED  : http://localhost:1880' -ForegroundColor White
Write-Log 'open-demo finished'
exit 0
