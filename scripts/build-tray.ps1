$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) { throw '未找到 .NET Framework C# 编译器。' }
$nextExecutable = Join-Path $projectRoot 'windows\LandiskTray-next.exe'
& $compiler '/nologo' '/target:winexe' '/platform:x64' '/reference:System.Windows.Forms.dll' '/reference:System.Drawing.dll' '/reference:System.Web.Extensions.dll' ("/win32icon:" + (Join-Path $projectRoot 'windows\landisk.ico')) ("/out:" + $nextExecutable) (Join-Path $projectRoot 'windows\Tray.cs')
if ($LASTEXITCODE -ne 0) { throw '托盘程序编译失败。' }
try { Copy-Item -LiteralPath $nextExecutable -Destination (Join-Path $projectRoot 'windows\LandiskTray.exe') -Force; Write-Output '托盘程序已更新：windows\LandiskTray.exe' }
catch { Write-Output '旧程序正在运行，新版已生成：windows\LandiskTray-next.exe。退出旧托盘后重新运行“启动托盘.bat”。' }
