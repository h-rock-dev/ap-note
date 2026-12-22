$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$stage = Join-Path $root "release\stage"
$out = Join-Path $root "release\out"
$installer = Join-Path $out "AP-Note-Windows-x64.exe"
$version = (Get-Content -Raw -LiteralPath "$stage\package.json" | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Invalid release version" }
foreach ($name in @("node.exe","scripts\desktop.mjs","public\index.html","LICENSE","NOTICE")) {
    if (-not (Test-Path -LiteralPath "$stage\$name" -PathType Leaf)) { throw "Missing $name" }
}

$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$icon = Join-Path $root "scripts\icons\ap-note.ico"
$launcher = Join-Path $stage ".launcher\APNoteLauncher.exe"
New-Item -ItemType Directory -Force -Path "$stage\.launcher", $out | Out-Null
& $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /main:LauncherForm "/win32icon:$icon" "/out:$launcher" "$root\scripts\launcher-windows.cs"
if ($LASTEXITCODE -ne 0) { throw "Windows launcher compilation failed" }

# Only delete packaged files on uninstall. RMDir leaves non-empty folders alone.
$removal = Join-Path $root "release\uninstall-files.nsh"
$files = Get-ChildItem -LiteralPath $stage -Force -Recurse
$commands = @(
    foreach ($file in $files | Where-Object { -not $_.PSIsContainer }) {
        'Delete "$INSTDIR\' + $file.FullName.Substring($stage.Length + 1).Replace('$','$$') + '"'
    }
    foreach ($dir in $files | Where-Object PSIsContainer | Sort-Object FullName -Descending) {
        'RMDir "$INSTDIR\' + $dir.FullName.Substring($stage.Length + 1).Replace('$','$$') + '"'
    }
)
Set-Content -LiteralPath $removal -Value $commands -Encoding utf8BOM

$makensis = Join-Path ${env:ProgramFiles(x86)} "NSIS\makensis.exe"
if (-not (Test-Path $makensis)) { $makensis = (Get-Command makensis.exe).Source }
& $makensis /V2 /INPUTCHARSET UTF8 "/DSTAGE_DIR=$stage" "/DAPP_OUT=$installer" "/DAPP_VERSION=$version" "/DREMOVE_LIST=$removal" "$PSScriptRoot\installer.nsi"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $installer)) { throw "NSIS compilation failed" }
Write-Output "Created $installer"
