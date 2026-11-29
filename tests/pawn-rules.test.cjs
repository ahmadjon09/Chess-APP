// Run from either client/ or server/ to exercise that package's chess.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const { Chess } = createRequire(path.resolve('package.json'))('chess.js');

function play(...moves) {
  const game = new Chess();
  for (const move of moves) game.move(move);
  return game;
}

test('white can capture en passant on the next move and FEN preserves it', () => {
  const game = play('e4', 'a6', 'e5', 'd5');
  const reconstructed = new Chess(game.fen()); // board and bot receive FEN
  const target = reconstructed.moves({ square: 'e5', verbose: true }).find(m => m.to === 'd6');
  assert.equal(target?.captured, 'p');
  assert.equal(target?.isEnPassant(), true);
  const move = reconstructed.move({ from: 'e5', to: 'd6' });
  assert.equal(move.san, 'exd6');
  assert.equal(reconstructed.get('d5'), undefined);
  assert.deepEqual(reconstructed.get('d6'), { type: 'p', color: 'w' });
});

test('black can capture en passant', () => {
  const game = play('a3', 'e5', 'a4', 'e4', 'd4');
  const move = game.move({ from: 'e4', to: 'd3' });
  assert.equal(move.isEnPassant(), true);
  assert.equal(game.get('d4'), undefined);
  assert.deepEqual(game.get('d3'), { type: 'p', color: 'b' });
});

test('en passant expires if not taken immediately', () => {
  const game = play('e4', 'a6', 'e5', 'd5', 'Nf3', 'Nf6');
  assert.throws(() => game.move({ from: 'e5', to: 'd6' }));
  assert.equal(game.get('d5')?.color, 'b');
});

test('adjacent pawn that moved only one square cannot be taken en passant', () => {
  const game = play('e4', 'd6', 'e5', 'd5');
  assert.throws(() => game.move({ from: 'e5', to: 'd6' }));
});

test('en passant is illegal when it would expose your king to check', () => {
  const game = new Chess('k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  assert.throws(() => game.move({ from: 'e5', to: 'd6' }));
});

test('a pawn cannot capture forward or sideways; ordinary captures are diagonal', () => {
  const blocked = new Chess('4k3/8/8/3pp3/4P3/8/8/4K3 w - - 0 1');
  assert.throws(() => blocked.move({ from: 'e4', to: 'e5' }));
  assert.throws(() => blocked.move({ from: 'e4', to: 'd4' }));
  const capture = blocked.move({ from: 'e4', to: 'd5' });
  assert.equal(capture.captured, 'p');
  assert.equal(capture.isEnPassant(), false);
});
