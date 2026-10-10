'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { AppError } = require('./errors');

// 先获得数据目录的进程锁，再读取或清理任何运行数据。
async function acquireLock(data) {
  await fs.mkdir(data, { recursive: true });
  const file = path.join(data, 'server.lock'), token = randomUUID();
  for (let attempt = 0; attempt < 3; attempt++) {
    let handle;
    try { handle = await fs.open(file, 'wx'); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      // 串行恢复旧锁，并在取得恢复权之后重新读取，避免两个恢复者删除新进程的锁。
      const recoveryFile = path.join(data, 'server.recovery');
      let recovery;
      try { recovery = await fs.open(recoveryFile, 'wx'); }
      catch (recoveryError) { if (recoveryError.code === 'EEXIST') throw new AppError('另一个进程正在恢复服务锁。若长时间无法启动，请确认服务已停止后清理 data/server.recovery。', 409, 'SERVER_BUSY'); throw recoveryError; }
      try {
        let previous, stat;
        try { stat = await fs.stat(file); previous = JSON.parse(await fs.readFile(file, 'utf8')); }
        catch (readError) {
          if (readError.code === 'ENOENT') continue;
          if (!stat || Date.now() - stat.mtimeMs < 30000) throw new AppError('服务正在启动，请稍后再试。', 409, 'SERVER_BUSY');
        }
        if (previous && Number.isInteger(previous.pid) && previous.pid > 0) {
          try { process.kill(previous.pid, 0); throw new AppError('同一数据目录的服务已经运行，请打开已有网盘。', 409, 'SERVER_BUSY'); }
          catch (probeError) { if (probeError.code !== 'ESRCH') throw probeError; }
        }
        await fs.rm(file, { force: true });
      } finally { await recovery.close(); await fs.rm(recoveryFile, { force: true }); }
      continue;
    }
    try { await handle.writeFile(JSON.stringify({ pid: process.pid, token, createdAt: Date.now() })); await handle.sync(); }
    catch (error) { await handle.close(); await fs.rm(file, { force: true }); throw error; }
    await handle.close();
    return async () => {
      try { const current = JSON.parse(await fs.readFile(file, 'utf8')); if (current.token === token) await fs.rm(file, { force: true }); }
      catch (error) { if (error.code !== 'ENOENT') console.error('[lock]', error.message); }
    };
  }
  throw new AppError('无法取得服务锁，请稍后重试。', 409, 'SERVER_BUSY');
}
module.exports = { acquireLock };
