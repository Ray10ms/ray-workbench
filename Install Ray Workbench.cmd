@echo off
setlocal
cd /d "%~dp0"
title Install Ray Workbench
if not exist ".\packaging\ray-windows\install.ps1" (
  where.exe git.exe >nul 2>nul
  if errorlevel 1 (
    echo Install Git for Windows, then run this file again.
    pause
    exit /b 1
  )
  if exist "%LOCALAPPDATA%\RayWorkbench\source" (
    echo The source folder already exists. Run Install Ray Workbench.cmd from that folder.
    pause
    exit /b 1
  )
  git.exe clone -c core.longpaths=true -c core.autocrlf=false --depth 1 --single-branch --branch feat/agent-workbench https://github.com/Ray10ms/ray-workbench.git "%LOCALAPPDATA%\RayWorkbench\source"
  if errorlevel 1 (
    pause
    exit /b 1
  )
  cd /d "%LOCALAPPDATA%\RayWorkbench\source"
)
where.exe pwsh.exe >nul 2>nul
if errorlevel 1 (
  powershell.exe -NoProfile -Command "$r=Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Select-Object -First 1; if ($r) {$p=Join-Path $r.InstallLocation 'dependencies\native\powershell\pwsh.exe'}; if (!$p -or !(Test-Path -LiteralPath $p)) {Write-Output 'Install PowerShell 7 first, then run this installer again.'; exit 1}; & $p -NoProfile -File '.\packaging\ray-windows\install.ps1'; exit $LASTEXITCODE"
) else (
  pwsh.exe -NoProfile -File ".\packaging\ray-windows\install.ps1"
)
if errorlevel 1 (
  echo Installation failed. Review the message above.
  pause
  exit /b 1
)
pause
