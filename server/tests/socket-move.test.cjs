'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { io } = require('socket.io-client');

const event = (socket, name) => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${name}`)), 5000);
  socket.once(name, (payload) => { clearTimeout(timeout); resolve(payload); });
});
const ack = (socket, name, payload) => new Promise((resolve, reject) =>
  socket.timeout(5000).emit(name, payload, (err, result) => err ? reject(err) : resolve(result)));

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test('authoritative game acknowledges legal and rejected moves and resynchronizes on reconnect', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farzin-socket-test-'));
  const root = path.resolve(__dirname, '..');
  for (const name of ['server.js', 'accountSql.js', 'sqlAutoMerge.js', 'schema.sql', 'gifUtils.js', 'avatarStorage.js', 'gameAnalysis.js', 'mongoAnalysis.js', 'chatStore.js', 'checkersService.js', 'checkersRules.cjs', 'arenaEngine.js']) fs.copyFileSync(path.join(root, name), path.join(dir, name));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(dir, 'server.js')], { env: { ...process.env, NODE_ENV: 'development', DATABASE_URL: '', REDIS_URL: '', PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let white, black;
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server startup timed out')), 15000);
      child.stdout.on('data', (chunk) => { if (String(chunk).includes('Listening on')) { clearTimeout(timer); resolve(); } });
      child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Server exited: ${code}`)); });
    });
    const makeSocket = (id) => io(`http://127.0.0.1:${port}`, { transports: ['websocket'], auth: { guestId: id, guestName: id }, reconnection: false });
    white = makeSocket('white-test'); black = makeSocket('black-test');
    await Promise.all([event(white, 'connect'), event(black, 'connect')]);
    const created = event(white, 'challenge:created');
    white.emit('challenge:create', { color: 'white', timeControl: '5+0' });
    const { code } = await created;
    const found = Promise.all([event(white, 'match:found'), event(black, 'match:found')]);
    black.emit('challenge:accept', { code });
    const [match, opponentMatch] = await found;
    assert.equal(match.playerSide, 'w');
    assert.equal(opponentMatch.playerSide, 'b');
    assert.equal(match.game.white.displayName, 'white-test');
    assert.equal(match.game.black.displayName, 'black-test');
    assert.equal(opponentMatch.game.white.displayName, 'white-test');
    assert.equal(opponentMatch.game.black.displayName, 'black-test');
    assert.equal(match.game.white.guestId, undefined);
    const state = event(black, 'game:state');
    assert.equal((await ack(white, 'game:move', { gameId: match.gameId, from: 'e2', to: 'e4' })).ok, true);
    assert.equal((await state).game.moves[0].san, 'e4');
    await new Promise(resolve => setTimeout(resolve, 300));
    const invalid = await ack(white, 'game:move', { gameId: match.gameId, from: 'd2', to: 'd4' });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.reason, 'NOT_YOUR_TURN');
    assert.equal(invalid.game.moves.length, 1);
    assert.ok(invalid.game.blackMs < match.game.blackMs - 200, 'Black clock starts after White moves, before Black first move');
    assert.equal(invalid.game.whiteMs, match.game.whiteMs);
    const incomingChat = event(black, 'game:chat_message');
    const chat = await ack(white, 'game:chat', { gameId: match.gameId, text: 'Hello <world>', clientId: 'test-1' });
    assert.equal(chat.ok, true);
    const message = await incomingChat;
    assert.equal(message.clientId, 'test-1');
    assert.equal(message.text, 'Hello world');
    const outsider = makeSocket('outsider-test');
    try {
      await event(outsider, 'connect');
      assert.equal((await ack(outsider, 'game:chat', { gameId: match.gameId, text: 'blocked' })).ok, false);
    } finally { outsider.disconnect(); }
    white.disconnect();
    white = makeSocket('white-test');
    await event(white, 'connect');
    const resumed = event(white, 'game:resume_found');
    white.emit('game:resume', { gameId: match.gameId });
    const resumedMatch = await resumed;
    assert.equal(resumedMatch.playerSide, 'w');
    assert.equal(resumedMatch.game.moves[0].san, 'e4');
    assert.equal(resumedMatch.game.black.displayName, 'black-test');
    const offer = event(black, 'game:state');
    assert.equal((await ack(white, 'game:draw_offer', { gameId: match.gameId })).ok, true);
    assert.equal((await offer).game.drawOfferBy, 'w');
    assert.equal((await ack(black, 'game:draw_respond', { gameId: match.gameId, accept: false })).ok, true);
    const over = event(black, 'game:over');
    assert.equal((await ack(white, 'game:resign', { gameId: match.gameId })).ok, true);
    const result = await over;
    assert.equal(result.game.termination, 'resignation');
    assert.equal(result.ratingDelta, null);
    assert.equal(result.game.ratingChanges, null);
    const analysisUrl = `http://127.0.0.1:${port}/api/games/history/${match.gameId}/analysis`;
    const initial = await fetch(analysisUrl);
    assert.equal(initial.status, 202);
    let analysis;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const response = await fetch(analysisUrl);
      const body = await response.json();
      if (body.status === 'ready') { analysis = body.analysis; break; }
    }
    assert.equal(analysis?.engine, 'stockfish-18-lite-v1');
    assert.equal(analysis?.totalPlies, 1);
    assert.equal((await (await fetch(analysisUrl)).json()).status, 'ready');
  } finally {
    white?.disconnect(); black?.disconnect();
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('exit', resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
