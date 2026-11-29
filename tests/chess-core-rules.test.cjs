// Run from client/ or server/ to test each installed chess.js version.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const { Chess } = createRequire(path.resolve('package.json'))('chess.js');

test('white and black castle on either side and move the rook correctly', () => {
  for (const [turn, castle, king, rook] of [
    ['w', 'O-O', 'g1', 'f1'], ['w', 'O-O-O', 'c1', 'd1'],
    ['b', 'O-O', 'g8', 'f8'], ['b', 'O-O-O', 'c8', 'd8'],
  ]) {
    const game = new Chess(`r3k2r/8/8/8/8/8/8/R3K2R ${turn} KQkq - 0 1`);
    game.move(castle);
    assert.deepEqual(game.get(king), { type: 'k', color: turn });
    assert.deepEqual(game.get(rook), { type: 'r', color: turn });
  }
});

test('castling through check, from check, or with a blocked path is illegal', () => {
  for (const fen of [
    'k4r2/8/8/8/8/8/8/4K2R w K - 0 1',
    'k3r3/8/8/8/8/8/8/4K2R w K - 0 1',
    'k7/8/8/8/8/8/8/4KB1R w K - 0 1',
  ]) assert.throws(() => new Chess(fen).move('O-O'));
});

test('moving a rook removes its castling right even after returning', () => {
  const game = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  for (const move of ['Rh2', 'Ra7', 'Rh1', 'Ra8']) game.move(move);
  assert.throws(() => game.move('O-O'));
  assert.ok(game.moves().includes('O-O-O'));
});

test('cannot leave your king in check or capture your own piece', () => {
  const pinned = new Chess('k3r3/8/8/8/8/8/4R3/4K3 w - - 0 1');
  assert.throws(() => pinned.move({ from: 'e2', to: 'd2' }));
  assert.throws(() => new Chess().move({ from: 'e1', to: 'e2' }));
});

test('promotion allows queen, rook, bishop and knight for both sides', () => {
  for (const piece of ['q', 'r', 'b', 'n']) {
    for (const [fen, from, to, color] of [
      ['7k/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7', 'a8', 'w'],
      ['4k3/8/8/8/8/8/p7/7K b - - 0 1', 'a2', 'a1', 'b'],
    ]) {
      const game = new Chess(fen);
      game.move({ from, to, promotion: piece });
      assert.deepEqual(game.get(to), { type: piece, color });
    }
  }
});

test('checkmate, stalemate and standard insufficient material', () => {
  const mate = new Chess();
  for (const move of ['f3', 'e5', 'g4', 'Qh4#']) mate.move(move);
  assert.equal(mate.isCheckmate(), true);
  assert.equal(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').isStalemate(), true);
  assert.equal(new Chess('7k/8/8/8/8/8/8/7K w - - 0 1').isInsufficientMaterial(), true);
});

test('threefold repetition and fifty-move eligibility are detected', () => {
  const game = new Chess();
  for (const move of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) game.move(move);
  assert.equal(game.isThreefoldRepetition(), true);
  assert.equal(new Chess('7k/8/8/8/8/8/R7/7K w - - 100 51').isDrawByFiftyMoves(), true);
});
