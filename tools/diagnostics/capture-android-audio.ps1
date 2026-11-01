param(
    [string]$AdbPath = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $AdbPath)) {
    throw 'ADB was not found. Pass -AdbPath with the Android SDK platform-tools adb.exe path.'
}
$devices = @(& $AdbPath devices)
$connected = @($devices | Where-Object { $_ -match '^\S+\s+device$' })
if ($connected.Count -ne 1) {
    $devices | Write-Host
    throw 'Connect exactly one Android device, enable USB debugging, and accept its debugging prompt.'
}

Write-Host 'Reproduce the silence first: tap an app button, then enter a quiz. This reads recent logs without clearing them.'
$reportPath = Join-Path $PSScriptRoot 'android-audio-report.txt'
$report = @(
    "DoggyDex audio report: $(Get-Date -Format o)"
    "Android: $(& $AdbPath shell getprop ro.build.version.release)"
    "Model: $(& $AdbPath shell getprop ro.product.model)"
    '--- Recent app/audio errors ---'
)
$report += & $AdbPath logcat -d -t 5000 -v time 'ReactNativeJS:V' 'AudioModule:V' 'AudioPlayer:V' 'ExoPlayerImplInternal:V' 'ExoPlayerImpl:V' 'AudioTrack:W' 'MediaCodec:W' 'AndroidRuntime:E' '*:S'
$report += '--- Audio routing, media volume, and focus ---'
$report += (& $AdbPath shell dumpsys audio | Select-String -Pattern 'STREAM_MUSIC|Muted:|Current:|mMode=|mAudioFocus|focus stack|pack:|gain:|loss:|Bluetooth|A2DP|SCO' | ForEach-Object { $_.Line })
$report | Set-Content -LiteralPath $reportPath -Encoding utf8
Write-Host "Saved diagnostic report to $reportPath"
