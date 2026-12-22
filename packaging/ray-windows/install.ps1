#Requires -Version 7.0
[CmdletBinding()]
param(
  [string]$Destination = "$env:LOCALAPPDATA\Programs\RayWorkbench",
  [string]$Cache = "$env:LOCALAPPDATA\RayWorkbench\downloads",
  [switch]$UseExistingBuild,
  [switch]$NoShortcut
)

$ErrorActionPreference = 'Stop'
if (!$IsWindows -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
  throw 'Ray Workbench Desktop requires Windows x64.'
}
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$client = Join-Path $root 'apps\web\dist'
$Destination = [IO.Path]::GetFullPath($Destination)
$Cache = [IO.Path]::GetFullPath($Cache)
if (Test-Path -LiteralPath $Destination) {
  throw "The destination already exists. Choose a new -Destination to keep that installation. $Destination"
}
$null = New-Item -ItemType Directory -Path $Cache -Force
$stage = Join-Path $Cache ([Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $stage
$tar = (Get-Command tar.exe -CommandType Application -ErrorAction Stop).Source

function Get-RayPackage([string]$name, [string]$url, [string]$sha256) {
  $archive = Join-Path $Cache $name
  if (!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive).Hash -ne $sha256) {
    Write-Host "Downloading $name"
    $partial = Join-Path $stage "$name.part"
    & curl.exe -fSL --proto '=https' --proto-redir '=https' --retry 4 --connect-timeout 20 -o $partial $url
    if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $partial).Hash -ne $sha256) {
      throw "Download or checksum failed for $name."
    }
    Copy-Item -LiteralPath $partial -Destination $archive -Force
  }
  Write-Host "Verified $name"
  return $archive
}

function Expand-RayPackage([string]$archive, [string]$folder, [int]$strip) {
  $null = New-Item -ItemType Directory -Path $folder -Force
  & $tar -xf $archive -C $folder "--strip-components=$strip"
  if ($LASTEXITCODE -ne 0) { throw "Extraction failed for $archive." }
}

$nodeArchive = Get-RayPackage node.tgz 'https://registry.npmjs.org/node-win-x64/-/node-win-x64-26.15.1.tgz' '65092B9BBDBCFE856322ABA9306F81FDEC66FFB66818591E5857DAFB430326B2'
$nodeFolder = Join-Path $stage 'node'
Expand-RayPackage $nodeArchive $nodeFolder 1
$node = Join-Path $nodeFolder 'bin\node.exe'
if ((& $node --version) -ne 'v26.15.1') { throw 'Unexpected Node version.' }
if (!$UseExistingBuild) {
  $pnpmArchive = Get-RayPackage pnpm.tgz 'https://registry.npmjs.org/@pnpm/exe.win32-x64/-/exe.win32-x64-12.26.0.tgz' '236FB7491950115A2207C3B58E52A3FC48E7120BBB1169180ADA37A85DDD3194'
  $pnpmFolder = Join-Path $stage 'pnpm'
  Expand-RayPackage $pnpmArchive $pnpmFolder 1
  $env:PATH = (Split-Path $node) + ';' + $pnpmFolder + ';' + $env:PATH
  $env:T3CODE_WEB_SOURCEMAP = '0'
  $env:APP_VERSION = '0.1.17'
  $env:RAYON_NUM_THREADS = '3'
  $env:NODE_OPTIONS = '--max-old-space-size=4096'
  Push-Location -LiteralPath $root
  try {
    & "$pnpmFolder\pnpm.exe" --filter '@t3tools/web...' --filter '@t3tools/monorepo' --filter '@t3tools/scripts...' --filter 't3...' --filter '@t3tools/desktop...' --filter './oxlint-plugin-t3code' install --frozen-lockfile --ignore-scripts --network-concurrency=8
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    Set-Location -LiteralPath (Join-Path $root 'apps\web')
    & "$root\node_modules\.bin\vp.cmd" build
    if ($LASTEXITCODE -ne 0) { throw 'Web client build failed.' }
  } finally { Pop-Location }
}
if (!(Test-Path -LiteralPath "$client\third-party-licenses.json") -or
    !(Select-String -LiteralPath "$client\index.html" -SimpleMatch '<title>Ray Workbench' -Quiet)) {
  throw 'Ray Workbench web build not found.'
}
$serverArchive = Get-RayPackage t3.zip 'https://github.com/pingdotgg/t3code/releases/download/v0.1.17/t3-0.1.17-win32-x64.zip' '9AC0650518E96406EA44C5D81DC5AB4E6BAF31637A054FDF0E7DDF00BB18295A'
$claudeArchive = Get-RayPackage claude.tgz 'https://registry.npmjs.org/@anthropic-ai/claude-code-win32-x64/-/claude-code-win32-x64-2.1.355.tgz' '5FEFB15DF97AB5BBC74783DD0A1DD12B4627817270C6BEA3F98FE4ED1EA50BF5'
$sdkArchive = Get-RayPackage wv2sdk.zip 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg' 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$sdk = Join-Path $stage 'sdk'
Expand-RayPackage $sdkArchive $sdk 0
$app = Join-Path $stage 'app'
$null = New-Item -ItemType Directory -Path $app
& $tar -xf $serverArchive -C $app --strip-components=1 --exclude 't3-0.1.17-win32-x64/client' --exclude 't3-0.1.17-win32-x64/client/*'
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath "$app\t3.exe")) { throw 'Server extraction failed.' }
Expand-RayPackage $claudeArchive "$app\claude" 1
Copy-Item -LiteralPath $node,(Join-Path $root 'LICENSE') -Destination $app
Copy-Item -LiteralPath $client -Destination "$app\client" -Recurse
& "$PSScriptRoot\build.ps1" -Sdk $sdk -Destination $app
foreach ($name in 'Login Claude Code.cmd','Stop Ray Workbench.cmd') {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $app
}
$parent = Split-Path -Parent $Destination
$null = New-Item -ItemType Directory -Path $parent -Force
if (Test-Path -LiteralPath $Destination) { throw 'Destination appeared during install.' }
$sourceDir = (Resolve-Path -LiteralPath $app).Path
if ($sourceDir -ne [IO.Path]::GetFullPath((Join-Path $stage 'app')) -or
    !$sourceDir.StartsWith($Cache.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase) -or
    $Destination -ne (Join-Path (Resolve-Path -LiteralPath $parent).Path (Split-Path -Leaf $Destination))) {
  throw 'Unexpected source or destination directory.'
}
if ([IO.Path]::GetPathRoot($sourceDir) -eq [IO.Path]::GetPathRoot($Destination)) {
  [IO.Directory]::Move($sourceDir, $Destination)
} else {
  Copy-Item -LiteralPath $sourceDir -Destination $Destination -Recurse
}
$exe = Join-Path $Destination 'Ray Workbench.exe'
if (!$NoShortcut) {
  $shortcut = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Ray Workbench.lnk'
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($shortcut)
  if ((Test-Path -LiteralPath $shortcut) -and $link.TargetPath -ne $exe) {
    Write-Warning 'Kept the existing shortcut. Create a shortcut to the new executable manually.'
  } else {
    $link.TargetPath = $exe
    $link.WorkingDirectory = $Destination
    $link.IconLocation = "$exe,0"
    $link.Save()
  }
}
Write-Host "Ready: $exe"
Write-Host 'Sign into Codex and Claude Code on this PC. No prior sessions are imported.'
