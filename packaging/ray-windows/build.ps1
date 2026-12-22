param(
  [Parameter(Mandatory=$true)][string] $Sdk,
  [Parameter(Mandatory=$true)][string] $Destination
)
$ErrorActionPreference = 'Stop'
$Sdk = (Resolve-Path -LiteralPath $Sdk).Path
$Destination = (Resolve-Path -LiteralPath $Destination).Path
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
foreach ($file in 'lib\net462\Microsoft.Web.WebView2.Core.dll','lib\net462\Microsoft.Web.WebView2.WinForms.dll','runtimes\win-x64\native\WebView2Loader.dll') {
  $path = Join-Path $Sdk $file
  $sig = Get-AuthenticodeSignature -FilePath $path
  if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') {
    throw "Invalid Microsoft signature on $file"
  }
  Copy-Item -LiteralPath $path -Destination $Destination -Force
}
Copy-Item -LiteralPath (Join-Path $Sdk 'LICENSE.txt') -Destination (Join-Path $Destination 'WebView2-LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $Sdk 'NOTICE.txt') -Destination (Join-Path $Destination 'WebView2-NOTICE.txt') -Force
Add-Type -AssemblyName System.Drawing
# Draw the terminal mark from apps/web/public/ray-workbench.svg at native icon sizes.
$sizes = 16,24,32,48,64,128,256
$frames = [Collections.Generic.List[byte[]]]::new()
foreach ($size in $sizes) {
  $bitmap = [Drawing.Bitmap]::new($size,$size)
  $graphics = [Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.ScaleTransform(($size/48),($size/48))
  $outline = [Drawing.Drawing2D.GraphicsPath]::new()
  $outline.AddArc(0,0,14,14,180,90)
  $outline.AddArc(34,0,14,14,270,90)
  $outline.AddArc(34,34,14,14,0,90)
  $outline.AddArc(0,34,14,14,90,90)
  $outline.CloseFigure()
  $brush = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(37,37,38))
  $blue = [Drawing.Pen]::new([Drawing.Color]::FromArgb(101,184,243),4.5)
  $white = [Drawing.Pen]::new([Drawing.Color]::FromArgb(226,226,226),4)
  $graphics.FillPath($brush,$outline)
  $graphics.DrawLines($blue,[Drawing.Point[]]@([Drawing.Point]::new(10,13),[Drawing.Point]::new(21,24),[Drawing.Point]::new(10,35)))
  $graphics.DrawLine($white,24,34,39,34)
  $stream = [IO.MemoryStream]::new()
  $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
  $frames.Add($stream.ToArray())
  foreach ($item in $graphics,$bitmap,$outline,$brush,$blue,$white,$stream) { $item.Dispose() }
}
$icon = Join-Path $Destination 'RayWorkbench.ico'
$writer = [IO.BinaryWriter]::new([IO.File]::Create($icon))
try {
  $writer.Write([uint16]0)
  $writer.Write([uint16]1)
  $writer.Write([uint16]$frames.Count)
  $offset = 6 + 16 * $frames.Count
  for ($i=0; $i -lt $frames.Count; ++$i) {
    $writer.Write([byte]($sizes[$i] % 256))
    $writer.Write([byte]($sizes[$i] % 256))
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]32)
    $writer.Write([int]$frames[$i].Length)
    $writer.Write([int]$offset)
    $offset += $frames[$i].Length
  }
  foreach ($frame in $frames) { $writer.Write($frame) }
} finally { $writer.Dispose() }

$output = Join-Path $Destination 'Ray Workbench.exe'
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/win32icon:$icon" "/out:$output" "/win32manifest:$PSScriptRoot\RayWorkbench.manifest" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.dll "/reference:$Destination\Microsoft.Web.WebView2.Core.dll" "/reference:$Destination\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\RayWorkbench.cs"
if ($LASTEXITCODE -ne 0) { throw 'C# compilation failed.' }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'launch.cjs') -Destination $Destination -Force
Get-Item -LiteralPath $output | Select-Object Name,Length
