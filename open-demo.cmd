@echo off
rem Double-click to open MQTTX and Node-RED for the running demo (start-demo.cmd does this too).
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\windows\open-demo.ps1" %*
set "RC=%ERRORLEVEL%"
echo.
pause
exit /b %RC%
