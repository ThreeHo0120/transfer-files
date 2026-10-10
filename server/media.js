'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const sharp = require('sharp');
let ffmpeg, ffprobe;
try { ffmpeg = require('ffmpeg-static'); ffprobe = require('ffprobe-static').path; } catch { /* 可选组件缺失时使用占位图。 */ }
const images = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.heic', '.heif', '.tif', '.tiff', '.bmp']);
const videos = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.3gp']);
function mediaType(name) { const ext = path.extname(name).toLowerCase(); return images.has(ext) ? 'image' : videos.has(ext) ? 'video' : 'file'; }
function execute(file, args) {
  return new Promise((resolve, reject) => execFile(file, args, { timeout: 25000, maxBuffer: 1024 * 1024, windowsHide: true }, (error, stdout) => error ? reject(error) : resolve(stdout)));
}
function createMedia(state) {
  const pending = new Map(), durations = new Map();
  let workers = 0;
  const waiting = [];
  async function limited(operation) {
    if (workers >= 2) await new Promise(resolve => waiting.push(resolve));
    else workers++;
    try { return await operation(); }
    finally { const next = waiting.shift(); if (next) next(); else workers--; }
  }
  async function duration(file, stat) {
    if (!ffprobe) return null;
    const key = file + stat.mtimeMs + stat.size;
    if (durations.has(key)) return durations.get(key);
    const result = limited(async () => {
      try { const value = JSON.parse(await execute(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', file])); return Number(value.format.duration) || null; }
      catch { return null; }
    });
    durations.set(key, result);
    if (durations.size > 1000) durations.delete(durations.keys().next().value);
    return result;
  }
  async function thumbnail(file, name) {
    const stat = await fs.stat(file);
    const key = createHash('sha256').update(file + ':' + stat.mtimeMs + ':' + stat.size).digest('hex');
    const target = path.join(state.thumbDir, key + '.jpg');
    try { await fs.access(target); return target; } catch { /* 缓存未生成。 */ }
    if (!pending.has(key)) pending.set(key, limited(async () => {
      const temporary = target + '.tmp';
      try {
        if (mediaType(name) === 'image') {
          await sharp(file, { limitInputPixels: 50000000, animated: false }).rotate().resize(400, 400, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 78, mozjpeg: true }).toFile(temporary);
        } else if (mediaType(name) === 'video' && ffmpeg) {
          await execute(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=400:400:force_original_aspect_ratio=decrease', '-f', 'image2', '-vcodec', 'mjpeg', '-y', temporary]);
        } else return null;
        await fs.rename(temporary, target); return target;
      } catch { return null; }
      finally { await fs.rm(temporary, { force: true }).catch(() => {}); }
    }).finally(() => pending.delete(key)));
    return pending.get(key);
  }
  return { thumbnail, duration, videoAvailable: Boolean(ffmpeg && ffprobe) };
}
module.exports = { mediaType, createMedia };
