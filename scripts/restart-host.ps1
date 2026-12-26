# Restart the DSH desktop Host so the swarm watchdog (lib/watchdog.js) loads.
#
# Why a detached script: the Host is the process this agent runs inside, so the kill
# has to outlive the turn that asks for it. Run it through WMI (Win32_Process.Create)
# so it is not a child of the Host and survives the Host's death.
#
#   Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
#     CommandLine = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "<this file>"'
#   }
#
# Writes everything it did to ~/.dsh/logs/watchdog/restart-report.txt.
param(
  [string]$AppExe = (Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\DeepSeek Harness.exe'),
  [int]$DelaySeconds = 15,
  [int]$OldHostPid = 0
)

$ErrorActionPreference = 'Continue'
$watchdogDir = Join-Path $env:USERPROFILE '.dsh\logs\watchdog'
New-Item -ItemType Directory -Force -Path $watchdogDir | Out-Null
$log = Join-Path $watchdogDir 'restart-report.txt'

function Say([string]$message) {
  $line = '{0}  {1}' -f (Get-Date -Format o), $message
  Add-Content -Path $log -Value $line -Encoding utf8
}

function Get-HostProcesses {
  Get-CimInstance Win32_Process -Filter "Name='DeepSeek Harness.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*dsh-desktop-host*' }
}

Say "restart script booted (pid=$PID, delay=${DelaySeconds}s, oldHostPid=$OldHostPid)"
Start-Sleep -Seconds $DelaySeconds

# 1. Stop the Host. The Electron shell owns it, so it may respawn one on its own.
$candidates = @()
if ($OldHostPid -gt 0) { $candidates += $OldHostPid }
foreach ($proc in (Get-HostProcesses)) { $candidates += [int]$proc.ProcessId }
$candidates = $candidates | Sort-Object -Unique

foreach ($pidToKill in $candidates) {
  if (Get-Process -Id $pidToKill -ErrorAction SilentlyContinue) {
    Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
    Say "killed host pid=$pidToKill"
  }
}
if ($candidates.Count -eq 0) { Say 'no host process found to kill' }

# 2. Give the shell a chance to respawn; otherwise restart the whole app.
$respawned = $null
$deadline = (Get-Date).AddSeconds(30)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Milliseconds 1500
  $hosts = @(Get-HostProcesses)
  if ($hosts.Count -gt 0) { $respawned = $hosts[0]; break }
}

if ($respawned) {
  Say "shell respawned the host: pid=$($respawned.ProcessId)"
} else {
  Say 'shell did not respawn the host; restarting the whole app'
  Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 5
  if (Test-Path $AppExe) {
    Start-Process -FilePath $AppExe
    Say "app relaunched: $AppExe"
  } else {
    Say "APP EXE MISSING: $AppExe -- start the app by hand"
  }
}

# 3. Wait for the watchdog to prove the plugin loaded.
$watchdogLog = Join-Path $watchdogDir 'watchdog.jsonl'
$heartbeat = Join-Path $watchdogDir 'watchdog-heartbeat.json'
$deadline = (Get-Date).AddSeconds(180)
$startLine = $null
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 3
  if (Test-Path $watchdogLog) {
    $hit = Get-Content $watchdogLog -Tail 40 -ErrorAction SilentlyContinue |
      Where-Object { $_ -like '*"kind":"start"*' } |
      Select-Object -Last 1
    if ($hit) { $startLine = $hit; break }
  }
}

if ($startLine) {
  Say "watchdog armed: $startLine"
} else {
  Say "watchdog start line NOT found within 180s (log exists: $(Test-Path $watchdogLog))"
}

# 4. Resolve the new Host pid and GUI port, then probe the inspector.
$hostPid = $null
if (Test-Path $heartbeat) {
  try {
    $beat = Get-Content $heartbeat -Raw | ConvertFrom-Json
    $hostPid = $beat.pid
    Say "heartbeat: pid=$($beat.pid) ticks=$($beat.ticks) inspectPort=$($beat.inspectPort) maxLagMs=$($beat.maxLagMs)"
  } catch {
    Say "heartbeat unreadable: $($_.Exception.Message)"
  }
}

if (-not $hostPid) {
  $hosts = @(Get-HostProcesses)
  if ($hosts.Count -gt 0) { $hostPid = [int]$hosts[0].ProcessId }
}

if ($hostPid) {
  $listener = Get-NetTCPConnection -OwningProcess $hostPid -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalAddress -eq '127.0.0.1' } |
    Select-Object -First 1
  if ($listener) { Say "new GUI URL: http://127.0.0.1:$($listener.LocalPort)" }
  else { Say "no loopback listener found for host pid=$hostPid" }
}

try {
  $probe = Invoke-WebRequest -Uri 'http://127.0.0.1:9229/json/list' -UseBasicParsing -TimeoutSec 5
  Say "inspector /json/list: HTTP $($probe.StatusCode)"
} catch {
  Say "inspector probe failed: $($_.Exception.Message)"
}

Say 'restart script done'
