import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { Chess } from 'chess.js';

const bundle = await build({ entryPoints: ['src/workers/chessAi.worker.ts'], bundle: true, write: false, format: 'iife', platform: 'browser' });

function startWorker() {
  let response;
  const self = { postMessage(value) { response = value; } };
  vm.runInNewContext(bundle.outputFiles[0].text, { self, performance, console });
  return (data) => {
    response = undefined;
    self.onmessage({ data });
    return response;
  };
}

test('bot plays legal moves for both sides across all difficulty levels', () => {
  const send = startWorker();
  let id = 0;
  for (let level = 1; level <= 5; level++) {
    for (const isBlack of [false, true]) {
      const chess = new Chess();
      if (isBlack) chess.move('e4');
      const requestId = ++id;
      const response = send({ requestId, fen: chess.fen(), level });
      assert.equal(response.requestId, requestId);
      assert.ok(response.result, `level ${level} returned no move`);
      assert.doesNotThrow(() => chess.move(response.result));
    }
  }
});

test('worker returns a legal searched move outside the opening book', () => {
  const send = startWorker();
  const chess = new Chess();
  for (const move of ['e4', 'e5', 'Nf3', 'Nc6']) chess.move(move);
  const response = send({ requestId: 42, fen: chess.fen(), level: 5 });
  assert.equal(response.requestId, 42);
  assert.ok(response.result);
  assert.doesNotThrow(() => chess.move(response.result));
});

test('worker reports game over or invalid positions with the request id', () => {
  const send = startWorker();
  const mate = new Chess();
  for (const move of ['f3', 'e5', 'g4', 'Qh4#']) mate.move(move);
  const finished = send({ requestId: 50, fen: mate.fen(), level: 3 });
  assert.equal(finished.requestId, 50);
  assert.equal(finished.result, null);
  const bad = send({ requestId: 51, fen: 'not-a-fen', level: 3 });
  assert.equal(bad.requestId, 51);
  assert.equal(bad.result, null);
  assert.ok(bad.error);
});

// The game screen uses this check to prevent stale moves after restart or timeout.
test('stale bot replies cannot move the new position', async () => {
  const code = await build({ entryPoints: ['src/workers/botProtocol.ts'], bundle: true, write: false, format: 'esm', platform: 'browser' });
  const protocol = await import(`data:text/javascript;base64,${Buffer.from(code.outputFiles[0].text).toString('base64')}`);
  const pending = { id: 2, fen: 'current-position' };
  const reply = { requestId: 2, result: null };
  assert.equal(protocol.isCurrentBotResponse(pending, reply, 'current-position'), true);
  assert.equal(protocol.isCurrentBotResponse(pending, { ...reply, requestId: 1 }, 'current-position'), false);
  assert.equal(protocol.isCurrentBotResponse(pending, reply, 'different-position'), false);
  assert.equal(protocol.isCurrentBotResponse(null, reply, 'current-position'), false);
});

test('bot can find a forced immediate mate in a non-book position', () => {
  const send = startWorker();
  const chess = new Chess('7k/8/5KQ1/8/8/8/8/8 w - - 0 1');
  const response = send({ requestId: 77, fen: chess.fen(), level: 3 });
  assert.ok(response.result);
  chess.move(response.result);
  assert.equal(chess.isCheckmate(), true);
});
