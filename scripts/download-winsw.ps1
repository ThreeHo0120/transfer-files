$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$destination = Join-Path $projectRoot 'daemon\LandiskService.exe'
# 固定官方版本；脚本只下载包装器，不安装服务。
Invoke-WebRequest -Uri 'https://github.com/winsw/winsw/releases/download/v2.12.0/WinSW-x64.exe' -OutFile $destination
Write-Output "WinSW 已下载：$destination"
