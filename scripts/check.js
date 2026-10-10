'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
let failed = false;
for (const directory of ['server', 'public', 'scripts', 'test']) {
  for (const file of fs.readdirSync(path.join(root, directory)).filter(file => file.endsWith('.js'))) {
    const result = spawnSync(process.execPath, ['--check', path.join(root, directory, file)], { encoding: 'utf8', windowsHide: true });
    if (result.status !== 0) { failed = true; console.error(result.stderr); }
  }
}
for (const file of ['package.json', 'public/manifest.webmanifest']) JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
console.log(failed ? '语法检查失败' : 'JavaScript 与 JSON 语法检查通过');
process.exitCode = failed ? 1 : 0;
