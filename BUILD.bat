@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Source\build-release.ps1" %*
pause
