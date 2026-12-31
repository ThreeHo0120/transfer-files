# 方寸 Fangcun · LAN Disk

在同一局域网内传文件、浏览图片视频和共享文本。一台 Windows 电脑运行服务，其他电脑和手机直接用浏览器访问。

Transfer files, preview photos and videos, and share text on your local network. Run the service on a Windows PC and access it from other computers and phones using a browser.

[中文](#中文) · [English](#english) · [下载 / Downloads](https://github.com/ThreeHo0120/transfer-files/releases/latest)

## 中文

### 下载与安装

在 [Releases](https://github.com/ThreeHo0120/transfer-files/releases/latest) 下载适合电脑的英文 EXE 安装包。

| 安装包 | 适用系统 | 说明 |
| --- | --- | --- |
| `Fangcun-Setup-x64.exe` | 64 位 Windows 10 1809 及以上 | Flutter 桌面窗口。缺少 WebView2 时需要联网安装运行库。 |
| `Fangcun-Setup-x86.exe` | 32 位 Windows 10 | 轻量托盘版，通过默认浏览器使用网盘。 |
| `Fangcun-Setup-x64-Offline.exe` | 64 位 Windows 10 1809 及以上 | 包含 WebView2 离线运行库，适合无法联网的电脑。 |

在 Windows 设置的“系统 → 关于 → 系统类型”查看系统位数。32 位版的托盘程序和服务已在 64 位 Windows 上以 x86 模式测试，真实 32 位 Windows 环境仍需验证。安装包未做代码签名，Windows 可能显示发布者提示，请确认下载来源后再运行。

1. 双击安装包，按英文向导完成安装。默认勾选登录 Windows 时启动，可在安装时取消。
2. 从开始菜单打开 **Fangcun** 或 **Fangcun Browser Edition**。64 位版打开桌面窗口，32 位版启动托盘并打开浏览器。
3. 手机连接同一 Wi-Fi 或局域网，在浏览器输入网盘页面显示的局域网地址，例如 `http://192.168.1.6:6100`。手机无需安装 App。
4. 点击网页顶栏的 **EN / 中文** 切换语言。管理员页面位于 `/admin`。

如果手机无法连接，请检查网络隔离和 Windows 防火墙，并在可信的专用网络中允许安装目录里的 `node.exe` 接收入站连接。关闭 64 位桌面窗口会停止它启动的服务；32 位版请在托盘菜单选择退出。两个版本共用数据目录，请勿同时启动。旧版占用端口 6100 时请先退出旧版。

### 功能与数据

- 临时中转默认保留 60 分钟，支持上传、下载、预览和多选 ZIP。
- 文件空间支持文件夹、搜索、类型筛选、卡片及列表视图。管理页可移动、复制、重命名、删除和恢复文件。
- 文本便签全员可见，保留 1 小时。上传队列显示进度和失败原因。
- 支持深浅色、中文和英文、手机及桌面响应式布局。语言偏好由各浏览器单独保存。
- 安装版数据默认存放于 `%LOCALAPPDATA%\Fangcun`。可在管理页切换永久文件目录，切换不会自动搬迁旧文件。卸载保留数据目录。

**网络安全** 网盘没有账号权限体系，同一可信网络内能访问服务的设备也能访问管理接口。请勿通过公网端口转发、隧道或反向代理暴露服务。

### 源码运行与构建

需要 Node.js 22 或以上。源码运行

```powershell
npm ci
npm run check
npm test
npm start
```

本机访问 `http://localhost:6100/`。便携模式可使用 `启动网盘.bat` 或 `启动托盘.bat`。便携版运行数据默认在 `data/` 和 `files/`，这些目录不会打入源码或便携包。Windows 文件名使用 UTF-8 传输，系统不支持的字符会被替换。

桌面构建需要 Flutter、Visual Studio C++ Windows 工具链、Node.js x64 和 Inno Setup。将微软签名的 WebView2 Bootstrapper 放到 `.tools/WebView2Bootstrapper.exe`，离线构建另需 `.tools/WebView2Setup-x64.exe`。具体命令、x86 构建依赖和参数见 [桌面构建说明](desktop/README.md)。

## English

### Download and install

Get the English EXE installer for your PC from [Releases](https://github.com/ThreeHo0120/transfer-files/releases/latest).

| Installer | Windows | Details |
| --- | --- | --- |
| `Fangcun-Setup-x64.exe` | 64-bit Windows 10 1809 or later | Flutter desktop window. Internet access is needed if WebView2 is missing. |
| `Fangcun-Setup-x86.exe` | 32-bit Windows 10 | Lightweight tray edition that opens the disk in your default browser. |
| `Fangcun-Setup-x64-Offline.exe` | 64-bit Windows 10 1809 or later | Includes the WebView2 offline runtime. |

Check **Settings → System → About → System type** to find your Windows architecture. The x86 tray and service were tested on 64-bit Windows using x86 execution. Testing on a native 32-bit Windows PC is still pending. The installers are not code-signed. Windows may show a publisher warning, so verify the download source before running one.

1. Run the installer and follow the English setup wizard. You can clear the option to start Fangcun when you sign in.
2. Open **Fangcun** or **Fangcun Browser Edition** from the Start menu. The x64 edition opens a desktop window. The x86 edition starts in the system tray and opens your browser.
3. Connect your phone to the same local network and enter the LAN address shown in Fangcun, such as `http://192.168.1.6:6100`. No phone app is required.
4. Use **EN / 中文** in the web page toolbar to switch languages. The administration page is at `/admin`.

If your phone cannot connect, check network isolation and Windows Firewall. On a trusted private network, allow inbound connections for the installed `node.exe`. Closing the x64 desktop window stops the service it started. For x86, choose Exit from the tray menu. Both editions share a data directory, so start only one at a time. Close older instances if port 6100 is in use.

### Features and data

- Temporary transfers are kept for 60 minutes by default, with uploads, downloads, previews and ZIP downloads.
- File storage supports folders, search, type filters, grid and list views. The administration page supports moving, copying, renaming, deleting and restoring files.
- Shared text notes expire after one hour. The upload queue shows progress and failure details.
- Responsive layouts support phones and desktops, with light and dark themes and Chinese and English. Each browser saves its own language preference.
- Installed data is stored under `%LOCALAPPDATA%\Fangcun` by default. You can change the permanent file directory in administration. Existing files are not moved automatically. Uninstalling preserves the data directory.

**Network safety** Fangcun has no account-based access control. Devices on the trusted network that can reach the service can also access administration APIs. Do not expose it to the public internet through port forwarding, tunnels or reverse proxies.

### Run from source

Node.js 22 or later is required. Run `npm ci`, `npm run check`, `npm test` and `npm start` from the repository root. Open `http://localhost:6100/`. The portable version also includes the Windows launch scripts `启动网盘.bat` and `启动托盘.bat`. Portable data lives in `data/` and `files/` and is excluded from Git and portable packages. Filenames are transferred as UTF-8, with unsupported Windows characters replaced.

For desktop builds, install Flutter, the Visual Studio C++ Windows toolchain, x64 Node.js and Inno Setup. Place the Microsoft-signed WebView2 Bootstrapper in `.tools/WebView2Bootstrapper.exe`. Offline builds also require `.tools/WebView2Setup-x64.exe`. See the [desktop build guide](desktop/README.md) for commands and x86 requirements.
