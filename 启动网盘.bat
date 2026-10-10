@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "node.exe" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo 未找到 Node.js。请使用便携版，或安装 Node.js 22 及以上版本。
    pause
    exit /b 1
  )
  set "LANDISK_NODE=node"
) else (
  set "LANDISK_NODE=%~dp0node.exe"
)
"%LANDISK_NODE%" scripts\launch.js
if errorlevel 1 pause
