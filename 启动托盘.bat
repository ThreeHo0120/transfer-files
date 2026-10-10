@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "node.exe" (
  set "LANDISK_NODE=%~dp0node.exe"
) else (
  where node >nul 2>nul
  if errorlevel 1 (
    echo 未找到 Node.js，请使用便携版或安装 Node.js 22 及以上版本。
    pause
    exit /b 1
  )
  set "LANDISK_NODE=node"
)
if not exist "windows\LandiskTray.exe" (
  echo 未找到托盘程序，请先执行 scripts\build-tray.ps1。
  pause
  exit /b 1
)
if exist "windows\LandiskTray-next.exe" (
  start "" "windows\LandiskTray-next.exe"
) else (
  start "" "windows\LandiskTray.exe"
)
"%LANDISK_NODE%" scripts\open-browser.js
if errorlevel 1 pause
