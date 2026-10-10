'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { acquireLock } = require('../server/lock');
test('同一数据目录只允许一个实例，释放后可重新取得锁', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'landisk-lock-'));
  try {
    const unlock = await acquireLock(directory);
    await assert.rejects(acquireLock(directory), { code: 'SERVER_BUSY' });
    assert.equal(JSON.parse(await fs.readFile(path.join(directory, 'server.lock'), 'utf8')).pid, process.pid);
    await unlock(); const release = await acquireLock(directory); await release();
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
test('崩溃遗留的无效锁可恢复，正在写入的新锁不能被抢占', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'landisk-lock-'));
  try {
    const file = path.join(directory, 'server.lock'); await fs.writeFile(file, '');
    await assert.rejects(acquireLock(directory), { code: 'SERVER_BUSY' });
    const old = new Date(Date.now() - 60000); await fs.utimes(file, old, old);
    const release = await acquireLock(directory); await release();
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
test('并发恢复旧锁时，只有一个能成为持有者', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'landisk-lock-'));
  try {
    const file = path.join(directory, 'server.lock'); await fs.writeFile(file, '');
    const old = new Date(Date.now() - 60000); await fs.utimes(file, old, old);
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => acquireLock(directory)));
    const successful = results.filter(result => result.status === 'fulfilled'); assert.equal(successful.length, 1);
    await successful[0].value();
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
test('独立进程竞争同一数据目录，成功实例保持锁直到退出', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'landisk-process-lock-')), children = [];
  const code = `const {acquireLock}=require(process.argv[2]);acquireLock(process.argv[1]).then(release=>{console.log('acquired');process.stdin.once('data',async()=>{await release();process.exit(0)});}).catch(()=>{console.log('busy');process.exit(0)});`;
  try {
    const results = await Promise.all(Array.from({ length: 4 }, () => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['-e', code, directory, path.resolve(__dirname, '../server/lock.js')], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); children.push(child);
      let buffer = ''; child.stdout.on('data', chunk => { buffer += chunk; if (buffer.includes('\n')) resolve({ child, status: buffer.trim() }); }); child.on('error', reject);
    })));
    const owners = results.filter(result => result.status === 'acquired'); assert.equal(owners.length, 1); await assert.rejects(acquireLock(directory), { code: 'SERVER_BUSY' });
    await new Promise(resolve => { owners[0].child.once('exit', resolve); owners[0].child.stdin.write('release\n'); });
    const release = await acquireLock(directory); await release();
  } finally { for (const child of children) if (child.exitCode === null) child.kill(); await fs.rm(directory, { recursive: true, force: true }); }
});
