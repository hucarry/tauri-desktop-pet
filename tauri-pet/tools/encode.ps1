# Encode a (alpha-channel) source video into a WebM (VP9 + yuva420p) for DeskPet.
# Usage:
#   .\tools\encode.ps1 -InputPath '<source.mov>' -Name idle_sit_loop
#   .\tools\encode.ps1 -InputPath '<source.mov>' -Name idle_sit_loop -AutoCrop
#   .\tools\encode.ps1 -InputPath '<bridge.mov>' -Name sit_to_lay -Bridge -AutoCrop
#   .\tools\encode.ps1 -InputPath '<source.mov>' -Name idle_sit_loop -Normalize
#   .\tools\encode.ps1 -InputPath '<source.mov>' -Name idle_sit_loop -Normalize -SourceHeadWidth 182
# Output goes to public/assets/{clips,bridges}/<Name>.webm
#
# -AutoCrop:  detect alpha bbox per clip, crop to it. Each clip ends up at its own size.
# -CropBox:   force one fixed bbox across many clips (manual unification).
# -Normalize: measure the visible cat across every frame, then SCALE so it
#             reaches the same target height or calibrated head width and PAD
#             onto a shared transparent canvas with a bottom-center anchor.

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$InputPath,

    [Parameter(Mandatory = $true)]
    [string]$Name,

    [int]$Crf = 26,

    [switch]$Bridge,

    [switch]$AutoCrop,

    # Alpha threshold for cropdetect (0-255). Higher = stricter (smaller bbox).
    [int]$CropLimit = 16,

    # Round bbox dimensions to multiple of N (must be even for VP9).
    [int]$CropRound = 2,

    # Expand the detected bbox by N pixels on each side (clamped to source).
    # Useful when fur tips / ear edges have low alpha and get cut off.
    [int]$CropMargin = 0,

    # Manual bbox in 'W:H:X:Y' form. Mutually exclusive with -AutoCrop.
    # Use this to force several clips to share the same crop rectangle so
    # they line up consistently in the same Tauri window.
    [string]$CropBox = '',

    # Normalize cat size across clips. Implies bbox detection.
    [switch]$Normalize,

    # When -Normalize: median subject height in output pixels if no head
    # calibration is supplied.
    [int]$TargetHeight = 552,

    # When -Normalize: optional head width measured on this input video.
    # With this set, every subject's output head width is 176 px on a 960 canvas.
    [int]$SourceHeadWidth = 0,

    # When -Normalize: shared canvas size for the output video.
    [int]$CanvasWidth  = 960,
    [int]$CanvasHeight = 720,

    # When -Normalize: anchor for placing the scaled bbox on the canvas.
    # bottom-center is best for sitting/lying cats (feet/belly stay put).
    [ValidateSet('bottom-center','center','bottom-left','bottom-right')]
    [string]$Anchor = 'bottom-center'
)

if (($AutoCrop -and $CropBox) -or ($Normalize -and ($AutoCrop -or $CropBox))) {
    throw 'Use exactly one of -AutoCrop / -CropBox / -Normalize.'
}

$ErrorActionPreference = 'Stop'

function Find-Ffmpeg {
    $cmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $wingetRoot = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
    if (Test-Path $wingetRoot) {
        $found = Get-ChildItem -Path $wingetRoot -Recurse -Filter ffmpeg.exe -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { return $found.FullName }
    }

    $other = @(
        (Join-Path $env:USERPROFILE 'scoop\shims\ffmpeg.exe'),
        'C:\ProgramData\chocolatey\bin\ffmpeg.exe'
    )
    foreach ($p in $other) {
        if (Test-Path $p) { return $p }
    }

    throw 'ffmpeg not found. Run "winget install Gyan.FFmpeg" or install manually.'
}

function Invoke-Native {
    # Run an exe and capture both stdout and stderr without letting
    # PS 5.1 promote stderr lines into terminating errors.
    # NOTE: parameter name MUST NOT be $Args (PS automatic variable).
    param(
        [Parameter(Mandatory = $true)] [string]$Exe,
        [Parameter(Mandatory = $true)] [string[]]$Arguments
    )
    $tmp = [System.IO.Path]::GetTempFileName()
    $oldEAP = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        # Stream stderr to temp file; stdout returned via assignment.
        $stdout = & $Exe @Arguments 2>$tmp
        $stderr = Get-Content -LiteralPath $tmp -ErrorAction SilentlyContinue
        return [pscustomobject]@{
            ExitCode = $LASTEXITCODE
            StdOut   = $stdout
            StdErr   = $stderr
        }
    } finally {
        $ErrorActionPreference = $oldEAP
        Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
    }
}

