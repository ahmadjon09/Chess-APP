'use strict';
// Fun Arena dvigateli unit testlari: har rejim kamida bitta qoida bilan tekshiriladi.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess } = require('chess.js');
const arena = require('../arenaEngine.js');

function newGame(variant, opts = {}) {
  const init = arena.createInitialState(variant, { seed: opts.seed || 'test-seed', drafts: opts.drafts });
  const g = {
    id: 'test-game', variant, arena: init.state, fen: init.fen,
    chess: new Chess(init.fen), moves: [], _posCounts: {},
  };
  return g;
}
function play(g, move) {
  const side = g.fen.split(' ')[1];
  const res = arena.applyMove(g, move, side);
  if (res.ok && res.move) {
    g.moves.push(res.move);
    g.fen = res.fen;
    g.chess = res.chess;
  } else if (res.ok) {
    g.fen = res.fen;
    g.chess = res.chess;
  }
  return res;
}
function pieceAt(g, sq) {
  const brd = g.fen.split(' ')[0].split('/');
  const y = 8 - Number(sq[1]);
  let x = 0;
  for (const ch of brd[y]) {
    if (/\d/.test(ch)) x += Number(ch);
    else { if (FILES_X(x) === sq[0]) return ch; x++; }
  }
  return null;
}
const FILES_X = (x) => 'abcdefgh'[x];

test('standart: e4 yurishi ishlaydi', () => {
  const g = newGame('standard');
  const r = play(g, { from: 'e2', to: 'e4' });
  assert.equal(r.ok, true);
  assert.equal(r.move.san, 'e4');
});

test('chess960: qirol g/c ga kastling qiladi', () => {
  const g = newGame('chess960');
  g.fen = '1r2k3/8/8/8/8/8/8/1R2K3 w - - 0 1';
  g.chess = new Chess(g.fen);
  g.arena.castle = { wK: false, wQ: true, bK: false, bQ: false };
  g.arena.rookSq = { wQ: 'b1', wK: 'b1', bQ: 'b8', bK: 'b8' };
  const r = play(g, { from: 'e1', to: 'c1' });
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(pieceAt(g, 'c1'), 'K');
  assert.equal(pieceAt(g, 'd1'), 'R');
});

test('kingOfTheHill: qirol markazga kirdi — yutdi', () => {
  const g = newGame('kingOfTheHill');
  g.fen = '8/8/8/8/8/3K4/8/4k3 w - - 0 1';
  g.chess = new Chess(g.fen);
  const r = play(g, { from: 'd3', to: 'd4' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.termination, { result: '1-0', termination: 'king_of_the_hill' });
});

test('threeCheck: uchinchi shax yutadi', () => {
  const g = newGame('threeCheck');
  g.fen = '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1';
  g.chess = new Chess(g.fen);
  g.arena.checks = { w: 2, b: 0 };
  const r = play(g, { from: 'e2', to: 'e7' });
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(r.termination.result, '1-0');
  assert.equal(r.termination.termination, 'three_check');
});

test('atomic: portlash qirolni yoq qiladi', () => {
  const g = newGame('atomic');
  g.fen = '8/8/3k4/3p4/4P3/8/8/4K3 w - - 0 1';
  g.chess = new Chess(g.fen);
  const r = play(g, { from: 'e4', to: 'd5' });
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(r.termination.result, '1-0');
  assert.equal(r.termination.termination, 'atomic');
  assert.equal(pieceAt(g, 'd5'), null);
});

test('crazyhouse: olish cho‘ntakka tushadi, drop ishlaydi', () => {
  const g = newGame('crazyhouse');
  g.fen = '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1';
  g.chess = new Chess(g.fen);
  let r = play(g, { from: 'e4', to: 'd5' });
  assert.equal(r.ok, true);
  assert.deepEqual(g.arena.pockets.w, ['p']);
  r = play(g, { from: 'e8', to: 'e7' });
  assert.equal(r.ok, true, String(r.reason));
  r = play(g, { drop: 'p', to: 'e4' });
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(pieceAt(g, 'e4'), 'P');
  assert.deepEqual(g.arena.pockets.w, []);
});

test('duckChess: yurishdan keyin o‘rdak qo‘yiladi, o‘rdak bloklaydi', () => {
  const g = newGame('duckChess');
  let r = play(g, { from: 'e2', to: 'e4' });
  assert.equal(r.ok, true);
  assert.equal(g.arena.phase, 'placeDuck');
  assert.equal(r.turn, 'w');
  r = arena.applyMove(g, { from: 'e4', to: 'e5' }, 'w');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'PLACE_DUCK_FIRST');
  r = play(g, { duckTo: 'e5' });
  assert.equal(r.ok, true);
  assert.equal(r.turn, 'b');
  const blocked = arena.applyMove(g, { from: 'e7', to: 'e5' }, 'b');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'DUCK_BLOCKS');
});

test('fogOfWar: ko‘rinmaydigan dushman donalari yashiriladi', () => {
  const g = newGame('fogOfWar');
  const fogged = arena.fogifyFen(g.fen, 'w');
  assert.equal(pieceAt({ fen: fogged }, 'e7'), null); // qora piyoda ko‘rinmaydi
  assert.equal(pieceAt({ fen: fogged }, 'e2'), 'P'); // o‘z piyoda ko‘rinadi
});

