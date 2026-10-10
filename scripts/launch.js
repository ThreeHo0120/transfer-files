'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
let port = 6100;
try { port = JSON.parse(fs.readFileSync(path.join(root, 'data', 'config.json'), 'utf8')).port; } catch { /* 首次启动使用默认端口。 */ }
async function ready() { try { const response = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(1000) }); const status = await response.json(); return response.ok && status.name === '方寸'; } catch { return false; } }
function open() { spawn('cmd.exe', ['/d', '/c', 'start', '', `http://localhost:${port}`], { windowsHide: true, stdio: 'ignore' }); }
async function launch() {
  if (await ready()) { console.log('服务已在运行。'); open(); return; }
  const child = spawn(process.execPath, [path.join(root, 'server', 'index.js')], { cwd: root, stdio: 'inherit', windowsHide: true });
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code || 0; });
  const timer = setInterval(async () => { if (await ready()) { clearInterval(timer); open(); } }, 600);
  child.once('exit', () => clearInterval(timer)); setTimeout(() => clearInterval(timer), 15000).unref();
}
launch();
