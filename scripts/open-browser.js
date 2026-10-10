'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

// 这里只等待托盘启动的服务，不创建第二个 Node 服务进程。
async function waitForService(port, timeoutMs = 30000) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('服务端口无效，请检查 data/config.json。');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const remaining = Math.max(1, deadline - Date.now());
      const response = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(Math.min(1000, remaining)), cache: 'no-store' });
      if (response.ok && (await response.json()).name === '方寸') return `http://localhost:${port}/`;
    } catch { /* 服务可能仍在启动，继续等待。 */ }
    const remaining = deadline - Date.now();
    if (remaining > 0) await delay(Math.min(400, remaining));
  }
  throw new Error('等待服务启动超时，请检查托盘状态和 data/tray.log，再手动打开网盘。');
}

async function main() {
  const root = path.resolve(__dirname, '..');
  let port = 6100;
  try { port = Number(JSON.parse(fs.readFileSync(path.join(root, 'data', 'config.json'), 'utf8')).port); }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('无法读取服务配置，请检查 data/config.json。'); }
  const url = await waitForService(port);
  console.log('服务已就绪，正在打开网盘…');
  await new Promise((resolve, reject) => {
    const browser = spawn('cmd.exe', ['/d', '/c', 'start', '', url], { windowsHide: true, stdio: 'ignore' });
    browser.once('error', reject);
    browser.once('exit', code => code === 0 ? resolve() : reject(new Error(`浏览器未能打开，请手动访问 ${url}`)));
  });
}

module.exports = { waitForService };
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
