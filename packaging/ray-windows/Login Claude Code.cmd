@echo off
setlocal
cd /d "%~dp0claude"
".\claude.exe" auth login --claudeai
if errorlevel 1 pause
