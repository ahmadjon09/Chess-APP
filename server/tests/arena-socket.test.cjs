'use strict';
// Fun Arena socket integratsiyasi: taklif sahifasi oqimi + variant yurishlari ikki klient bilan.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { io } = require('socket.io-client');

const event = (socket, name) => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${name}`)), 6000);
  socket.once(name, (payload) => { clearTimeout(timeout); resolve(payload); });
});
const ack = (socket, name, payload) => new Promise((resolve, reject) =>
  socket.timeout(6000).emit(name, payload, (err, result) => (err ? reject(err) : resolve(result))));

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farzin-arena-test-'));
  const root = path.resolve(__dirname, '..');
  for (const name of ['server.js', 'accountSql.js', 'sqlAutoMerge.js', 'schema.sql', 'gifUtils.js', 'avatarStorage.js', 'gameAnalysis.js', 'mongoAnalysis.js', 'chatStore.js', 'checkersService.js', 'checkersRules.cjs', 'arenaEngine.js']) fs.copyFileSync(path.join(root, name), path.join(dir, name));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(dir, 'server.js')], { env: { ...process.env, NODE_ENV: 'development', DATABASE_URL: '', REDIS_URL: '', PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timed out')), 15000);
    child.stdout.on('data', (chunk) => { if (String(chunk).includes('Listening on')) { clearTimeout(timer); resolve(); } });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Server exited: ${code}`)); });
  });
  return { dir, port, child };
}

test('arena: preview/update + crazyhouse drop o‘yini', { timeout: 45000 }, async () => {
  const { dir, port, child } = await startServer();
  const mk = (id) => io(`http://127.0.0.1:${port}`, { transports: ['websocket'], auth: { guestId: id, guestName: id }, reconnection: false });
  const a = mk('arena-host'); const b = mk('arena-guest');
  try {
    await Promise.all([event(a, 'connect'), event(b, 'connect')]);
    const createdP = event(a, 'challenge:created');
    a.emit('challenge:create', { timeControl: '7+3', color: 'white', rated: true, variant: 'crazyhouse', fighter: 'frostDragon' });
    const created = await createdP;
    assert.equal(created.variant, 'crazyhouse');
    assert.equal(created.timeControl, '7+3');
    // Mehmon sozlamalarni ko'radi
    const preview = await ack(b, 'challenge:preview', { code: created.code });
    assert.equal(preview.ok, true);
    assert.equal(preview.room.variant, 'crazyhouse');
    assert.equal(preview.room.fighterW, 'frostDragon');
    // Host jonli o'zgartiradi
    const updatedP = event(b, 'challenge:updated');
    const upd = await ack(a, 'challenge:update', { code: created.code, timeControl: '3+2' });
    assert.equal(upd.ok, true);
    assert.equal(upd.room.timeControl, '3+2');
    assert.equal((await updatedP).room.timeControl, '3+2');
    // O'yin boshlanadi, casual (rated=false variantda)
    const foundP = Promise.all([event(a, 'match:found'), event(b, 'match:found')]);
    b.emit('challenge:accept', { code: created.code, fighter: 'stormSamurai' });
    const [mA, mB] = await foundP;
    assert.equal(mA.game.variant, 'crazyhouse');
    assert.equal(mA.game.rated, false);
    assert.equal(mA.game.timeControl, '3+2');
    assert.equal(mA.game.fighters.w, 'frostDragon');
    assert.equal(mB.game.fighters.b, 'stormSamurai');
    const gid = mA.gameId;
    // e4 d5 exd5 — keyin drop
    assert.equal((await ack(a, 'game:move', { gameId: gid, from: 'e2', to: 'e4' })).ok, true);
    assert.equal((await ack(b, 'game:move', { gameId: gid, from: 'd7', to: 'd5' })).ok, true);
    assert.equal((await ack(a, 'game:move', { gameId: gid, from: 'e4', to: 'd5' })).ok, true);
    assert.equal((await ack(b, 'game:move', { gameId: gid, from: 'b8', to: 'c6' })).ok, true);
    const drop = await ack(a, 'game:move', { gameId: gid, drop: 'p', to: 'e4' });
    assert.equal(drop.ok, true, JSON.stringify(drop));
    const st = await ack(b, 'game:resign', { gameId: gid });
    assert.equal(st.ok, true);
  } finally {
    a.disconnect(); b.disconnect();
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('exit', resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('arena: duck chess o‘rdak qo‘yish oqimi', { timeout: 45000 }, async () => {
  const { dir, port, child } = await startServer();
  const mk = (id) => io(`http://127.0.0.1:${port}`, { transports: ['websocket'], auth: { guestId: id, guestName: id }, reconnection: false });
  const a = mk('duck-w'); const b = mk('duck-b');
  try {
    await Promise.all([event(a, 'connect'), event(b, 'connect')]);
    const createdP = event(a, 'challenge:created');
    a.emit('challenge:create', { color: 'white', variant: 'duckChess', fighter: 'voidMage' });
    const { code } = await createdP;
    const foundP = Promise.all([event(a, 'match:found'), event(b, 'match:found')]);
    b.emit('challenge:accept', { code, fighter: 'flameTyrant' });
    const [mA] = await foundP;
    const gid = mA.gameId;
    const stateP = event(b, 'game:state');
    assert.equal((await ack(a, 'game:move', { gameId: gid, from: 'e2', to: 'e4' })).ok, true);
    const st = await stateP;
    assert.equal(st.game.arena.phase, 'placeDuck');
    assert.equal(st.game.turn, 'w');
    // O'rdak qo'yish
    assert.equal((await ack(a, 'game:move', { gameId: gid, duckTo: 'e5' })).ok, true);
    // Qora e5 ga yura olmaydi (o'rdak blok)
    const blocked = await ack(b, 'game:move', { gameId: gid, from: 'e7', to: 'e5' });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'DUCK_BLOCKS');
  } finally {
    a.disconnect(); b.disconnect();
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('exit', resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
