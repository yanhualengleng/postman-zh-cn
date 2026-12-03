@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launch.ps1" launch %*
set "result=%errorlevel%"
if not "%result%"=="0" (
  echo.
  echo Launch failed. Original package and backups are preserved. Review the message above.
  pause
)
exit /b %result%
