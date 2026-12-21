param(
    [switch]$Uninstall,
    [string]$Time = '08:00',
    [string]$TaskName = 'FAPD-Policy-Scan'
)

# Registers/unregisters the local Windows scheduled task that runs the policy scan.
# Assets are ASCII-only so Windows PowerShell 5.1 reads this file correctly.
$root = Split-Path -Parent $PSScriptRoot
$cmd = '"' + (Join-Path $root 'tools\run-daily.cmd') + '"'

if ($Uninstall) {
    schtasks /Delete /TN $TaskName /F
    exit $LASTEXITCODE
}

schtasks /Create /TN $TaskName /SC DAILY /ST $Time /TR $cmd /F
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
schtasks /Query /TN $TaskName