function Get-DecoderArguments {
    param(
        [Parameter(Mandatory = $true)] [string]$FfmpegExe,
        [Parameter(Mandatory = $true)] [string]$InputFile
    )
    $probe = Invoke-Native -Exe $FfmpegExe -Arguments @(
        '-hide_banner', '-i', $InputFile, '-map', '0:v:0', '-c:v', 'copy', '-frames:v', '0', '-f', 'null', '-'
    )
    $video = $probe.StdErr | Select-String -Pattern 'Video: (vp8|vp9)\b' | Select-Object -First 1
    if (-not $video) { return @() }
    $decoder = if ($video.Matches[0].Groups[1].Value -eq 'vp9') { 'libvpx-vp9' } else { 'libvpx' }
    # The default VPx decoder drops WebM's separate alpha plane on some FFmpeg builds.
    return @('-c:v', $decoder)
}

function Get-AlphaCrop {
    # NOTE: $Input is also a PS automatic variable; do NOT use as parameter name.
    param(
        [Parameter(Mandatory = $true)] [string]$FfmpegExe,
        [Parameter(Mandatory = $true)] [string]$InputFile,
        [int]$Limit = 16,
        [int]$Round = 2
    )
    Write-Host "[encode] probing alpha bbox (limit=$Limit, round=$Round)..." -ForegroundColor DarkGray
    $decoderArgs = Get-DecoderArguments -FfmpegExe $FfmpegExe -InputFile $InputFile
    $vf = "alphaextract,bbox=min_val=$Limit"
    $probeArgs = @('-hide_banner') + $decoderArgs + @(
        '-i', $InputFile, '-vf', $vf, '-f', 'null', '-'
    )
    $r = Invoke-Native -Exe $FfmpegExe -Arguments $probeArgs
    if ($r.ExitCode -ne 0) {
        Write-Host '--- ffmpeg stderr ---' -ForegroundColor DarkGray
        $r.StdErr | Select-Object -Last 20 | ForEach-Object { Write-Host $_ }
        throw "cropdetect probe failed (exit=$($r.ExitCode))"
    }
    $cropLines = $r.StdErr | Select-String -Pattern 'crop=(\d+):(\d+):(\d+):(\d+)'
    if (-not $cropLines) {
        throw "cropdetect produced no crop= line. Input may have no alpha channel."
    }
    $boxes = @(
        foreach ($line in $cropLines) {
            $match = $line.Matches[0]
            [pscustomobject]@{
                W = [int]$match.Groups[1].Value
                H = [int]$match.Groups[2].Value
                X = [int]$match.Groups[3].Value
                Y = [int]$match.Groups[4].Value
            }
        }
    )

    # Also pull source video resolution from the input stream banner.
    $dimLine = $r.StdErr | Select-String -Pattern 'Video:.*?, (\d+)x(\d+)' | Select-Object -First 1
    $srcW = 0; $srcH = 0
    if ($dimLine) {
        $srcW = [int]$dimLine.Matches[0].Groups[1].Value
        $srcH = [int]$dimLine.Matches[0].Groups[2].Value
    }

    return [pscustomobject]@{
        W    = (($boxes | ForEach-Object { $_.X + $_.W } | Measure-Object -Maximum).Maximum - ($boxes | ForEach-Object X | Measure-Object -Minimum).Minimum)
        H    = (($boxes | ForEach-Object { $_.Y + $_.H } | Measure-Object -Maximum).Maximum - ($boxes | ForEach-Object Y | Measure-Object -Minimum).Minimum)
        X    = ($boxes | ForEach-Object X | Measure-Object -Minimum).Minimum
        Y    = ($boxes | ForEach-Object Y | Measure-Object -Minimum).Minimum
        MedianH = ($boxes | ForEach-Object H | Sort-Object | Select-Object -Index ([Math]::Floor($boxes.Count / 2)))
        SrcW = $srcW
        SrcH = $srcH
    }
}

function Expand-Bbox {
    param(
        [Parameter(Mandatory = $true)] $Bbox,
        [Parameter(Mandatory = $true)] [int]$Margin,
        [int]$Round = 2
    )
    if ($Margin -le 0) { return $Bbox }
    $newX = [Math]::Max(0, $Bbox.X - $Margin)
    $newY = [Math]::Max(0, $Bbox.Y - $Margin)
    $newW = $Bbox.W + ($Bbox.X - $newX) + $Margin
    $newH = $Bbox.H + ($Bbox.Y - $newY) + $Margin
    if ($Bbox.SrcW -gt 0) { $newW = [Math]::Min($newW, $Bbox.SrcW - $newX) }
    if ($Bbox.SrcH -gt 0) { $newH = [Math]::Min($newH, $Bbox.SrcH - $newY) }
    # Re-round to keep VP9 happy.
    if ($Round -gt 1) {
        $newW = $newW - ($newW % $Round)
        $newH = $newH - ($newH % $Round)
    }
    return [pscustomobject]@{
        W    = $newW
        H    = $newH
        X    = $newX
        Y    = $newY
        SrcW = $Bbox.SrcW
        SrcH = $Bbox.SrcH
    }
}

