param([PSCredential]$Credential, [switch]$UseEnvironmentCredential)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$wrapper = Join-Path $projectRoot 'daemon\LandiskService.exe'
if (-not (Test-Path -LiteralPath $wrapper)) { throw '请先运行 scripts\download-winsw.ps1 下载官方 WinSW。' }
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'node.exe'))) { throw 'Windows 服务需使用便携版内的 node.exe。' }
if (-not $Credential) {
    if ($UseEnvironmentCredential) {
        if (-not $env:LANDISK_SERVICE_USER -or -not $env:LANDISK_SERVICE_PASSWORD) { throw '缺少 LANDISK_SERVICE_USER / LANDISK_SERVICE_PASSWORD。' }
        $Credential = [PSCredential]::new($env:LANDISK_SERVICE_USER, (ConvertTo-SecureString $env:LANDISK_SERVICE_PASSWORD -AsPlainText -Force))
    } else { $Credential = Get-Credential -Message '请输入运行方寸服务的 Windows 账户（应具有 NAS 访问权限）' }
}
& $wrapper install
if ($LASTEXITCODE -ne 0) { throw '服务安装失败，请使用管理员 PowerShell。' }
$networkCredential = $Credential.GetNetworkCredential()
try {
    $service = Get-CimInstance Win32_Service -Filter "Name='Landisk'"
    $result = Invoke-CimMethod -InputObject $service -MethodName Change -Arguments @{ StartName = $Credential.UserName; StartPassword = $networkCredential.Password }
    if ($result.ReturnValue -ne 0) { & $wrapper uninstall; throw "设置运行账户失败，返回值 $($result.ReturnValue)，服务已卸载。" }
    Start-Service -Name Landisk
    Write-Output '方寸服务已安装并启动。请确认该账户已授予“作为服务登录”权限。'
} finally { $networkCredential = $null; $env:LANDISK_SERVICE_PASSWORD = $null }
