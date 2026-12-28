$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$filename = & node (Join-Path $projectRoot "server\platform.mjs")
if ($LASTEXITCODE -ne 0 -or $filename -notlike "*.exe") { throw "Unsupported installer target" }
$installer = Join-Path $projectRoot "release\out\$filename"
$testRoot = Join-Path $projectRoot "release\test-results"
$installDirectory = Join-Path $testRoot "AP 演習 ノート"
$shortcutDirectory = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\AP 演習ノート"
$shortcut = Join-Path $shortcutDirectory "AP 演習ノート.lnk"
$uninstallKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\APNote"
$dataDirectory = $env:AP_NOTE_DATA_DIR
$url = "http://127.0.0.1:5173/"

function Test-Listening {
    try {
        $response = Invoke-WebRequest -Uri $url -TimeoutSec 2 -UseBasicParsing
        return $response.StatusCode -eq 200
    }
    catch {
        return $false
    }
}

function Install-App {
    $startInfo = [System.Diagnostics.ProcessStartInfo]::new()
    $startInfo.FileName = $installer
    # NSIS consumes the entire unquoted remainder after /D=.
    $startInfo.Arguments = '/S /D=' + $installDirectory
    $startInfo.UseShellExecute = $false
    $process = [System.Diagnostics.Process]::Start($startInfo)
    if ($null -eq $process -or -not $process.WaitForExit(120000)) {
        throw "The Windows installer did not finish within two minutes."
    }
    if ($process.ExitCode -ne 0) {
        throw "Silent installation failed with exit code $($process.ExitCode)."
    }
}

if (-not (Test-Path -LiteralPath $installer -PathType Leaf)) {
    throw "Build the Windows installer before running this test."
}
if (-not $dataDirectory -or -not (Test-Path -LiteralPath $dataDirectory -PathType Container)) {
    throw "AP_NOTE_DATA_DIR must reference the prepared isolated test data."
}
if ((Test-Path -LiteralPath $uninstallKey) -or (Test-Path -LiteralPath $shortcutDirectory)) {
    throw "The desktop app is already installed. Run this check on a clean runner."
}
if (Test-Listening) {
    throw "Port 5173 is occupied before the installer smoke test."
}
New-Item -ItemType Directory -Force -Path $testRoot | Out-Null
if (Test-Path -LiteralPath $installDirectory) {
    throw "Test destination already exists: $installDirectory"
}

try {
    Install-App
    $uninstaller = Join-Path $installDirectory "uninstall.exe"
    foreach ($required in @(
        (Join-Path $installDirectory "APNote.exe"),
        (Join-Path $installDirectory "resources\app\package.json"),
        (Join-Path $installDirectory "APNote.install"),
        $shortcut,
        $uninstaller
    )) {
        if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
            throw "The installer did not create the expected file: $required"
        }
    }

    $noBrowserBefore = $env:AP_NOTE_LAUNCHER_NO_BROWSER
    $quitAfterBefore = $env:AP_NOTE_LAUNCHER_QUIT_AFTER_READY
    $env:AP_NOTE_LAUNCHER_NO_BROWSER = "1"
    $env:AP_NOTE_LAUNCHER_QUIT_AFTER_READY = "1"
    try {
        $startInfo = [System.Diagnostics.ProcessStartInfo]::new()
        $startInfo.FileName = $shortcut
        $startInfo.WorkingDirectory = $installDirectory
        $startInfo.UseShellExecute = $true
        $application = [System.Diagnostics.Process]::Start($startInfo)
        if ($null -eq $application -or -not $application.WaitForExit(60000)) {
            throw "The application did not start and close successfully through its Start Menu shortcut."
        }
        if ($application.ExitCode -ne 0) {
            throw "The launcher reported exit code $($application.ExitCode)."
        }
    }
    finally {
        if ($null -eq $noBrowserBefore) {
            Remove-Item Env:AP_NOTE_LAUNCHER_NO_BROWSER -ErrorAction SilentlyContinue
        }
        else {
            $env:AP_NOTE_LAUNCHER_NO_BROWSER = $noBrowserBefore
        }
        if ($null -eq $quitAfterBefore) {
            Remove-Item Env:AP_NOTE_LAUNCHER_QUIT_AFTER_READY -ErrorAction SilentlyContinue
        }
        else {
            $env:AP_NOTE_LAUNCHER_QUIT_AFTER_READY = $quitAfterBefore
        }
    }
    if (Test-Listening) {
        throw "The launcher left its local server running after it closed."
    }

    $userFile = Join-Path $installDirectory "user-file.txt"
    $dataFile = Join-Path $dataDirectory "user-data.json"
    Set-Content -LiteralPath $userFile -Value "keep this file" -Encoding utf8
    Set-Content -LiteralPath $dataFile -Value "{}" -Encoding utf8

    $updateSmoke = Join-Path $projectRoot "tests\update-pc-windows-smoke.mjs"
    $version = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
    & node $updateSmoke $installer (Join-Path $installDirectory "APNote.exe") $version
    if ($LASTEXITCODE -ne 0) {
        throw "The installed app could not apply the Windows update."
    }
    if (-not (Test-Path -LiteralPath $userFile -PathType Leaf)) {
        throw "An in-place update removed an unrelated file from the installation directory."
    }
    $process = Start-Process -FilePath $uninstaller -ArgumentList "/S" -Wait -PassThru
    if ($process.ExitCode -ne 0) {
        throw "Silent uninstall failed with exit code $($process.ExitCode)."
    }
    if (-not (Test-Path -LiteralPath $userFile -PathType Leaf)) {
        throw "Uninstall removed an unrelated file from the installation directory."
    }
    if (-not (Test-Path -LiteralPath $dataFile -PathType Leaf)) {
        throw "Uninstall removed the user's study data."
    }
    if ((Test-Path -LiteralPath (Join-Path $installDirectory "APNote.exe")) -or
        (Test-Path -LiteralPath (Join-Path $installDirectory "resources\app\package.json"))) {
        throw "Uninstall left the installed runtime behind."
    }
    if (Test-Path -LiteralPath $shortcut) {
        throw "Uninstall left the Start Menu entry behind."
    }
    if (Test-Path -LiteralPath $uninstallKey) {
        throw "Uninstall left the Add/Remove Programs entry behind."
    }
    Write-Output "Installed and updated from the setup EXE, launched and closed through the Start Menu shortcut, and uninstalled while preserving unrelated files and user data."
}
finally {
    if (Test-Listening) {
        Write-Warning "Port 5173 remains in use after the smoke test."
    }
}
