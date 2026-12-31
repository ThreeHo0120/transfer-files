param(
    [Parameter(Mandatory)][string]$Flutter,
    [Parameter(Mandatory)][string]$InnoCompiler,
    [Parameter(Mandatory)][string]$CrtDirectory,
    [switch]$IncludeOfflineInstaller
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$desktop = Join-Path $projectRoot 'desktop'
$webViewFiles = @('WebView2Bootstrapper.exe')
if ($IncludeOfflineInstaller) { $webViewFiles += 'WebView2Setup-x64.exe' }
foreach ($name in $webViewFiles) {
    $webview = Join-Path $projectRoot ".tools\$name"
    $signature = Get-AuthenticodeSignature -LiteralPath $webview
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false) -ne 'Microsoft Corporation') {
        throw "A Microsoft-signed WebView2 installer is required at $webview."
    }
}
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
if ((& $node -p 'process.arch') -ne 'x64') { throw 'An x64 Node.js runtime is required.' }
$buildRoot = Join-Path ([IO.Path]::GetTempPath()) ("fangcun-build-" + [guid]::NewGuid().ToString('N'))
if ($buildRoot -match '[^\x00-\x7f]') { throw 'Set TEMP to an ASCII-only path for the Flutter Windows build.' }
New-Item -ItemType Directory -Path $buildRoot | Out-Null
Push-Location $buildRoot
try {
    foreach ($item in @('lib', 'windows', 'pubspec.yaml', 'pubspec.lock', 'analysis_options.yaml', '.metadata')) {
        if ($item -eq 'windows') {
            New-Item -ItemType Directory -Path windows | Out-Null
            foreach ($component in @('runner', 'CMakeLists.txt', 'flutter')) {
                if ($component -eq 'flutter') {
                    New-Item -ItemType Directory -Path windows\flutter | Out-Null
                    Copy-Item -LiteralPath (Join-Path $desktop 'windows\flutter\CMakeLists.txt') -Destination windows\flutter
                } else {
                    Copy-Item -LiteralPath (Join-Path $desktop "windows\$component") -Destination windows -Recurse
                }
            }
        } else {
            Copy-Item -LiteralPath (Join-Path $desktop $item) -Destination $buildRoot -Recurse
        }
    }
    & $Flutter build windows --release
    if ($LASTEXITCODE -ne 0) { throw 'Flutter build failed.' }
} finally { Pop-Location }

$stage = Join-Path $projectRoot 'dist\fangcun-desktop-stage'
if (Test-Path -LiteralPath $stage) {
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    if ($resolved -ne $stage) { throw 'Unexpected installer staging path.' }
    if ((Get-Item -LiteralPath $stage).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Installer staging directory must not be a reparse point.'
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item -Path (Join-Path $buildRoot 'build\windows\x64\runner\Release\*') -Destination $stage -Recurse
foreach ($dll in @('msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll')) {
    Copy-Item -LiteralPath (Join-Path $CrtDirectory $dll) -Destination $stage
}
$backend = Join-Path $stage 'backend'
New-Item -ItemType Directory -Path $backend | Out-Null
foreach ($item in @('server', 'public', 'package.json', 'package-lock.json')) {
    Copy-Item -LiteralPath (Join-Path $projectRoot $item) -Destination $backend -Recurse
}
Copy-Item -LiteralPath $node -Destination (Join-Path $backend 'node.exe')
Push-Location $backend
try {
    npm ci --omit=dev --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) { throw 'Backend dependency installation failed.' }
} finally { Pop-Location }
foreach ($packagePath in @('ffprobe-static\bin\darwin', 'ffprobe-static\bin\linux', 'ffprobe-static\bin\win32\ia32')) {
    $unused = Join-Path $backend "node_modules\$packagePath"
    if (Test-Path -LiteralPath $unused) {
        $resolved = (Resolve-Path -LiteralPath $unused).Path
        if ($resolved -ne $unused) { throw 'Unexpected media dependency path.' }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
& $InnoCompiler /Qp (Join-Path $desktop 'installer.iss')
if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed.' }
if ($IncludeOfflineInstaller) {
    & $InnoCompiler /Qp /DOffline (Join-Path $desktop 'installer.iss')
    if ($LASTEXITCODE -ne 0) { throw 'Offline installer compilation failed.' }
}
