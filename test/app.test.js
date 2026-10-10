'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const sharp = require('sharp');
const { createApp, privatePeer } = require('../server/app');
const { safePath, sanitizeName, inside } = require('../server/storage');
let root, app, server, base;
before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'landisk-test-'));
  app = await createApp({ data: path.join(root, 'data'), config: { workspace: path.join(root, 'workspace'), port: 6100 } });
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { await new Promise(resolve => server.close(resolve)); await fs.rm(root, { recursive: true, force: true }); });
async function request(url, method = 'GET', body, headers = {}) {
  const response = await fetch(base + url, { method, headers: { 'X-Landisk': '1', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, data: await response.json(), headers: response.headers };
}
async function upload(name, content, temporary = false, directory = '') {
  const body = new FormData(); body.append('file', new Blob([content]), name);
  const response = await fetch(base + (temporary ? '/api/upload/temp' : '/api/upload/permanent?path=' + encodeURIComponent(directory)), { method: 'POST', headers: { 'X-Landisk': '1' }, body });
  return { status: response.status, data: await response.json() };
}
test('路径穿越、Windows 特殊路径和回收站均被拒绝', async () => {
  for (const input of ['../secret', '/etc/passwd', 'C:\\Windows', 'a/../../secret', '_recycle/x', 'x/.recycle/x', 'NUL.txt', 'a:stream', 'a./b', '.upload-secret']) {
    assert.ok((await request('/api/list?path=' + encodeURIComponent(input))).status >= 400, input);
  }
  assert.equal(inside('C:\\base', 'C:\\base-other'), false);
  assert.equal(sanitizeName('../photo.jpg'), 'photo.jpg');
});
test('局域网地址识别、Host 和跨站请求校验', async () => {
  assert.equal(privatePeer('::ffff:192.168.1.2'), true); assert.equal(privatePeer('8.8.8.8'), false);
  const hostStatus = await new Promise((resolve, reject) => { const req = http.get(base + '/api/status', { headers: { Host: 'attacker.example' } }, response => { response.resume(); resolve(response.statusCode); }); req.on('error', reject); });
  assert.equal(hostStatus, 403);
  assert.equal((await request('/api/messages', 'POST', { text: 'blocked' }, { Origin: 'http://evil.example' })).status, 403);
  const response = await fetch(base + '/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'blocked' }) }); assert.equal(response.status, 403);
});
test('状态接口与静态客户端可访问', async () => {
  const result = await request('/api/status'); assert.equal(result.status, 200); assert.equal(result.data.workspaceReady, true);
  const page = await fetch(base + '/'); assert.equal(page.status, 200); assert.match(await page.text(), /方寸/); assert.match(page.headers.get('content-security-policy'), /object-src 'none'/);
  assert.equal((await fetch(base + '/admin')).status, 200);
});
test('并发同名上传保留所有文件，不覆盖旧文件', async () => {
  const results = await Promise.all([upload('同名.txt', 'first'), upload('同名.txt', 'second'), upload('同名.txt', 'third')]);
  assert.ok(results.every(result => result.status === 201));
  const names = results.map(result => result.data.items[0].name); assert.equal(new Set(names).size, 3);
  const contents = await Promise.all(names.map(name => fs.readFile(path.join(app.locals.state.config.workspace, name), 'utf8'))); assert.deepEqual(contents.sort(), ['first', 'second', 'third']);
});
test('永久区新建、重命名、复制、移动、软删与冲突恢复', async () => {
  assert.equal((await request('/api/admin/mkdir', 'POST', { path: '', name: '归档' })).status, 201);
  await upload('流程.txt', 'file-operation');
  assert.equal((await request('/api/admin/rename', 'POST', { path: '流程.txt', name: '新名称.txt' })).status, 200);
  assert.equal((await request('/api/admin/copy', 'POST', { path: '新名称.txt', destination: '归档' })).status, 200);
  assert.equal((await request('/api/admin/move', 'POST', { path: '新名称.txt', destination: '归档' })).status, 200);
  assert.equal((await request('/api/admin/copy', 'POST', { path: '归档', destination: '归档' })).status, 400);
  const deleted = await request('/api/admin/fs', 'DELETE', { path: '归档/新名称.txt' }); assert.equal(deleted.status, 200);
  const recycle = await request('/api/admin/recycle'); assert.ok(recycle.data.items.some(item => item.id === deleted.data.id));
  await upload('新名称.txt', 'conflict', false, '归档');
  const restored = await request('/api/admin/recycle/restore', 'POST', { id: deleted.data.id }); assert.equal(restored.status, 200); assert.match(restored.data.path, /\(2\)/);
  assert.equal(await fs.readFile(path.join(app.locals.state.config.workspace, restored.data.path), 'utf8'), 'file-operation');
  assert.ok((await request('/api/admin/fs', 'DELETE', { path: '' })).status >= 400);
});
test('重命名冲突不覆盖目标', async () => {
  await upload('冲突A.txt', 'A'); await upload('冲突B.txt', 'B');
  assert.equal((await request('/api/admin/rename', 'POST', { path: '冲突A.txt', name: '冲突B.txt' })).status, 409);
  assert.equal(await fs.readFile(path.join(app.locals.state.config.workspace, '冲突B.txt'), 'utf8'), 'B');
});
test('目录联接不可用于访问工作区外内容', async t => {
  const outside = path.join(root, 'outside'); await fs.mkdir(outside); await fs.writeFile(path.join(outside, 'secret.txt'), 'secret');
  try { await fs.symlink(outside, path.join(app.locals.state.config.workspace, 'junction'), 'junction'); }
  catch (error) { if (['EPERM', 'EACCES'].includes(error.code)) return t.skip('当前账户不能创建目录联接'); throw error; }
  assert.equal((await request('/api/list?path=junction')).status, 403);
  const list = await request('/api/list'); assert.equal(list.data.items.some(item => item.name === 'junction'), false);
  await assert.rejects(safePath(app.locals.state.config.workspace, 'junction/secret.txt'));
});
test('临时文件可下载，到期清理后不可访问，也不进入回收站', async () => {
  const result = await upload('临时.txt', 'temporary', true), item = result.data.items[0]; assert.equal(result.status, 201);
  const download = await fetch(base + '/api/temp/download/' + item.id); assert.equal(await download.text(), 'temporary');
  app.locals.state.temp.find(entry => entry.id === item.id).expiresAt = Date.now() - 1; await app.locals.state.cleanup();
  assert.equal((await request('/api/temp/download/' + item.id)).status, 404);
  await assert.rejects(fs.stat(path.join(app.locals.state.tempDir, item.id)), { code: 'ENOENT' });
  assert.equal((await request('/api/admin/recycle')).data.items.some(entry => entry.name === '临时.txt'), false);
});
test('清空临时区路由与单文件删除不冲突', async () => {
  await upload('clear.txt', 'temporary', true); assert.equal((await request('/api/temp/all', 'DELETE')).status, 200);
  assert.equal((await request('/api/temp/list')).data.items.length, 0);
});
test('不支持的临时预览不留下下载锁', async () => {
  const result = await upload('preview.txt', 'text', true), id = result.data.items[0].id;
  assert.equal((await request('/api/temp/preview/' + id)).status, 400);
  assert.equal((await request('/api/temp/' + id, 'DELETE')).status, 200);
});
test('中文、空格、表情和符号在上传与下载响应中保持一致', async () => {
  for (const name of ['会议纪要（最终版）.txt', '中文 空格 & # % +.txt', '照片📷-你好.txt']) {
    const result = await upload(name, 'unicode-roundtrip'); assert.equal(result.status, 201); assert.equal(result.data.items[0].name, name);
    const response = await fetch(base + '/api/download?path=' + encodeURIComponent(name));
    const encoded = response.headers.get('content-disposition').split("filename*=UTF-8''")[1]; assert.equal(decodeURIComponent(encoded), name); assert.equal(await response.text(), 'unicode-roundtrip');
  }
});
test('文本消息保存、删除与一小时到期', async () => {
  const result = await request('/api/messages', 'POST', { text: '<script>alert(1)</script>\nhttps://example.com' }); assert.equal(result.status, 201);
  assert.equal(result.data.expiresAt - result.data.createdAt, 3600000);
  assert.equal((await request('/api/messages')).data.items.at(-1).text, result.data.text);
  const reloaded = await createApp({ data: app.locals.state.data }); assert.ok(reloaded.locals.state.messages.some(item => item.id === result.data.id));
  assert.equal((await request('/api/messages/' + result.data.id, 'DELETE')).status, 200);
  assert.equal((await request('/api/messages', 'POST', { text: ' ' })).status, 400);
});
test('缩略图生成、外部文件修改后缓存键变化', async () => {
  const image = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#667766' } }).png().toBuffer();
  const uploaded = await upload('thumbnail.png', image), item = uploaded.data.items[0];
  const first = await fetch(base + '/api/thumb?path=' + encodeURIComponent(item.path)); assert.equal(first.status, 200);
  const firstBuffer = Buffer.from(await first.arrayBuffer()), metadata = await sharp(firstBuffer).metadata(); assert.equal(metadata.width, 400); assert.equal(metadata.height, 267);
  await fs.writeFile(path.join(app.locals.state.config.workspace, item.path), await sharp({ create: { width: 500, height: 500, channels: 3, background: '#cc8866' } }).png().toBuffer());
  const second = Buffer.from(await (await fetch(base + '/api/thumb?path=' + encodeURIComponent(item.path))).arrayBuffer()); assert.notDeepEqual(second, firstBuffer);
});
test('媒体预览支持 Range，任意 HTML 只能附件下载', async () => {
  await upload('unsafe.html', '<script>alert(1)</script>');
  const download = await fetch(base + '/api/download?path=unsafe.html'); assert.match(download.headers.get('content-disposition'), /attachment/); assert.match(download.headers.get('content-type'), /octet-stream/);
  assert.equal((await request('/api/preview?path=unsafe.html')).status, 400);
  const preview = await fetch(base + '/api/preview?path=thumbnail.png', { headers: { Range: 'bytes=0-9' } }); assert.equal(preview.status, 206); assert.equal((await preview.arrayBuffer()).byteLength, 10);
});
test('文件夹 ZIP、批量 ZIP 与保留目录屏蔽', async () => {
  const result = await fetch(base + '/api/download?path=' + encodeURIComponent('归档')); assert.equal(result.status, 200);
  const zip = Buffer.from(await result.arrayBuffer()); assert.equal(zip.subarray(0, 2).toString(), 'PK'); assert.match(result.headers.get('content-type'), /zip/);
  const batch = await fetch(base + '/api/download-batch?paths=' + encodeURIComponent(JSON.stringify(['同名.txt', '归档']))); assert.equal(batch.status, 200); assert.equal(Buffer.from(await batch.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  const list = await request('/api/list'); assert.equal(list.data.items.some(item => ['_recycle', '.recycle'].includes(item.name)), false);
});
test('上传大小超限会清理失败文件，零字节文件允许上传', async () => {
  app.locals.state.config.uploadLimitMB = 1;
  const tooLarge = await upload('oversize.bin', Buffer.alloc(1024 * 1024 + 1)); assert.equal(tooLarge.status, 413);
  await assert.rejects(fs.stat(path.join(app.locals.state.config.workspace, 'oversize.bin')), { code: 'ENOENT' });
  app.locals.state.config.uploadLimitMB = 0; const empty = await upload('empty.txt', ''); assert.equal(empty.status, 201); assert.equal(empty.data.items[0].size, 0);
});
test('设置校验与工作区切换不搬迁原文件', async () => {
  assert.equal((await request('/api/admin/config', 'PUT', { port: 1 })).status, 400);
  assert.equal((await request('/api/admin/config', 'PUT', { workspace: app.locals.state.applicationRoot })).status, 400);
  const previous = app.locals.state.config.workspace, next = path.join(root, 'new-workspace'); await fs.mkdir(next);
  const result = await request('/api/admin/config', 'PUT', { workspace: next, tempMinutes: 90 }); assert.equal(result.status, 200);
  assert.equal((await request('/api/list')).data.items.length, 0); assert.ok((await fs.readdir(previous)).includes('同名.txt'));
  await request('/api/admin/config', 'PUT', { workspace: previous });
});
test('回收站永久删除', async () => {
  await upload('purge.txt', 'purge'); const removed = await request('/api/admin/fs', 'DELETE', { path: 'purge.txt' });
  assert.equal((await request('/api/admin/recycle/purge', 'POST', { id: removed.data.id })).status, 200);
  assert.equal((await request('/api/admin/recycle')).data.items.some(item => item.id === removed.data.id), false);
});
