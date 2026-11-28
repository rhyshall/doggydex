param(
    [string]$AdbPath = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $AdbPath)) { throw 'ADB not found. Supply -AdbPath.' }
$devices = @(& $AdbPath devices)
$connected = @($devices | Where-Object { $_ -match '^\S+\s+device$' })
if ($connected.Count -ne 1) {
    $devices | Write-Host
    throw 'Connect one Android device, enable USB debugging and accept its debugging prompt.'
}
$appPackage = 'com.rhys_hall.dogquiz'
$reportPath = Join-Path $PSScriptRoot 'android-startup-report.txt'
$appProcess = ((& $AdbPath shell pidof $appPackage) -join ' ').Trim()
$report = @(
    "DoggyDex startup capture: $(Get-Date -Format o)"
    "Android: $(& $AdbPath shell getprop ro.build.version.release)"
    "Model: $(& $AdbPath shell getprop ro.product.model)"
    "App process: $appProcess"
    'Installed package version:'
)
$report += (& $AdbPath shell dumpsys package $appPackage | Select-String -Pattern 'versionCode=|versionName=|firstInstallTime=|lastUpdateTime=' | ForEach-Object { $_.Line })
$report += 'Window / splash state:'
$report += (& $AdbPath shell dumpsys window windows | Select-String -Pattern 'dogquiz|Splash Screen|mCurrentFocus|mFocusedApp|mDrawState' | ForEach-Object { $_.Line })
if ($appProcess -match '^\d+$') {
    $report += 'Recent logs for the running app:'
    $report += & $AdbPath logcat -d -t 3000 -v threadtime "--pid=$appProcess"
}
# Include fatal errors even if Android already terminated the app process.
$report += 'Recent fatal / JavaScript errors:'
$report += & $AdbPath logcat -d -t 3000 -v threadtime 'AndroidRuntime:E' 'ReactNativeJS:E' 'libc:F' '*:S'
$report | Set-Content -LiteralPath $reportPath -Encoding utf8
Write-Host "Saved $reportPath. No app data or logs were cleared."
