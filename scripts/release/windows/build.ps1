$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$gui = Join-Path $root "release\gui"
$out = Join-Path $root "release\out"
$filename = & node (Join-Path $root "server\platform.mjs")
if ($LASTEXITCODE -ne 0 -or $filename -notlike "*.exe") { throw "Unsupported installer target" }
$installer = Join-Path $out "$filename"
$manifestPath = Join-Path $gui "resources\app\package.json"
if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
    throw "Electron application is missing: $manifestPath"
}
$version = (Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Invalid release version" }
foreach ($name in @("APNote.exe", "resources\app\package.json", "resources\app\LICENSE", "resources\app\NOTICE")) {
    if (-not (Test-Path -LiteralPath (Join-Path $gui $name) -PathType Leaf)) { throw "Missing Electron payload: $name" }
}

# Only remove exact files present in the packaged Electron directory. Empty
# directories are removed bottom-up, while files users added are preserved.
$removal = Join-Path $root "release\uninstall-files.nsh"
$files = Get-ChildItem -LiteralPath $gui -Force -Recurse
$commands = @(
    foreach ($file in $files | Where-Object { -not $_.PSIsContainer }) {
        'Delete "$INSTDIR\' + $file.FullName.Substring($gui.Length + 1).Replace('$','$$') + '"'
    }
    foreach ($dir in $files | Where-Object PSIsContainer | Sort-Object FullName -Descending) {
        'RMDir "$INSTDIR\' + $dir.FullName.Substring($gui.Length + 1).Replace('$','$$') + '"'
    }
)
Set-Content -LiteralPath $removal -Value $commands -Encoding utf8BOM

$makensis = Join-Path ${env:ProgramFiles(x86)} "NSIS\makensis.exe"
if (-not (Test-Path $makensis)) { $makensis = (Get-Command makensis.exe).Source }
New-Item -ItemType Directory -Force -Path $out | Out-Null
& $makensis /V2 /INPUTCHARSET UTF8 "/DGUI_DIR=$gui" "/DAPP_OUT=$installer" "/DAPP_VERSION=$version" "/DREMOVE_LIST=$removal" "$PSScriptRoot\installer.nsi"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $installer)) { throw "NSIS compilation failed" }
Write-Output "Created $installer"
