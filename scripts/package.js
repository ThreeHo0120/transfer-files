'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createWriteStream } = require('node:fs');
const archiver = require('archiver');
const { spawnSync } = require('node:child_process');
async function main() {
  const root = path.resolve(__dirname, '..'), dist = path.join(root, 'dist'), destination = path.join(dist, '方寸-便携版');
  await fs.mkdir(dist, { recursive: true }); await fs.mkdir(destination, { recursive: true });
  // 只复制程序，不把当前工作区、运行数据、签名私钥或 SDK 放入便携包。
  for (const entry of ['server', 'public', 'scripts', 'test', 'daemon', 'windows', 'package.json', 'package-lock.json', 'README.md', '使用说明.txt', '启动网盘.bat', '启动托盘.bat', '放行局域网防火墙.bat']) {
    await fs.cp(path.join(root, entry), path.join(destination, entry), { recursive: true });
  }
  await fs.copyFile(process.execPath, path.join(destination, 'node.exe'));
  try {
    await fs.copyFile(path.join(root, 'windows', 'LandiskTray-next.exe'), path.join(destination, 'windows', 'LandiskTray.exe'));
    await fs.rm(path.join(destination, 'windows', 'LandiskTray-next.exe'), { force: true });
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const install = spawnSync('cmd.exe', ['/d', '/c', 'npm', 'ci', '--omit=dev', '--no-fund', '--no-audit'], { cwd: destination, encoding: 'utf8', windowsHide: true });
  if (install.status !== 0) throw new Error(install.stderr || '便携版依赖安装失败');
  // ffprobe-static 带多个平台二进制，Windows 分发只保留 win32。
  for (const platform of ['darwin', 'linux']) await fs.rm(path.join(destination, 'node_modules', 'ffprobe-static', 'bin', platform), { recursive: true, force: true });
  const android = path.join(root, 'android', 'build', '方寸-Android-v1.12.apk');
  try { await fs.copyFile(android, path.join(destination, '方寸-Android-v1.12.apk')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const archivePath = path.join(dist, '局域网网盘-便携版.zip');
  await new Promise((resolve, reject) => {
    const output = createWriteStream(archivePath), archive = archiver('zip', { zlib: { level: 6 } });
    output.on('close', resolve); output.on('error', reject); archive.on('error', reject); archive.on('warning', reject);
    archive.pipe(output); archive.directory(destination, '方寸-便携版'); archive.finalize().catch(reject);
  });
  console.log(`便携版已生成：${archivePath}`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
