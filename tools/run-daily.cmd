@echo off
rem Local Windows scheduler entry for V5.0 policy automation.
rem Called by tools/install-schedule.ps1 (Task Scheduler) or run manually.
rem ASCII only to avoid codepage issues in cmd.exe.
setlocal
cd /d "%~dp0.."
if not exist logs mkdir logs
echo === FAPD daily run %DATE% %TIME% === >> logs\run-daily.log
node tools\daily-update.js >> logs\run-daily.log 2>&1
set SCANCODE=%ERRORLEVEL%
node tools\open-pr.js >> logs\run-daily.log 2>&1
set PRCODE=%ERRORLEVEL%
echo exit scan=%SCANCODE% pr=%PRCODE% >> logs\run-daily.log
exit /b %SCANCODE%
