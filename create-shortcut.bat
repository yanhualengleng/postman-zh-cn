@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\create-shortcut.ps1" %*
set "result=%errorlevel%"
if not "%result%"=="0" (
  echo.
  echo Shortcut creation failed. The official Postman shortcut was not changed.
  pause
)
exit /b %result%
