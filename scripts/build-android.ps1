param(
    [string]$SdkRoot = (Join-Path $PSScriptRoot '..\.tools\sdk'),
    [string]$JavaHome = 'D:\jdk\jdk17'
)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$outputRoot = Join-Path $projectRoot 'android\build'
New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null
# aapt2 在 Windows 上不可靠地支持中文参数路径，编译输入统一暂存在 ASCII 路径。
$buildRoot = Join-Path $env:TEMP ('landisk-android-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $buildRoot -Force | Out-Null
$platform = Get-ChildItem -LiteralPath (Join-Path $SdkRoot 'platforms') -Filter android.jar -Recurse | Select-Object -First 1
$aapt = Get-ChildItem -LiteralPath (Join-Path $SdkRoot 'build-tools') -Filter aapt2.exe -Recurse | Select-Object -First 1
if (-not $platform -or -not $aapt) { throw '未找到 Android SDK platform 与 build-tools 35，请传入 -SdkRoot。' }
$toolRoot = $aapt.Directory.FullName
$androidRoot = Join-Path $buildRoot 'source'
Copy-Item -LiteralPath (Join-Path $projectRoot 'android\res') -Destination (Join-Path $androidRoot 'res') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'android\src') -Destination (Join-Path $androidRoot 'src') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'android\AndroidManifest.xml') -Destination (Join-Path $buildRoot 'AndroidManifest.xml') -Force
Copy-Item -LiteralPath $platform.FullName -Destination (Join-Path $buildRoot 'android.jar') -Force
$androidJar = Join-Path $buildRoot 'android.jar'
$javac = Join-Path $JavaHome 'bin\javac.exe'
$java = Join-Path $JavaHome 'bin\java.exe'
$jar = Join-Path $JavaHome 'bin\jar.exe'
$keytool = Join-Path $JavaHome 'bin\keytool.exe'
function Invoke-Checked([string]$Exe, [string[]]$Arguments) { & $Exe @Arguments; if ($LASTEXITCODE -ne 0) { throw "构建失败：$Exe" } }
$compiled = Join-Path $buildRoot 'resources.zip'
Invoke-Checked $aapt.FullName @('compile', '--dir', (Join-Path $androidRoot 'res'), '-o', $compiled)
Invoke-Checked $aapt.FullName @('link', '-o', (Join-Path $buildRoot 'unsigned.apk'), '-I', $androidJar, '--manifest', (Join-Path $buildRoot 'AndroidManifest.xml'), '--java', (Join-Path $buildRoot 'generated'), '--auto-add-overlay', $compiled)
$classRoot = Join-Path $buildRoot 'classes'
New-Item -ItemType Directory -Path $classRoot -Force | Out-Null
$sources = @(Get-ChildItem -LiteralPath (Join-Path $androidRoot 'src') -Filter '*.java' -Recurse | ForEach-Object FullName) + @(Get-ChildItem -LiteralPath (Join-Path $buildRoot 'generated') -Filter '*.java' -Recurse | ForEach-Object FullName)
Invoke-Checked $javac (@('-encoding', 'UTF-8', '-source', '8', '-target', '8', '-bootclasspath', $androidJar, '-d', $classRoot) + $sources)
Invoke-Checked $jar @('cf', (Join-Path $buildRoot 'classes.jar'), '-C', $classRoot, '.')
Invoke-Checked $java @('-cp', (Join-Path $toolRoot 'lib\d8.jar'), 'com.android.tools.r8.D8', '--lib', $androidJar, '--min-api', '26', '--output', $buildRoot, (Join-Path $buildRoot 'classes.jar'))
Push-Location $buildRoot
try { Invoke-Checked $jar @('uf', 'unsigned.apk', 'classes.dex') } finally { Pop-Location }
Invoke-Checked (Join-Path $toolRoot 'zipalign.exe') @('-f', '-p', '4', (Join-Path $buildRoot 'unsigned.apk'), (Join-Path $buildRoot 'aligned.apk'))
# 本地测试签名仅用于交付 APK；正式发布请自行替换为自己的签名证书。
$signingRoot = Join-Path $projectRoot 'android\signing'
New-Item -ItemType Directory -Path $signingRoot -Force | Out-Null
$keystore = Join-Path $signingRoot 'local-test.keystore'
if (-not (Test-Path -LiteralPath $keystore)) {
    Invoke-Checked $keytool @('-genkeypair', '-keystore', $keystore, '-storepass', 'android', '-keypass', 'android', '-alias', 'landisk-local', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '3650', '-dname', 'CN=Landisk Local Test')
}
$apk = Join-Path $buildRoot '方寸-Android-v1.12.apk'
Invoke-Checked $java @('-jar', (Join-Path $toolRoot 'lib\apksigner.jar'), 'sign', '--ks', $keystore, '--ks-key-alias', 'landisk-local', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', $apk, (Join-Path $buildRoot 'aligned.apk'))
Invoke-Checked $java @('-jar', (Join-Path $toolRoot 'lib\apksigner.jar'), 'verify', '--verbose', $apk)
Copy-Item -LiteralPath $apk -Destination $outputRoot -Force
Write-Output "APK 已生成：$(Join-Path $outputRoot '方寸-Android-v1.12.apk')"
