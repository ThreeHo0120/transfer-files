'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { AppError } = require('./errors');

const reserved = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
const forbidden = /[<>:"|?*\x00-\x1f]/;
function segments(input = '', allowRecycle = false) {
  if (typeof input !== 'string' || input.length > 2048 || /^[\\/]/.test(input)) throw new AppError('路径无效。');
  const parts = input.replace(/\\/g, '/').split('/').filter(Boolean);
  for (const item of parts) {
    if (item === '.' || item === '..' || forbidden.test(item) || /[ .]$/.test(item) || reserved.test(item) ||
        item.startsWith('.upload-') || (!allowRecycle && ['_recycle', '.recycle'].includes(item.toLowerCase()))) {
      throw new AppError('禁止访问此路径。', 403, 'PATH_FORBIDDEN');
    }
  }
  return parts;
}
function sanitizeName(input) {
  let name = String(input || '').split(/[\\/]/).pop().replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/[ .]+$/g, '').slice(0, 180);
  if (!name || name === '.' || name === '..' || reserved.test(name) || ['_recycle', '.recycle'].includes(name.toLowerCase()) || name.startsWith('.upload-')) name = '文件_' + randomUUID().slice(0, 8);
  return name;
}
function inside(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}
async function safePath(root, input = '', allowRecycle = false) {
  const parts = segments(input, allowRecycle);
  const base = path.resolve(root);
  const baseStat = await fs.lstat(base);
  if (!baseStat.isDirectory() || baseStat.isSymbolicLink()) throw new AppError('工作区必须是普通目录，不能是符号链接。');
  let result = base;
  for (const part of parts) {
    result = path.join(result, part);
    try {
      const stat = await fs.lstat(result);
      if (stat.isSymbolicLink()) throw new AppError('不支持访问符号链接或目录联接。', 403, 'PATH_FORBIDDEN');
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  if (!inside(base, result)) throw new AppError('路径超出工作区。', 403, 'PATH_FORBIDDEN');
  return result;
}
async function jsonRead(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw new AppError('运行数据读取失败，请保留数据并检查日志。', 500, 'DATA_CORRUPTED'); }
}
async function jsonWrite(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = file + '.' + randomUUID() + '.tmp';
  try { await fs.writeFile(temporary, JSON.stringify(value, null, 2), 'utf8'); await fs.rename(temporary, file); }
  finally { await fs.rm(temporary, { force: true }).catch(() => {}); }
}
function serial() {
  let tail = Promise.resolve();
  return operation => { const next = tail.then(operation, operation); tail = next.catch(() => {}); return next; };
}
async function uniquePath(directory, name, reserve = false) {
  const clean = sanitizeName(name), ext = path.extname(clean), stem = clean.slice(0, clean.length - ext.length);
  for (let i = 0; i < 10000; i++) {
    const candidate = path.join(directory, i ? `${stem} (${i})${ext}` : clean);
    if (reserve) {
      try { const handle = await fs.open(candidate, 'wx'); await handle.close(); return candidate; }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
    } else {
      try { await fs.lstat(candidate); } catch (error) { if (error.code === 'ENOENT') return candidate; throw error; }
    }
  }
  throw new AppError('重名文件过多，请更换名称。');
}
async function walk(directory, base = directory) {
  const entries = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (['_recycle', '.recycle'].includes(entry.name.toLowerCase()) || entry.name.startsWith('.upload-') || entry.isSymbolicLink()) continue;
    const full = path.join(directory, entry.name), stat = await fs.lstat(full);
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) entries.push(...await walk(full, base));
    else if (stat.isFile()) entries.push({ full, relative: path.relative(base, full).replace(/\\/g, '/') });
  }
  return entries;
}
module.exports = { segments, sanitizeName, inside, safePath, jsonRead, jsonWrite, serial, uniquePath, walk };
