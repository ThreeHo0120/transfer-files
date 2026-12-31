'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { AppError } = require('./errors');
const { jsonRead, jsonWrite, serial, safePath, inside } = require('./storage');

async function createState(options = {}) {
  const applicationRoot = path.resolve(__dirname, '..');
  const data = path.resolve(options.data || process.env.LANDISK_DATA || path.join(applicationRoot, 'data'));
  await fs.mkdir(data, { recursive: true });
  const defaults = { workspace: process.env.LANDISK_WORKSPACE || path.join(applicationRoot, 'files'), port: 6100, tempMinutes: 60, uploadLimitMB: 2097152, recycleDays: 30 };
  const configFile = path.join(data, 'config.json');
  let config = { ...defaults, ...await jsonRead(configFile, {}), ...options.config };
  await fs.mkdir(config.workspace, { recursive: true });
  const state = {
    data, config, configFile, applicationRoot,
    tempDir: path.join(data, 'temp'), thumbDir: path.join(data, 'thumbs'),
    temp: await jsonRead(path.join(data, 'temp.json'), []), messages: await jsonRead(path.join(data, 'messages.json'), []),
    mutate: serial(), activeUploads: new Set(), activeTemp: new Map(),
    async saveTemp() { await jsonWrite(path.join(data, 'temp.json'), state.temp); },
    async saveMessages() { await jsonWrite(path.join(data, 'messages.json'), state.messages); },
    async validateWorkspace(workspace) {
      if (typeof workspace !== 'string' || !path.isAbsolute(workspace)) throw new AppError('请输入完整的本地路径或 UNC 路径。');
      const target = path.resolve(workspace);
      if (inside(target, applicationRoot) || inside(data, target) || inside(target, data)) throw new AppError('工作区不能包含程序目录或运行数据目录。');
      for (const protectedDir of ['public', 'server', 'scripts', 'node_modules', '.git', 'android', 'windows', 'daemon', 'dist', '.tools']) {
        if (inside(path.join(applicationRoot, protectedDir), target)) throw new AppError('工作区不能放在程序组件目录内。');
      }
      await safePath(target);
      await fs.access(target, require('node:fs').constants.R_OK | require('node:fs').constants.W_OK);
      return target;
    },
    async ensureRecycle() {
      const root = state.config.workspace;
      const destination = await safePath(root, '_recycle', true);
      await fs.mkdir(destination, { recursive: true });
      const old = await safePath(root, '.recycle', true);
      try {
        for (const entry of await fs.readdir(old)) {
          const oldPath = await safePath(root, '.recycle/' + entry, true);
          const newPath = await safePath(root, '_recycle/' + entry, true);
          try { await fs.lstat(newPath); } catch (error) { if (error.code === 'ENOENT') await fs.rename(oldPath, newPath); else throw error; }
        }
        await fs.rmdir(old).catch(error => { if (error.code !== 'ENOTEMPTY') throw error; });
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
      return destination;
    },
    async cleanup() {
      return state.mutate(async () => {
        const now = Date.now();
        for (const item of [...state.temp]) {
          if (item.expiresAt <= now && !state.activeTemp.has(item.id)) {
            await fs.rm(path.join(state.tempDir, item.id), { force: true });
            state.temp = state.temp.filter(value => value.id !== item.id);
          }
        }
        await state.saveTemp();
        state.messages = state.messages.filter(item => item.expiresAt > now);
        await state.saveMessages();
        if (state.config.recycleDays > 0) {
          const recycle = await state.ensureRecycle();
          for (const entry of await fs.readdir(recycle)) {
            if (!/^[0-9a-f-]{36}$/.test(entry)) continue;
            const directory = await safePath(state.config.workspace, '_recycle/' + entry, true);
            const meta = await jsonRead(path.join(directory, 'meta.json'), null);
            if (meta && meta.deletedAt + state.config.recycleDays * 86400000 <= now) await fs.rm(directory, { recursive: true, force: true });
          }
        }
      });
    }
  };
  await state.validateWorkspace(config.workspace);
  await fs.mkdir(state.tempDir, { recursive: true }); await fs.mkdir(state.thumbDir, { recursive: true });
  await state.ensureRecycle(); await jsonWrite(configFile, config);
  // 清理崩溃时留下的临时区未提交文件，不触碰工作区中的用户文件。
  for (const entry of await fs.readdir(state.tempDir)) if (!state.temp.some(item => item.id === entry)) await fs.rm(path.join(state.tempDir, entry), { force: true });
  return state;
}
module.exports = { createState };
