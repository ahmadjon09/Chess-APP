'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { io } = require('socket.io-client');
const Redis = require('ioredis');

const redisUrl = process.env.REDIS_TEST_URL;
const receive = (s, name) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Timeout: ${name}`)), 5000);
  s.once(name, (data) => { clearTimeout(timer); resolve(data); });
});
const ack = (s, name, data) => new Promise((resolve, reject) => s.timeout(5000).emit(name, data, (err, res) => err ? reject(err) : resolve(res)));
async function port() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }

test('Redis checkpoint restores an active game after a sequential server crash', { skip: !redisUrl, timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farzin-recovery-'));
  const root = path.resolve(__dirname, '..');
  for (const name of ['server.js', 'accountSql.js', 'sqlAutoMerge.js', 'schema.sql', 'gifUtils.js', 'avatarStorage.js', 'gameAnalysis.js', 'mongoAnalysis.js', 'chatStore.js', 'checkersService.js', 'checkersRules.cjs', 'arenaEngine.js']) fs.copyFileSync(path.join(root, name), path.join(dir, name));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  const p = await port();
  const redis = new Redis(redisUrl);
  let child, white, black, gameId;
  async function boot() {
    const proc = spawn(process.execPath, [path.join(dir, 'server.js')], { env: { ...process.env, NODE_ENV: 'development', DATABASE_URL: '', REDIS_URL: redisUrl, REDIS_RECOVERY: '1', PORT: String(p) }, stdio: ['ignore', 'pipe', 'pipe'] });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('server startup timeout')), 15000);
      proc.stdout.on('data', (data) => { if (String(data).includes('Listening on')) { clearTimeout(timer); resolve(); } });
      proc.once('exit', (code) => { clearTimeout(timer); reject(new Error(`server exited ${code}`)); });
    });
    return proc;
  }
  const connect = (id) => io(`http://127.0.0.1:${p}`, { transports: ['websocket'], auth: { guestId: id, guestName: id }, reconnection: false });
  try {
    child = await boot();
    white = connect('recovery-white'); black = connect('recovery-black');
    await Promise.all([receive(white, 'connect'), receive(black, 'connect')]);
    const creating = receive(white, 'challenge:created'); white.emit('challenge:create', { color: 'white' });
    const { code } = await creating;
    const matching = Promise.all([receive(white, 'match:found'), receive(black, 'match:found')]);
    black.emit('challenge:accept', { code });
    gameId = (await matching)[0].gameId;
    assert.equal((await ack(white, 'game:move', { gameId, from: 'e2', to: 'e4' })).ok, true);
    let saved;
    const until = Date.now() + 5000;
    while (Date.now() < until) {
      saved = JSON.parse(await redis.get(`game:recovery:${gameId}`) || 'null');
      if (saved?.moves.length === 1) break;
      await new Promise(r => setTimeout(r, 30));
    }
    assert.equal(saved?.moves[0].san, 'e4');
    white.disconnect(); black.disconnect();
    const exited = new Promise(r => child.once('exit', r)); child.kill('SIGKILL'); await exited;
    child = await boot();
    const outsider = connect('recovery-outsider');
    try {
      await receive(outsider, 'connect');
      const denied = receive(outsider, 'game:resume_none');
      outsider.emit('game:resume', { gameId });
      await denied;
    } finally { outsider.disconnect(); }
    white = connect('recovery-white'); black = connect('recovery-black');
    await Promise.all([receive(white, 'connect'), receive(black, 'connect')]);
    const resuming = receive(white, 'game:resume_found'); white.emit('game:resume', { gameId });
    const resumed = await resuming;
    assert.equal(resumed.game.moves[0].san, 'e4'); assert.equal(resumed.playerSide, 'w');
    const blackResume = receive(black, 'game:resume_found'); black.emit('game:resume', { gameId });
    assert.equal((await blackResume).playerSide, 'b');
    assert.equal((await ack(black, 'game:move', { gameId, from: 'e7', to: 'e5' })).ok, true);
    assert.equal((await ack(white, 'game:resign', { gameId })).ok, true);
  } finally {
    white?.disconnect(); black?.disconnect();
    if (child && child.exitCode === null && child.signalCode === null) { const done = new Promise(r => child.once('exit', r)); child.kill('SIGTERM'); await done; }
    if (gameId) await redis.del(`game:recovery:${gameId}`, `game:${gameId}`);
    await redis.quit();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
