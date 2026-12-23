$ErrorActionPreference = 'Stop'
$base = Join-Path $env:LOCALAPPDATA 'RayWorkbench\Share'
$script = Join-Path $base 'share.py'
$folder = (Get-Content -LiteralPath (Join-Path $base 'config.json') -Raw | ConvertFrom-Json).folder
if (!(Test-Path -LiteralPath $folder -PathType Container) -or !(Test-Path -LiteralPath $script)) {
    throw 'Complete the Ray Cloud pairing first.'
}
$ws = New-Object -ComObject WScript.Shell
$folderLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Ray Cloud.lnk'
$open = $ws.CreateShortcut($folderLink)
if ((Test-Path -LiteralPath $folderLink) -and $open.TargetPath -ne $folder) { throw 'Shortcut already in use' }
$open.TargetPath = $folder
$open.Description = 'Folder bersama untuk proyek Ray Cloud di Ray VPS'
$open.Save()
$path = Join-Path ([Environment]::GetFolderPath('Startup')) 'Ray Workbench - Ray Cloud.lnk'
$link = $ws.CreateShortcut($path)
$arguments = '-I "' + $script + '" --loop'
if ((Test-Path -LiteralPath $path) -and $link.Arguments -ne $arguments) { throw 'Startup shortcut already in use' }
$link.TargetPath = (Get-Command pythonw.exe).Source
$link.Arguments = $arguments
$link.WorkingDirectory = $base
$link.Description = 'Sinkronkan folder Ray Cloud dengan proyek Ray Cloud di Ray VPS'
$link.Save()
Start-Process -FilePath $link.TargetPath -ArgumentList $arguments -WorkingDirectory $base -WindowStyle Hidden
