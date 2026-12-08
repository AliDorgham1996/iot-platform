@echo off
rem Double-click to stop the local demo (data is kept).
rem To also delete all demo data: stop-demo.cmd -DeleteData
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\windows\stop-demo.ps1" %*
set "RC=%ERRORLEVEL%"
echo.
pause
exit /b %RC%
