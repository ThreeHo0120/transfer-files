$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$nodePath = Join-Path $projectRoot 'node.exe'
if (-not (Test-Path -LiteralPath $nodePath)) { $nodePath = (Get-Command node).Source }
$ruleName = 'Landisk-' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($projectRoot)).Replace('=', '')
$configPath = Join-Path $projectRoot 'data\config.json'
$port = 6100
if (Test-Path -LiteralPath $configPath) { $port = (Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json).port }
Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -Name $ruleName -DisplayName '方寸局域网网盘' -Direction Inbound -Action Allow -Program $nodePath -Protocol TCP -LocalPort $port -Profile Private -RemoteAddress LocalSubnet | Out-Null
Write-Output "已仅为专用网络、当前网段放行端口 $port。请勿配置公网端口转发。"
