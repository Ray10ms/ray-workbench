@echo off
setlocal
cd /d "%~dp0"
".\node.exe" ".\launch.cjs" stop
if errorlevel 1 pause
