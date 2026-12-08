@echo off
rem Double-click to check requirements, then build and start the local demo.
rem Logic lives in tools\windows\start-demo.ps1. ExecutionPolicy Bypass applies to this one process only.
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\windows\start-demo.ps1" %*
set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" echo Start failed (exit code %RC%). Full log: logs\start-demo.log
pause
exit /b %RC%
