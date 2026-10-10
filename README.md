# 方寸 · 局域网网盘

一台 Windows 电脑运行服务，同一局域网的手机和电脑通过浏览器或 Android App 互传文件、复制文本。

## 启动

便携版解压到普通本地目录，双击 **启动网盘.bat**。启动后浏览器自动打开 `http://localhost:6100`。服务运行期间请保留启动窗口，也可以使用 **启动托盘.bat** 在托盘运行。

源码运行需要 Node.js 22 或以上：

```powershell
npm ci
npm start
```

客户端：`http://localhost:6100/`；管理端：`http://localhost:6100/admin`。

电脑与手机应处于同一局域网。电脑侧栏下方显示可复制的局域网地址，例如 `http://192.168.1.6:6100`。若手机无法连接，在专用网络中以管理员身份运行 **放行局域网防火墙.bat**；脚本仅对当前网段、当前端口、指定 Node 程序放行。网络为“公用”时，请先自行确认并更改 Windows 网络类型。

## 功能

- 临时中转：默认 60 分钟，任意格式上传、图片与视频预览、单文件下载与删除、多选 ZIP、清空确认。
- 文件空间：浏览目录、日期分组、卡片或列表、搜索与类型筛选、媒体预览、文件夹与多选 ZIP。
- 文本便签：全员可见，1 小时过期；复制、复制并删除、删除。
- 管理端：新建目录、重命名、移动、复制、软删除、恢复与永久删除、修改存储设置。
- 外观：默认暗色，可切换浅色；手机底部导航、平板与桌面侧栏；支持减少动态效果的系统设置。
- 上传队列：逐文件进度、成功或失败原因、完成后刷新当前列表。

永久区普通客户端只浏览、上传和下载。文件整理与删除在管理端操作。

## 文件与数据

默认用户文件目录为 `files/`，运行数据在 `data/`，两者均不入 Git，也不打入便携包。

```text
data/config.json       设置
data/messages.json     文本消息
data/temp.json         临时文件元数据
data/temp/             临时文件
data/thumbs/           图片与视频封面缓存
files/                 默认永久区
files/_recycle/        回收站：文件内容、原路径、删除时间
```

工作区可改为已存在、可读写的本地目录或 UNC 路径，例如 `\\NAS\共享文件`。更换工作区只切换访问目录，不搬迁文件或原目录的回收站。缩略图仍放本地盘。

临时文件 TTL 从上传完成起算，设置改变只影响新上传的文件。文本消息始终保留 1 小时。清理任务每分钟执行；到期文件立即从 API 隐藏，正在下载的临时文件等待下载结束再物理删除。回收站默认保留 30 天，设为 0 则不自动清理。

永久区上传先写隐藏的 `.upload-*.part` 暂存文件，完成后发布为正常名称。进程意外退出可能留下隐藏暂存文件；确认没有上传进行后可人工清理这些暂存文件。

## 中文文件名

上传参数明确采用 UTF-8；请求路径使用 URL 编码；下载响应使用 RFC 5987 `filename*`；ZIP 名称采用 UTF-8。Windows PowerShell 脚本采用 UTF-8 BOM，Java 编译指定 UTF-8。兼容中文、空格、括号和常见特殊字符。

Windows 不支持的字符会净化为下划线，保留名称会替换。并发重名上传自动使用 `(1)` 等后缀。外部软件同时修改目录时，应避免同时进行覆盖、移动或删除操作。

## Android

交付 APK 位于 `android/build/方寸-Android-v1.12.apk`，并会放进便携包。Android 8.0 及以上，首次启动填局域网 IPv4 与端口。

App 用原生文件选择器、原生 multipart 上传、前台上传服务和原生进度面板，网页仅用于浏览。打开选择器前会保存上传任务目标；返回结果使用保存的目标，不因页面回到首页而投到错误目录。任务目标按每次选择实时读取，失败重试后回退临时区并提示。

选择器期间系统重建 Activity 时保留 pending 任务。已开始上传的进程被终止时，任务明确标记中断；应先检查服务器文件再重新选择上传，避免不确定结果下自动生成重复文件。当前协议是整文件上传，不含分片断点续传。

文件读取权限由系统选择器授予。文件移动、删除或提供方撤销权限后，任务会显示失败。首次启动可允许通知，以便后台上传时查看状态。国产 ROM 的省电限制仍需实机验证。

手工构建：

```powershell
.\scripts\build-android.ps1 -SdkRoot '你的 SDK 路径' -JavaHome '你的 JDK 17 路径'
```

SDK 目录需含 `platforms/**/android.jar`、`build-tools/**/aapt2.exe` 与 build-tools 35 的 d8/apksigner。Windows aapt2 的编译输入暂存在 ASCII 系统临时目录，以支持项目路径包含中文。APK 使用本地测试签名，正式分发前应改用自己的签名证书并保管私钥。签名目录不会进入便携包或 Git。

## Windows 托盘与服务

托盘程序可打开页面、复制地址、重启自己启动的服务和设置当前用户登录启动。退出时只终止托盘自己启动的 Node 进程及其受管子进程；对已有的独立服务只连接，不接管。

```powershell
.\scripts\build-tray.ps1
```

便携包提供官方 WinSW 包装器，也可以运行 `scripts/download-winsw.ps1` 获取。管理员 PowerShell：

```powershell
.\scripts\install-service.ps1
.\scripts\manage-service.ps1 -Action status
.\scripts\manage-service.ps1 -Action restart
.\scripts\manage-service.ps1 -Action uninstall
```

安装通过 `Get-Credential` 输入 Windows 运行账户。可选 `-UseEnvironmentCredential` 从 `LANDISK_SERVICE_USER` / `LANDISK_SERVICE_PASSWORD` 读取。密码不写入配置、脚本或日志；账户凭据交给 Windows 服务管理器保管。账户需要“作为服务登录”和工作区/NAS 读写权限。

不要同时启动托盘、BAT 和 Windows 服务的多个独立实例。端口修改需要重启；变更端口后需重新运行防火墙脚本。

## 局域网与浏览器边界

此服务无账号与权限体系，同一可信网络中可访问它的设备都可以使用管理接口。监听 `0.0.0.0`，应用拒绝公网来源地址、不受支持的 Host 和跨站写请求；禁止通过端口转发、隧道或反向代理暴露公网。

浏览器对局域网 HTTP 的 PWA 能力支持有限。manifest 可以提供桌面入口，但 Service Worker 只在安全上下文下注册；不要把普通桌面快捷方式当作完整离线 PWA。本服务不缓存文件与消息。非安全上下文复制使用浏览器兼容方式，受浏览器权限限制时应手动复制。

视频封面与时长由 ffmpeg/ffprobe 提供，工具缺失或文件编码不支持时使用占位；原始文件仍可下载。能否播放某种视频/图片格式取决于浏览器和设备支持，本项目不做转码。

## 验证与打包

```powershell
npm run check
npm test
npm run package
```

API 写请求需携带 `X-Landisk: 1`，浏览器与 App 已处理。批量下载 `paths` / `ids` 为 URL 编码后的 JSON 字符串数组。永久区 multipart 上传目录优先放 query `path`，兼容先于文件发送的 multipart `path` 字段。

测试使用独立的系统临时工作区，不改用户文件。便携包会重新安装锁定版本的运行依赖，包含 Node 与可选视频工具，剔除 ffprobe 的非 Windows 平台文件。

本地开发验证不代替真实 NAS、Android 厂商后台策略或实际 Windows 服务账户验证。请参阅交付时的验证记录了解已通过的范围。
