'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const sharp = require('sharp');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
function gif(frames) {
  const parts = [Buffer.from('GIF89a', 'ascii'), Buffer.from([32, 0, 45, 0, 0x80, 0, 0]), Buffer.from([0, 0, 0, 255, 255, 255])];
  for (let i = 0; i < frames; i++) parts.push(Buffer.from([0x21,0xf9,4,0,10,0,0,0,0x2c,0,0,0,0,1,0,1,0,0,2,2,0x44,1,0]));
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}
test('QR sessions, password changes and dimension-free admin uploads', { timeout: 40000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farzin-account-'));
  const root = path.resolve(__dirname, '..');
  for (const name of ['server.js', 'accountSql.js', 'sqlAutoMerge.js', 'schema.sql', 'gifUtils.js', 'avatarStorage.js', 'gameAnalysis.js', 'mongoAnalysis.js', 'chatStore.js', 'checkersService.js', 'checkersRules.cjs', 'arenaEngine.js']) fs.copyFileSync(path.join(root, name), path.join(dir, name));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(dir, 'server.js')], { env: { ...process.env, NODE_ENV: 'development', DATABASE_URL: '', REDIS_URL: '', IMGBB_API_KEY: '', PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  const base = `http://127.0.0.1:${port}`;
  const post = async (url, body, token) => {
    const res = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server startup timed out')), 15000);
      child.stdout.on('data', (chunk) => { if (String(chunk).includes('Listening on')) { clearTimeout(timer); resolve(); } });
      child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Server exited: ${code}`)); });
    });
    const login = await post('/api/auth/login', { identifier: 'admin_farzin', password: 'AdminChess2026!' });
    assert.equal(login.status, 200);
    const token = login.body.accessToken;
    const qr = (await post('/api/auth/qr/start', {})).body;
    assert.equal((await post('/api/auth/qr/poll', { id: qr.id, poll: qr.poll })).body.status, 'pending');
    assert.equal((await post('/api/auth/qr/approve', { id: qr.id, approval: qr.approval })).status, 401);
    assert.equal((await post('/api/auth/qr/approve', { id: qr.id, approval: 'wrong' }, token)).status, 400);
    assert.equal((await post('/api/auth/qr/approve', { id: qr.id, approval: qr.approval }, token)).status, 200);
    assert.equal((await post('/api/auth/qr/poll', { id: qr.id, poll: 'wrong' })).status, 400);
    const polls = await Promise.all([post('/api/auth/qr/poll', { id: qr.id, poll: qr.poll }), post('/api/auth/qr/poll', { id: qr.id, poll: qr.poll })]);
    assert.deepEqual(polls.map((p) => p.status).sort(), [200, 400]);
    assert.equal(polls.find((p) => p.status === 200).body.user.username, 'admin_farzin');
    const frame = await sharp({ create: { width: 27, height: 36, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const upload = async (url, field, bytes, type) => {
      const form = new FormData(); form.append(field, new Blob([bytes], { type }), 'test');
      return fetch(base + url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
    };
    assert.equal((await upload('/api/admin/shop/upload', 'frame', frame, 'image/png')).status, 201);
    assert.equal((await upload('/api/admin/shop/upload-avatar', 'avatar', gif(2), 'image/gif')).status, 201);
    assert.equal((await upload('/api/admin/shop/upload-avatar', 'avatar', gif(1), 'image/gif')).status, 400);
    assert.equal((await post('/api/auth/change-password', { currentPassword: 'wrong', newPassword: 'newPassword123!' }, token)).status, 400);
    const staleQr = (await post('/api/auth/qr/start', {})).body;
    assert.equal((await post('/api/auth/qr/approve', { id: staleQr.id, approval: staleQr.approval }, token)).status, 200);
    const changed = await post('/api/auth/change-password', { currentPassword: 'AdminChess2026!', newPassword: 'newPassword123!' }, token);
    assert.equal(changed.status, 200);
    assert.equal((await post('/api/auth/qr/poll', { id: staleQr.id, poll: staleQr.poll })).status, 403);
    assert.equal((await post('/api/auth/refresh', { refreshToken: login.body.refreshToken })).status, 401);
    assert.equal((await post('/api/auth/login', { identifier: 'admin_farzin', password: 'AdminChess2026!' })).status, 401);
    assert.equal((await post('/api/auth/login', { identifier: 'admin_farzin', password: 'newPassword123!' })).status, 200);
    assert.equal((await post('/api/auth/refresh', { refreshToken: changed.body.refreshToken })).status, 200);
  } finally {
    child.kill('SIGTERM');
    if (child.exitCode === null) await new Promise((resolve) => child.once('exit', resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