test('horde: oq qirol e2 da, qora birinchi yuradi', () => {
  const g = newGame('horde');
  assert.equal(g.fen.split(' ')[1], 'b');
  assert.equal(pieceAt(g, 'e2'), 'K');
  assert.equal(pieceAt(g, 'a1'), 'Q');
  const r = play(g, { from: 'e7', to: 'e5' });
  assert.equal(r.ok, true, String(r.reason));
});

test('manaChess: teleport energiya sarflab navbatni oladi', () => {
  const g = newGame('manaChess');
  play(g, { from: 'e2', to: 'e4' }); // oq +1
  play(g, { from: 'e7', to: 'e5' });
  assert.equal(g.arena.energy.w, 3);
  const ctxSide = 'w';
  const res = arena.applyAbility(g, { ability: 'teleport', from: 'd2', to: 'd4' }, ctxSide);
  assert.equal(res.ok, true, String(res.reason));
  assert.equal(res.turn, 'b');
  if (res.ok) { g.fen = res.fen; g.chess = res.chess; }
  assert.equal(pieceAt(g, 'd4'), 'P');
  assert.equal(g.arena.energy.w, 0);
});

test('meteorStorm: 2-yurishdan keyin nishon belgilanadi', () => {
  const g = newGame('meteorStorm');
  play(g, { from: 'e2', to: 'e4' });
  play(g, { from: 'e7', to: 'e5' });
  assert.ok(g.arena.meteor, 'meteor belgilanishi kerak');
  play(g, { from: 'g1', to: 'f3' });
  play(g, { from: 'b8', to: 'c6' }); // 4-ply: zarba
  assert.ok(g.arena.meteor, 'yangi nishon belgilanishi kerak');
});

test('portalBoard: portalga kirgan dona narigiga chiqadi', () => {
  const g = newGame('portalBoard');
  g.arena.portals = ['e3', 'd4'];
  const r = play(g, { from: 'e2', to: 'e3' });
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(pieceAt(g, 'd4'), 'P');
  assert.equal(pieceAt(g, 'e3'), null);
});

test('draftArmy: shablonlar qirol va piyodalar bilan joylashadi', () => {
  const g = newGame('draftArmy', { drafts: { w: 'cavalry', b: 'swarm' } });
  assert.equal(pieceAt(g, 'e1'), 'K');
  assert.equal(pieceAt(g, 'e8'), 'k');
  assert.equal(pieceAt(g, 'a3'), 'P'); // otliqlar: 16 piyoda 3-qatorgacha
  assert.equal(pieceAt(g, 'a6'), 'p'); // to‘da: 18 piyoda 6-qatorgacha
});

test('bossFight: boss HP tugasa armiya yutadi', () => {
  const g = newGame('bossFight');
  g.fen = '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1';
  g.chess = new Chess(g.fen);
  g.arena.bossHp = 2;
  const r = play(g, { from: 'e2', to: 'e7' });
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(r.termination.termination, 'boss_defeated');
});

test('timeRewind: oxirgi to‘liq turn bekor qilinadi', () => {
  const g = newGame('timeRewind');
  play(g, { from: 'e2', to: 'e4' });
  play(g, { from: 'e7', to: 'e5' });
  const res = arena.applyAbility(g, { ability: 'rewind' }, 'w');
  assert.equal(res.ok, true, String(res.reason));
  assert.equal(res.rewindPops, 2);
  assert.ok(res.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR')); // boshlang‘ich holat
  const again = arena.applyAbility(g, { ability: 'rewind' }, 'w');
  assert.equal(again.ok, false);
});

test('gravityChess: donalar pastga tushadi, qirol qoladi', () => {
  const g = newGame('gravityChess');
  const r = play(g, { from: 'e2', to: 'e4' });
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(pieceAt(g, 'e4'), null);
  assert.equal(pieceAt(g, 'e2'), 'P'); // qirol blokiga qadar tushdi
  assert.equal(pieceAt(g, 'e1'), 'K');
});

test('mirrorClones: olishda ko‘zgu klon paydo bo‘ladi', () => {
  const g = newGame('mirrorClones');
  g.fen = '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1';
  g.chess = new Chess(g.fen);
  const r = play(g, { from: 'e4', to: 'd5' });
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(pieceAt(g, 'e5'), 'P'); // d5 ning ko‘zgusi e5
});

test('lavaFloor: lava ustidagi dona yonadi', () => {
  const g = newGame('lavaFloor');
  g.arena.lava = ['e4'];
  const r = play(g, { from: 'e2', to: 'e4' });
  assert.equal(r.ok, true, String(r.reason));
  assert.equal(pieceAt(g, 'e4'), null);
  assert.ok(g.arena.lava.length >= 1);
});

test('powerCards: karta tortiladi, blast donani yo‘q qiladi', () => {
  const g = newGame('powerCards');
  play(g, { from: 'e2', to: 'e4' });
  assert.ok(g.arena.hands.w.length >= 1, 'oq karta olishi kerak');
  g.arena.hands.w = ['blast'];
  const res = arena.applyAbility(g, { ability: 'blast', square: 'e7' }, 'b');
  // qora navbat endi: qo'llash uchun to'g'ri tomondan chaqiramiz
  const res2 = arena.applyAbility(g, { ability: 'blast', square: 'e7' }, 'w');
  assert.ok(res2.ok, String(res2.reason));
  assert.equal(pieceAt({ fen: res2.fen }, 'e7'), null);
});