$ffmpeg = Find-Ffmpeg
Write-Host "[encode] ffmpeg = $ffmpeg" -ForegroundColor DarkGray

if (-not (Test-Path -LiteralPath $InputPath)) {
    throw "Input file not found: $InputPath"
}

$inputAbs = (Resolve-Path -LiteralPath $InputPath).Path
$decoderArgs = Get-DecoderArguments -FfmpegExe $ffmpeg -InputFile $inputAbs
$root = Split-Path -Parent $PSScriptRoot
$subdir = if ($Bridge) { 'bridges' } else { 'clips' }
$outDir = Join-Path $root "public\assets\$subdir"
if (-not (Test-Path $outDir)) {
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
}
$outPath = Join-Path $outDir "$Name.webm"

Write-Host "[encode] input  = $inputAbs"
Write-Host "[encode] output = $outPath"
Write-Host "[encode] crf    = $Crf"

# Optional: detect alpha bounding box, build a -vf crop=... expression
$cropInfo = $null
$normInfo = $null
$vfFilters = @()
if ($AutoCrop) {
    $cropInfo = Get-AlphaCrop -FfmpegExe $ffmpeg -InputFile $inputAbs -Limit $CropLimit -Round $CropRound
    if ($CropMargin -gt 0) {
        $cropInfo = Expand-Bbox -Bbox $cropInfo -Margin $CropMargin -Round $CropRound
        Write-Host "[encode] expanded by $CropMargin px margin" -ForegroundColor DarkGray
    }
    Write-Host "[encode] alpha bbox (auto) = $($cropInfo.W) x $($cropInfo.H) at ($($cropInfo.X), $($cropInfo.Y))" -ForegroundColor Cyan
    $vfFilters += "crop=$($cropInfo.W):$($cropInfo.H):$($cropInfo.X):$($cropInfo.Y)"
}
elseif ($CropBox) {
    $parts = $CropBox -split ':'
    if ($parts.Count -ne 4) {
        throw "Invalid -CropBox value '$CropBox'. Expected 'W:H:X:Y' (e.g. '1426:936:206:132')."
    }
    $cropInfo = [pscustomobject]@{
        W = [int]$parts[0]
        H = [int]$parts[1]
        X = [int]$parts[2]
        Y = [int]$parts[3]
    }
    Write-Host "[encode] alpha bbox (manual) = $($cropInfo.W) x $($cropInfo.H) at ($($cropInfo.X), $($cropInfo.Y))" -ForegroundColor Cyan
    $vfFilters += "crop=$($cropInfo.W):$($cropInfo.H):$($cropInfo.X):$($cropInfo.Y)"
}
elseif ($Normalize) {
    $cropInfo = Get-AlphaCrop -FfmpegExe $ffmpeg -InputFile $inputAbs -Limit $CropLimit -Round $CropRound
    if ($CropMargin -gt 0) {
        $cropInfo = Expand-Bbox -Bbox $cropInfo -Margin $CropMargin -Round $CropRound
        Write-Host "[encode] expanded by $CropMargin px margin" -ForegroundColor DarkGray
    }
    Write-Host "[encode] alpha bbox (auto) = $($cropInfo.W) x $($cropInfo.H) at ($($cropInfo.X), $($cropInfo.Y))" -ForegroundColor Cyan

    $referenceHeight = if ($cropInfo.MedianH) { $cropInfo.MedianH } else { $cropInfo.H }
    if ($SourceHeadWidth -gt 0) {
        $scale = (176.0 * $CanvasWidth / 960.0) / $SourceHeadWidth
        Write-Host "[encode] calibrated head width: $SourceHeadWidth source px" -ForegroundColor Cyan
    }
    else {
        $scale = $TargetHeight / [double]$referenceHeight
    }
    $newH = [int][math]::Round($cropInfo.H * $scale)
    $newW = [int][math]::Round($cropInfo.W * $scale)
    # Force even (yuv420p requirement).
    if ($newW % 2 -ne 0) { $newW-- }
    if ($newH % 2 -ne 0) { $newH-- }
    if ($newW -lt 2 -or $newH -lt 2) { throw 'Normalized subject is too small. Check alpha detection and target settings.' }

    if ($newW -gt $CanvasWidth -or $newH -gt $CanvasHeight) {
        throw "Scaled bbox ${newW}x${newH} exceeds canvas ${CanvasWidth}x${CanvasHeight}. Lower -TargetHeight or raise -CanvasWidth/-CanvasHeight."
    }

    # Anchor placement on canvas.
    switch ($Anchor) {
        'bottom-center' {
            $padX = [int][math]::Floor(($CanvasWidth - $newW) / 2)
            $padY = $CanvasHeight - $newH
        }
        'center' {
            $padX = [int][math]::Floor(($CanvasWidth - $newW) / 2)
            $padY = [int][math]::Floor(($CanvasHeight - $newH) / 2)
        }
        'bottom-left' {
            $padX = 0
            $padY = $CanvasHeight - $newH
        }
        'bottom-right' {
            $padX = $CanvasWidth - $newW
            $padY = $CanvasHeight - $newH
        }
    }

    $normInfo = [pscustomobject]@{
        Scale  = $scale
        NewW   = $newW
        NewH   = $newH
        PadX   = $padX
        PadY   = $padY
        Anchor = $Anchor
    }
    Write-Host "[encode] normalize: scale=$([math]::Round($scale,3))  median bbox height=$referenceHeight  swept bbox->${newW}x${newH}  canvas=${CanvasWidth}x${CanvasHeight}  pad=($padX,$padY)  anchor=$Anchor" -ForegroundColor Cyan

    $vfFilters += "crop=$($cropInfo.W):$($cropInfo.H):$($cropInfo.X):$($cropInfo.Y)"
    $vfFilters += "scale=${newW}:${newH}:flags=lanczos"
    $vfFilters += "setsar=1"
    # Transparent pad: 8-digit hex RRGGBBAA, AA=00 means fully transparent.
    $vfFilters += "pad=${CanvasWidth}:${CanvasHeight}:${padX}:${padY}:color=0x00000000"
}

