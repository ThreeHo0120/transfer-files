param(
    [Parameter(Mandatory)][string]$NodeX86,
    [Parameter(Mandatory)][string]$InnoCompiler
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$node32 = (Resolve-Path -LiteralPath $NodeX86).Path
$signature = Get-AuthenticodeSignature -LiteralPath $node32
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false) -notmatch '^OpenJS Foundation$') {
    throw 'Supply the signed Windows x86 node.exe from Node.js.'
}
if ((& $node32 -p 'process.arch') -ne 'ia32') { throw 'An x86 Node.js runtime is required.' }
$npm = Join-Path (Split-Path (Get-Command npm.cmd -CommandType Application).Source) 'node_modules\npm\bin\npm-cli.js'
$stage = Join-Path $projectRoot 'dist\fangcun-x86-stage'
if (Test-Path -LiteralPath $stage) {
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    if ($resolved -ne $stage -or ((Get-Item -LiteralPath $stage).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Unexpected x86 staging path.'
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
New-Item -ItemType Directory -Path (Join-Path $stage 'windows') -Force | Out-Null
foreach ($item in @('server', 'public', 'package.json', 'package-lock.json')) {
    Copy-Item -LiteralPath (Join-Path $projectRoot $item) -Destination $stage -Recurse
}
Copy-Item -LiteralPath $node32 -Destination (Join-Path $stage 'node.exe')
$icon = Join-Path $stage 'windows\landisk.ico'
Copy-Item -LiteralPath (Join-Path $projectRoot 'windows\landisk.ico') -Destination $icon
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
& $compiler /nologo /target:winexe /platform:x86 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll "/win32icon:$icon" ("/out:" + (Join-Path $stage 'FangcunBrowser.exe')) (Join-Path $projectRoot 'windows\Tray.cs')
if ($LASTEXITCODE -ne 0) { throw 'x86 tray compilation failed.' }

$previousPath = $env:Path
Push-Location $stage
try {
    $env:Path = "$stage;$previousPath"
    & .\node.exe $npm ci --omit=dev --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) { throw 'x86 dependency installation failed.' }
    & .\node.exe -e 'require("sharp"); const fs = require("node:fs"); fs.accessSync(require("ffmpeg-static")); fs.accessSync(require("ffprobe-static").path)'
    if ($LASTEXITCODE -ne 0) { throw 'x86 media dependencies are incomplete.' }
} finally {
    $env:Path = $previousPath
    Pop-Location
}
foreach ($packagePath in @('ffprobe-static\bin\darwin', 'ffprobe-static\bin\linux', 'ffprobe-static\bin\win32\x64')) {
    $unused = Join-Path $stage "node_modules\$packagePath"
    if (Test-Path -LiteralPath $unused) {
        $resolved = (Resolve-Path -LiteralPath $unused).Path
        if ($resolved -ne $unused -or ((Get-Item -LiteralPath $unused).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Unexpected media dependency path.'
        }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
& $InnoCompiler /Qp (Join-Path $projectRoot 'desktop\installer-x86.iss')
if ($LASTEXITCODE -ne 0) { throw 'x86 installer compilation failed.' }
