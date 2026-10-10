'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
async function main() {
  const root = path.resolve(__dirname, '..'), source = await fs.readFile(path.join(root, 'public', 'icon.svg'));
  for (const size of [192, 512]) await sharp(source).resize(size, size).png().toFile(path.join(root, 'public', `app-icon-${size}.png`));
  // ICO 内置多尺寸 PNG，避免 Windows 将一个大图标直接缩放成模糊的托盘图标。
  const sizes = [16, 20, 24, 32, 48, 64, 128, 256], frames = [];
  for (const size of sizes) frames.push(await sharp(source).resize(size, size).png().toBuffer());
  const header = Buffer.alloc(6 + sizes.length * 16); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  frames.forEach((frame, index) => {
    const entry = 6 + index * 16, size = sizes[index]; header[entry] = size === 256 ? 0 : size; header[entry + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, entry + 4); header.writeUInt16LE(32, entry + 6); header.writeUInt32LE(frame.length, entry + 8); header.writeUInt32LE(offset, entry + 12); offset += frame.length;
  });
  await fs.writeFile(path.join(root, 'windows', 'landisk.ico'), Buffer.concat([header, ...frames]));
  console.log('图标已生成：浏览器 PNG / SVG，Windows ICO（16–256 像素）');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
