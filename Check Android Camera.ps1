$ErrorActionPreference = 'Stop'
$adb = (Get-Command adb.exe -ErrorAction SilentlyContinue).Source
if (!$adb) { $adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" }
if (!(Test-Path -LiteralPath $adb)) { throw 'Android SDK Platform Tools required. Install via Android Studio SDK Manager or add platform-tools to PATH.' }
$health = Invoke-RestMethod 'http://127.0.0.1:4187/api/health'
if (!$health.ok) { throw 'Start the local Docker trial first.' }
if ($args -contains '-Disconnect') {
    & $adb -d reverse --remove tcp:4187
    exit $LASTEXITCODE
}
& $adb -d reverse --no-rebind tcp:4187 tcp:4187
if ($LASTEXITCODE) { throw 'Connect exactly one Android phone and approve USB debugging. Check for an existing forward on port 4187.' }
& $adb -d shell am start -a android.intent.action.VIEW -d http://127.0.0.1:4187/camera-check
if ($LASTEXITCODE) { throw 'Open http://127.0.0.1:4187/camera-check on the phone.' }
Write-Output 'Capture an object, crop, restore and discard. Run this script with -Disconnect after testing.'
