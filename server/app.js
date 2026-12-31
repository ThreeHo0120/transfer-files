'use strict';
const express = require('express');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { randomUUID } = require('node:crypto');
const archiver = require('archiver');
const mime = require('mime-types');
const { createState } = require('./state');
const { createMedia, mediaType } = require('./media');
const { upload } = require('./upload');
const { AppError, friendly } = require('./errors');
const { safePath, sanitizeName, uniquePath, inside, jsonRead, jsonWrite, walk } = require('./storage');

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter(item => item && item.family === 'IPv4' && !item.internal).map(item => item.address);
}
function privatePeer(raw) {
  const ip = (raw || '').replace(/^::ffff:/, '');
  return ip === '::1' || /^127\./.test(ip) || /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || /^169\.254\./.test(ip) || /^(fc|fd|fe80:)/i.test(ip);
}
async function createApp(options = {}) {
  const state = await createState(options), media = createMedia(state);
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff'); res.set('Referrer-Policy', 'same-origin');
    res.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    if (!privatePeer(req.socket.remoteAddress)) return res.status(403).json({ error: '此服务仅允许局域网访问。', code: 'LAN_ONLY' });
    let host;
    try { host = new URL('http://' + req.headers.host).hostname.replace(/^\[|\]$/g, '').toLowerCase(); }
    catch { return res.status(400).json({ error: '访问地址无效。' }); }
    const allowed = ['localhost', '127.0.0.1', '::1', os.hostname().toLowerCase(), ...lanAddresses()];
    if (!allowed.includes(host)) return res.status(403).json({ error: '请通过本机 IP 或主机名访问。', code: 'HOST_FORBIDDEN' });
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return res.status(403).json({ error: '不允许跨站访问。', code: 'ORIGIN_FORBIDDEN' });
    if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-landisk'] !== '1') return res.status(403).json({ error: '请求缺少操作标识。', code: 'REQUEST_FORBIDDEN' });
    next();
  });
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '64kb' }));
  const wrap = operation => async (req, res, next) => { try { await operation(req, res); } catch (error) { next(error); } };
  const idCheck = id => { if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new AppError('文件标识无效。'); return id; };
  async function permanent(input, allowRoot = true) {
    const file = await safePath(state.config.workspace, input || '');
    if (!allowRoot && file === path.resolve(state.config.workspace)) throw new AppError('不能操作工作区根目录。');
    if ([...state.activeUploads].some(active => inside(file, active))) throw new AppError('目录或文件正在上传，请完成后再操作。', 409, 'FILE_BUSY');
    return file;
  }
  function tempItem(id) {
    idCheck(id);
    const item = state.temp.find(item => item.id === id && item.expiresAt > Date.now());
    if (!item) throw new AppError('临时文件已过期或被删除。', 404, 'TEMP_EXPIRED');
    return item;
  }
  function retainTemp(id) { state.activeTemp.set(id, (state.activeTemp.get(id) || 0) + 1); }
  function releaseTemp(id) { const count = state.activeTemp.get(id) || 0; if (count <= 1) state.activeTemp.delete(id); else state.activeTemp.set(id, count - 1); }
  async function list(input) {
    const directory = await safePath(state.config.workspace, input || '');
    const entries = await fs.readdir(directory, { withFileTypes: true }), output = [];
    for (const entry of entries) {
      if (['_recycle', '.recycle'].includes(entry.name.toLowerCase()) || entry.name.startsWith('.upload-') || entry.isSymbolicLink()) continue;
      const file = path.join(directory, entry.name);
      if (state.activeUploads.has(file)) continue;
      try {
        const stat = await fs.lstat(file);
        if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile())) continue;
        const relative = path.relative(state.config.workspace, file).replace(/\\/g, '/');
        output.push({ id: relative, path: relative, name: entry.name, directory: stat.isDirectory(), size: stat.size, modifiedAt: stat.mtimeMs,
          media: stat.isDirectory() ? 'folder' : mediaType(entry.name), duration: null });
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    output.sort((a, b) => Number(b.directory) - Number(a.directory) || b.modifiedAt - a.modifiedAt || a.name.localeCompare(b.name, 'zh-CN'));
    return { path: path.relative(state.config.workspace, directory).replace(/\\/g, '/'), items: output };
  }
  function sendFile(res, file, name, preview = false, onFinish) {
    const type = mime.lookup(name) || 'application/octet-stream';
    if (preview && !['image', 'video'].includes(mediaType(name))) throw new AppError('此文件不支持预览。');
    res.set('Content-Type', preview ? type : 'application/octet-stream');
    res.set('Content-Disposition', `${preview ? 'inline' : 'attachment'}; filename="download"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.sendFile(file, { dotfiles: 'allow', cacheControl: false }, error => { if (onFinish) onFinish(); if (error && !res.headersSent && !res.destroyed) res.status(error.status || 500).json({ error: friendly(error) }); });
  }
  async function zip(res, selections) {
    const entries = [], used = new Set();
    for (const selection of selections) {
      const stat = await fs.lstat(selection.file);
      if (stat.isSymbolicLink()) throw new AppError('不能打包符号链接。', 403);
      const base = selection.name;
      if (stat.isDirectory()) {
        for (const entry of await walk(selection.file)) {
          if (state.activeUploads.has(entry.full)) throw new AppError('选中的目录有文件正在上传。', 409);
          if (!used.has(entry.full)) { used.add(entry.full); entries.push({ file: entry.full, name: base + '/' + entry.relative }); }
        }
        if (!entries.some(entry => entry.name.startsWith(base + '/'))) entries.push({ empty: true, name: base + '/' });
      } else if (!used.has(selection.file)) { used.add(selection.file); entries.push({ file: selection.file, name: base }); }
      if (entries.length > 50000) throw new AppError('打包文件过多，请分批下载。');
    }
    res.attachment('方寸-文件.zip');
    const archive = archiver('zip', { zlib: { level: 1 } });
    archive.on('error', error => { console.error('[zip]', error.code); res.destroy(error); });
    archive.on('warning', error => { console.error('[zip]', error.code); res.destroy(error); archive.abort(); });
    res.on('close', () => archive.abort()); archive.pipe(res);
    for (const entry of entries) entry.empty ? archive.append('', { name: entry.name }) : archive.file(entry.file, { name: entry.name });
    await archive.finalize();
  }
  function arrayQuery(value) {
    let array;
    try { array = JSON.parse(value); } catch { throw new AppError('批量参数格式无效。'); }
    if (!Array.isArray(array) || !array.length || array.length > 100 || array.some(item => typeof item !== 'string')) throw new AppError('每次请选择 1 至 100 个文件。');
    return [...new Set(array)];
  }
  app.get('/api/status', wrap(async (req, res) => {
    let workspaceReady = true; try { await fs.access(state.config.workspace); } catch { workspaceReady = false; }
    const actualPort = options.port || state.boundPort || state.config.port;
    res.json({ name: '方寸', version: '1.12.0', workspaceReady, port: actualPort, tempMinutes: state.config.tempMinutes,
      uploadLimitMB: state.config.uploadLimitMB, videoAvailable: media.videoAvailable,
      addresses: lanAddresses().map(ip => `http://${ip}:${actualPort}`), serverTime: Date.now() });
  }));
  app.get(['/api/list', '/api/admin/browse'], wrap(async (req, res) => res.json(await list(req.query.path))));
  app.get('/api/thumb', wrap(async (req, res) => {
    const file = await permanent(req.query.path), thumbnail = await media.thumbnail(file, path.basename(file));
    if (!thumbnail) return res.status(404).end();
    res.set('Cache-Control', 'public, max-age=31536000, immutable'); res.type('jpg').sendFile(thumbnail);
  }));
  app.get('/api/media-info', wrap(async (req, res) => {
    const file = await permanent(req.query.path), stat = await fs.stat(file);
    res.json({ duration: mediaType(file) === 'video' ? await media.duration(file, stat) : null });
  }));
  app.get('/api/preview', wrap(async (req, res) => { const file = await permanent(req.query.path); sendFile(res, file, path.basename(file), true); }));
  app.get('/api/download', wrap(async (req, res) => {
    const file = await permanent(req.query.path), stat = await fs.stat(file);
    if (stat.isDirectory()) await zip(res, [{ file, name: path.basename(file) }]); else sendFile(res, file, path.basename(file));
  }));
  app.get('/api/download-batch', wrap(async (req, res) => {
    const paths = arrayQuery(req.query.paths), entries = [];
    for (const relative of paths) entries.push({ file: await permanent(relative, false), name: relative.replace(/\\/g, '/') });
    await zip(res, entries);
  }));
  app.post('/api/upload/temp', wrap(async (req, res) => res.status(201).json({ items: await upload(req, state, true) })));
  app.post('/api/upload/permanent', wrap(async (req, res) => res.status(201).json({ items: await upload(req, state, false) })));
  app.get('/api/temp/list', wrap(async (req, res) => res.json({ items: state.temp.filter(item => item.expiresAt > Date.now()).sort((a, b) => b.createdAt - a.createdAt), serverTime: Date.now() })));
  app.get('/api/temp/thumb/:id', wrap(async (req, res) => {
    const item = tempItem(req.params.id), thumbnail = await media.thumbnail(path.join(state.tempDir, item.id), item.name);
    if (!thumbnail) return res.status(404).end();
    res.set('Cache-Control', 'public, max-age=31536000, immutable'); res.type('jpg').sendFile(thumbnail);
  }));
  app.get('/api/temp/media-info/:id', wrap(async (req, res) => {
    const item = tempItem(req.params.id), file = path.join(state.tempDir, item.id);
    res.json({ duration: item.media === 'video' ? await media.duration(file, await fs.stat(file)) : null });
  }));
  app.get(['/api/temp/download/:id', '/api/temp/preview/:id'], wrap(async (req, res) => {
    const item = tempItem(req.params.id), preview = req.path.includes('/preview/');
    if (preview && !['image', 'video'].includes(item.media)) throw new AppError('此文件不支持预览。');
    retainTemp(item.id);
    sendFile(res, path.join(state.tempDir, item.id), item.name, preview, () => releaseTemp(item.id));
  }));
  app.get('/api/temp/download-batch', wrap(async (req, res) => {
    const items = arrayQuery(req.query.ids).map(tempItem);
    items.forEach(item => retainTemp(item.id));
    try { await zip(res, items.map(item => ({ file: path.join(state.tempDir, item.id), name: item.id.slice(0, 8) + '/' + item.name }))); }
    finally { items.forEach(item => releaseTemp(item.id)); }
  }));
  async function deleteTemp(ids) {
    return state.mutate(async () => {
      for (const id of ids) { idCheck(id); if (state.activeTemp.has(id)) throw new AppError('文件正在下载，请稍后删除。', 409); }
      for (const id of ids) {
        await fs.rm(path.join(state.tempDir, id), { force: true });
        state.temp = state.temp.filter(item => item.id !== id);
      }
      await state.saveTemp();
    });
  }
  app.delete('/api/temp/all', wrap(async (req, res) => { await deleteTemp(state.temp.map(item => item.id)); res.json({ ok: true }); }));
  app.delete('/api/temp/:id', wrap(async (req, res) => { await deleteTemp([req.params.id]); res.json({ ok: true }); }));
  app.get('/api/messages', (req, res) => res.json({ items: state.messages.filter(item => item.expiresAt > Date.now()), serverTime: Date.now() }));
  app.post('/api/messages', wrap(async (req, res) => {
    const text = req.body.text;
    if (typeof text !== 'string' || !text.trim() || text.length > 10000) throw new AppError('消息应为 1 至 10000 个字符。');
    const item = { id: randomUUID(), text: text.trim(), createdAt: Date.now(), expiresAt: Date.now() + 3600000 };
    await state.mutate(async () => {
      const previous = state.messages;
      if (previous.length >= 500) throw new AppError('消息过多，请删除部分消息后再发送。');
      state.messages = [...previous, item]; try { await state.saveMessages(); } catch (error) { state.messages = previous; throw error; }
    });
    res.status(201).json(item);
  }));
  app.delete('/api/messages/:id', wrap(async (req, res) => {
    idCheck(req.params.id); await state.mutate(async () => { const previous = state.messages; state.messages = previous.filter(item => item.id !== req.params.id); try { await state.saveMessages(); } catch (error) { state.messages = previous; throw error; } }); res.json({ ok: true });
  }));
  app.get('/api/admin/config', (req, res) => res.json(state.config));
  app.put('/api/admin/config', wrap(async (req, res) => {
    await state.mutate(async () => {
      const next = { ...state.config };
      for (const [name, minimum, maximum] of [['port', 1024, 65535], ['tempMinutes', 1, 525600], ['uploadLimitMB', 0, 2097152], ['recycleDays', 0, 36500]]) {
        if (req.body[name] !== undefined) { if (!Number.isInteger(req.body[name]) || req.body[name] < minimum || req.body[name] > maximum) throw new AppError(`${name} 设置超出允许范围。`); next[name] = req.body[name]; }
      }
      if (req.body.workspace !== undefined) {
        if (state.activeUploads.size) throw new AppError('有文件正在上传，请完成后再更换工作区。', 409);
        next.workspace = await state.validateWorkspace(req.body.workspace);
      }
      await jsonWrite(state.configFile, next); state.config = next; await state.ensureRecycle();
    });
    res.json({ ...state.config, restartRequired: state.config.port !== (options.port || state.boundPort || state.config.port) });
  }));
  app.post('/api/admin/mkdir', wrap(async (req, res) => {
    await state.mutate(async () => { const directory = await permanent(req.body.path); const name = sanitizeName(req.body.name); if (!req.body.name || name !== req.body.name) throw new AppError('文件夹名称包含不支持的字符。'); await fs.mkdir(path.join(directory, name)); }); res.status(201).json({ ok: true });
  }));
  app.post('/api/admin/rename', wrap(async (req, res) => {
    await state.mutate(async () => {
      const source = await permanent(req.body.path, false), name = sanitizeName(req.body.name);
      if (!req.body.name || name !== req.body.name) throw new AppError('名称包含不支持的字符。');
      const target = path.join(path.dirname(source), name); if (target === source) return;
      try { await fs.lstat(target); throw new AppError('同名文件已存在，请使用其他名称。', 409); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      await fs.rename(source, target);
    }); res.json({ ok: true });
  }));
  for (const mode of ['move', 'copy']) app.post('/api/admin/' + mode, wrap(async (req, res) => {
    await state.mutate(async () => {
      const source = await permanent(req.body.path, false), destination = await permanent(req.body.destination);
      if (!(await fs.stat(destination)).isDirectory()) throw new AppError('目标必须是目录。');
      if (inside(source, destination)) throw new AppError('不能将目录放进自身或子目录。');
      const target = await uniquePath(destination, path.basename(source));
      if (mode === 'move') await fs.rename(source, target);
      else {
        // 先检查整棵目录，拒绝把目录联接复制成工作区外的内容。
        async function checkLinks(file) { const stat = await fs.lstat(file); if (stat.isSymbolicLink()) throw new AppError('不能复制符号链接或目录联接。'); if (stat.isDirectory()) for (const entry of await fs.readdir(file)) { if (['_recycle', '.recycle'].includes(entry.toLowerCase())) throw new AppError('目录包含保留的回收站目录。'); await checkLinks(path.join(file, entry)); } }
        await checkLinks(source);
        try { await fs.cp(source, target, { recursive: true, errorOnExist: true, force: false }); }
        catch (error) { await fs.rm(target, { recursive: true, force: true }).catch(() => {}); throw error; }
      }
    }); res.json({ ok: true });
  }));
  app.delete('/api/admin/fs', wrap(async (req, res) => {
    let id;
    await state.mutate(async () => {
      const source = await permanent(req.body.path, false), recycle = await state.ensureRecycle();
      id = randomUUID(); const directory = path.join(recycle, id); await fs.mkdir(directory);
      await jsonWrite(path.join(directory, 'meta.json'), { id, name: path.basename(source), originalPath: path.relative(state.config.workspace, source).replace(/\\/g, '/'), deletedAt: Date.now() });
      try { await fs.rename(source, path.join(directory, 'content')); } catch (error) { await fs.rm(directory, { recursive: true, force: true }).catch(() => {}); throw error; }
    }); res.json({ ok: true, id });
  }));
  async function recycleItems() {
    const root = await state.ensureRecycle(), items = [];
    for (const id of await fs.readdir(root)) {
      if (!/^[0-9a-f-]{36}$/.test(id)) continue;
      const directory = await safePath(state.config.workspace, '_recycle/' + id, true);
      const item = await jsonRead(path.join(directory, 'meta.json'), null);
      if (item) { try { await fs.lstat(path.join(directory, 'content')); items.push(item); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
    }
    return items.sort((a, b) => b.deletedAt - a.deletedAt);
  }
  app.get('/api/admin/recycle', wrap(async (req, res) => res.json({ items: await recycleItems() })));
  app.post('/api/admin/recycle/restore', wrap(async (req, res) => {
    let restoredPath;
    await state.mutate(async () => {
      const id = idCheck(req.body.id), directory = await safePath(state.config.workspace, '_recycle/' + id, true);
      const meta = await jsonRead(path.join(directory, 'meta.json'), null); if (!meta) throw new AppError('回收站项目不存在。', 404);
      const original = await safePath(state.config.workspace, meta.originalPath);
      await fs.mkdir(path.dirname(original), { recursive: true });
      const target = await uniquePath(path.dirname(original), meta.name);
      await fs.rename(await safePath(state.config.workspace, '_recycle/' + id + '/content', true), target);
      await fs.rm(directory, { recursive: true, force: true }); restoredPath = path.relative(state.config.workspace, target).replace(/\\/g, '/');
    }); res.json({ ok: true, path: restoredPath });
  }));
  app.post('/api/admin/recycle/purge', wrap(async (req, res) => {
    await state.mutate(async () => {
      const ids = req.body.all === true ? (await recycleItems()).map(item => item.id) : [idCheck(req.body.id)];
      for (const id of ids) { const directory = await safePath(state.config.workspace, '_recycle/' + idCheck(id), true); await fs.rm(directory, { recursive: true, force: true }); }
    }); res.json({ ok: true });
  }));
  app.get('/admin', (req, res) => res.sendFile(path.join(state.applicationRoot, 'public', 'index.html')));
  app.use(express.static(path.join(state.applicationRoot, 'public'), { etag: true, maxAge: 0, setHeaders: res => res.set('Cache-Control', 'no-cache') }));
  app.use('/api', (req, res) => res.status(404).json({ error: '接口不存在。', code: 'NOT_FOUND' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.path}`, error.code || error.name, error.message);
    const status = error instanceof AppError ? error.status : error.code === 'ENOENT' ? 404 : error.type === 'entity.parse.failed' ? 400 : 500;
    res.status(status).json({ error: error.type === 'entity.parse.failed' ? '请求内容格式无效。' : friendly(error), code: error.code || 'SERVER_ERROR' });
  });
  app.locals.state = state;
  return app;
}
module.exports = { createApp, privatePeer, lanAddresses };
