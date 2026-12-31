'use strict';
const { createApp } = require('./app');
const path = require('node:path');
const { acquireLock } = require('./lock');

async function main() {
  // The desktop launcher owns the stdin pipe. An app crash closes it too.
  let desktopClosed = false;
  let stopDesktop;
  if (process.env.LANDISK_DESKTOP === '1') {
    process.stdin.once('end', () => { desktopClosed = true; stopDesktop?.(); });
    process.stdin.resume();
  }
  const unlock = await acquireLock(path.resolve(process.env.LANDISK_DATA || path.join(__dirname, '..', 'data')));
  let server, timer;
  try {
    const app = await createApp();
    const port = Number(process.env.LANDISK_PORT || app.locals.state.config.port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('端口必须在 1024 至 65535 之间。');
    await app.locals.state.cleanup();
    await new Promise((resolve, reject) => { server = app.listen(port, '0.0.0.0', resolve); server.once('error', reject); });
    app.locals.state.boundPort = port; server.requestTimeout = 0;
    console.log(`方寸已启动：http://localhost:${port}`); console.log(`工作区：${app.locals.state.config.workspace}`); console.log('仅供可信局域网使用，请勿设置公网端口转发。');
    timer = setInterval(() => app.locals.state.cleanup().catch(error => console.error('[cleanup]', error.message)), 60000); timer.unref();
    let stopping = false;
    const stop = () => {
      if (stopping) return; stopping = true; clearInterval(timer);
      server.close(async () => { await unlock(); process.exit(0); });
      setTimeout(async () => { await unlock(); process.exit(0); }, 5000).unref();
    };
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);
    if (process.env.LANDISK_DESKTOP === '1') {
      stopDesktop = stop;
      if (desktopClosed) stop();
      else console.log(`FANGCUN_READY:${port}`);
    }
  } catch (error) { clearInterval(timer); process.stdin.pause(); if (server) server.close(); await unlock(); throw error; }
}
main().catch(error => { process.stdin.pause(); console.error('启动失败：', error.message); process.exitCode = 1; });