# VP9 with alpha. Key flags:
#   -pix_fmt yuva420p     enable alpha channel (required)
#   -auto-alt-ref 0       must be off, else alpha gets dropped
#   -g 9999               single keyframe for short clips => smaller
#   -an                   strip audio (pet has no sound)
$ffArgs = @('-y') + $decoderArgs + @('-i', $inputAbs)
if ($vfFilters.Count -gt 0) {
    $ffArgs += @('-vf', ($vfFilters -join ','))
}
$ffArgs += @(
    '-c:v', 'libvpx-vp9',
    '-pix_fmt', 'yuva420p',
    '-crf', $Crf,
    '-b:v', '0',
    '-auto-alt-ref', '0',
    '-row-mt', '1',
    '-tile-columns', '2',
    '-g', '9999',
    '-keyint_min', '9999',
    '-an',
    $outPath
)

& $ffmpeg @ffArgs
if ($LASTEXITCODE -ne 0) {
    throw "ffmpeg failed with exit code $LASTEXITCODE"
}

$info = Get-Item $outPath
$sizeMB = [math]::Round($info.Length / 1MB, 2)
Write-Host ""
Write-Host "[encode] DONE  $outPath  ($sizeMB MB)" -ForegroundColor Green
Write-Host "[encode] In actions.ts/bridges.ts, set the matching clip field to '/assets/$subdir/$Name.webm'"

if ($normInfo) {
    # All normalized clips share the same canvas, so window only needs to be
    # configured ONCE for the whole pet, regardless of how many clips you add.
    $winW = [int]([math]::Round($CanvasWidth  / 2.0))
    $winH = [int]([math]::Round($CanvasHeight / 2.0))
    Write-Host ""
    Write-Host "[encode] normalized canvas: ${CanvasWidth}x${CanvasHeight} (shared across all -Normalize clips)" -ForegroundColor Yellow
    Write-Host "[encode] suggested Tauri window size (assuming 2x DPI):" -ForegroundColor Yellow
    Write-Host "          width  = $winW"
    Write-Host "          height = $winH"
    Write-Host "        Update src-tauri/tauri.conf.json `"width`" / `"height`" once; future normalized clips will line up."
}
elseif ($cropInfo) {
    # Recommend a window size: roughly half the cropped pixels (assuming 2x DPI),
    # but the user can pick anything proportional.
    $winW = [int]([math]::Round($cropInfo.W / 2.0))
    $winH = [int]([math]::Round($cropInfo.H / 2.0))
    Write-Host ""
    Write-Host "[encode] suggested Tauri window size (16:9-agnostic, matches cat outline):" -ForegroundColor Yellow
    Write-Host "          width  = $winW"
    Write-Host "          height = $winH"
    Write-Host "        Update src-tauri/tauri.conf.json `"width`" / `"height`" to those values."
}
