# 方寸 Windows 桌面版

`Fangcun-Setup-x64.exe` 是英文安装向导。安装后从开始菜单打开 Fangcun。向导默认勾选登录 Windows 时启动，也可在应用右上方调整。

Flutter 窗口内显示网盘和管理页面。随安装包提供 Node.js、后端和 WebView2 离线安装程序。手机连接同一局域网后，用页面显示的局域网地址访问。桌面版默认端口为 6100，关闭桌面窗口会停止它启动的服务。若旧版已占用 6100，请先关闭旧版。

桌面版和浏览器使用同一服务，可在网页顶栏点击 EN 或中文切换。每个浏览器独立保存语言偏好，桌面工具栏跟随内嵌页面语言。若手机无法连接，检查 Windows 专用网络防火墙是否允许安装目录中的 `backend\node.exe` 接收入站连接。

桌面版将状态和文件放在 `%LOCALAPPDATA%\Fangcun`。可在管理页选择原来的永久文件目录，不会自动搬迁数据。卸载保留该数据目录。

构建需要 Flutter 3.50、Visual Studio C++ Windows 工具链、Node.js 22 x64 和 Inno Setup。请将 Flutter SDK 放在纯英文路径，构建脚本会在纯英文的临时目录编译项目。将微软签名的 WebView2 x64 离线安装程序保存为 `.tools/WebView2Setup-x64.exe`，在项目根目录执行：

```powershell
.\scripts\build-desktop-installer.ps1 -Flutter 'C:\SDK\flutter\bin\flutter.bat' -InnoCompiler 'C:\Tools\Inno Setup\ISCC.exe' -CrtDirectory 'C:\Path\to\x64\Microsoft.VC143.CRT'
```

输出为 `dist/Fangcun-Setup-x64.exe`。
