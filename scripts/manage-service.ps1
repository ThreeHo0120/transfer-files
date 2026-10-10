param([ValidateSet('status','start','stop','restart','uninstall')][string]$Action = 'status')
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$wrapper = Join-Path $projectRoot 'daemon\LandiskService.exe'
if (-not (Test-Path -LiteralPath $wrapper)) { throw '未找到 WinSW 服务程序。' }
& $wrapper $Action
if ($LASTEXITCODE -ne 0) { throw "服务操作失败：$Action" }
