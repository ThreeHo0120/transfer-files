'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const busboy = require('busboy');
const { AppError } = require('./errors');
const { safePath, uniquePath, sanitizeName } = require('./storage');
const { mediaType } = require('./media');

async function upload(req, state, temporary) {
  // 上传目录放在 query 中；兼容 multipart path 字段，但必须先于文件发送。
  let directoryInput = req.query.path || '', destination, fileCount = 0, failure;
  const workspace = state.config.workspace;
  const maximum = state.config.uploadLimitMB > 0 ? state.config.uploadLimitMB * 1024 * 1024 : Infinity;
  const parser = busboy({ headers: req.headers, defParamCharset: 'utf8', limits: { files: 100, fileSize: maximum, fields: 4, fieldSize: 2048, parts: 104 } });
  const jobs = [], outputs = [], created = [];
  parser.on('field', (name, value) => {
    if (name === 'path') { if (fileCount) failure = new AppError('上传目录必须在文件之前发送。'); else directoryInput = value; }
  });
  parser.on('filesLimit', () => { failure = new AppError('每次最多上传 100 个文件。'); });
  parser.on('partsLimit', () => { failure = new AppError('上传内容过多。'); });
  parser.on('fieldsLimit', () => { failure = new AppError('上传字段过多。'); });
  parser.on('file', (field, stream, info) => {
    fileCount++;
    const currentDirectory = directoryInput;
    const job = (async () => {
      const id = randomUUID(), name = sanitizeName(info.filename);
      let target, handle, limited = false;
      stream.once('limit', () => { limited = true; });
      try {
        if (temporary) target = path.join(state.tempDir, id);
        else await state.mutate(async () => {
          if (workspace !== state.config.workspace) throw new AppError('工作区已变更，请重新上传。', 409);
          destination = await safePath(workspace, currentDirectory);
          if (!(await fsp.stat(destination)).isDirectory()) throw new AppError('上传目标不是目录。');
          target = path.join(destination, '.upload-' + id + '.part');
          state.activeUploads.add(target);
        });
        created.push(target); state.activeUploads.add(target);
        // 先写同目录下的隐藏暂存文件，传输失败或进程退出时不留下可见的半成品。
        handle = await fsp.open(target, 'wx');
        await pipeline(stream, handle.createWriteStream());
        if (limited) throw new AppError(`文件超过 ${state.config.uploadLimitMB} MB 上传上限。`, 413, 'UPLOAD_TOO_LARGE');
        const stat = await fsp.stat(target);
        if (!temporary) await state.mutate(async () => {
          const published = await uniquePath(destination, name);
          await fsp.rename(target, published);
          target = published; created.push(published); state.activeUploads.add(published);
        });
        outputs.push(temporary ? { id, name, size: stat.size, createdAt: Date.now(), expiresAt: Date.now() + state.config.tempMinutes * 60000, media: mediaType(name) } :
          { name: path.basename(target), path: path.relative(workspace, target).replace(/\\/g, '/'), size: stat.size });
      } catch (error) { stream.resume(); failure = failure || error; }
    })();
    jobs.push(job);
  });
  const abort = () => { const error = new AppError('上传连接已中断。', 499, 'UPLOAD_ABORTED'); failure = error; parser.destroy(error); };
  req.once('aborted', abort);
  try {
    await new Promise((resolve, reject) => {
      parser.once('close', resolve); parser.once('error', reject); req.once('error', reject); req.pipe(parser);
    });
    await Promise.all(jobs);
    if (failure) throw failure;
    if (!fileCount) throw new AppError('请选择至少一个文件。');
    if (temporary) await state.mutate(async () => {
      const previous = state.temp; state.temp = [...state.temp, ...outputs];
      try { await state.saveTemp(); } catch (error) { state.temp = previous; throw error; }
    });
    return outputs;
  } catch (error) {
    parser.destroy();
    await Promise.all(jobs);
    await Promise.all(created.map(file => fsp.rm(file, { force: true }).catch(() => {})));
    throw error;
  } finally { req.off('aborted', abort); created.forEach(file => state.activeUploads.delete(file)); }
}
module.exports = { upload };
