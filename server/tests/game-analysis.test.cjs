'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Chess } = require('chess.js');
const { analyzePgn, ENGINE_VERSION, classify } = require('../gameAnalysis');

test('real Stockfish analyzes both sides and returns legal recommendations', { timeout: 20000 }, async () => {
  const pgn = '1. e4 e5 2. Qh5 Nc6 3. Qxe5+';
  const game = new Chess(); game.loadPgn(pgn); const history = game.history({ verbose: true });
  const result = await analyzePgn(pgn, { movetime: 200 });
  assert.equal(result.engine, ENGINE_VERSION); assert.equal(result.totalPlies, 5); assert.equal(result.analyzedPlies, 5);
  for (const [i, entry] of result.annotations.entries()) {
    assert.equal(entry.ply, i + 1); assert.ok(entry.depth > 0); assert.ok(['cp', 'mate'].includes(entry.evaluation.type));
    const board = new Chess(history[i].before); const best = entry.bestMove;
    assert.ok(board.move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] }));
  }
  assert.equal(result.annotations[4].kind, 'blunder');
  assert.ok(result.annotations[4].evaluation.value < 0);
});

test('mate scores use white perspective and distinguish missed mate from mating move', { timeout: 20000 }, async () => {
  const result = await analyzePgn('1. f3 e5 2. g4 Qh4#', { movetime: 200 });
  assert.equal(result.annotations[2].evaluation.type, 'mate');
  assert.ok(result.annotations[2].evaluation.value < 0);
  assert.equal(result.annotations[2].kind, 'blunder');
  assert.equal(result.annotations[3].evaluation.type, 'mate');
  assert.ok(result.annotations[3].evaluation.value < 0);
  assert.equal(result.annotations[3].kind, 'best');
});

test('classification thresholds, caps, invalid PGN, and cancellation', { timeout: 20000 }, async () => {
  const score = (value) => ({ type: 'cp', value });
  assert.equal(classify(score(100), score(-200), false, false).kind, 'blunder');
  assert.equal(classify(score(100), score(-50), false, false).kind, 'mistake');
  assert.equal(classify(score(100), score(30), false, false).kind, 'inaccuracy');
  assert.equal(classify(score(100), score(100), true, false).kind, 'best');
  assert.equal(classify(score(100), score(100), false, true).kind, 'forced');
  await assert.rejects(analyzePgn('1. e4 invalid_move'));
  const bounded = await analyzePgn('1. e4 e5 2. Nf3 Nc6', { maxPlies: 2, movetime: 30 });
  assert.equal(bounded.analyzedPlies, 2); assert.equal(bounded.totalPlies, 4);
  const controller = new AbortController();
  const pending = analyzePgn('1. e4 e5 2. Nf3 Nc6', { movetime: 500, signal: controller.signal });
  setTimeout(() => controller.abort(), 100);
  await assert.rejects(pending);
});


test('nominal 1000, 2000 and 3000 practice profiles produce legal engine moves', {timeout:20000}, async()=>{
  const {bestMoveForPractice}=require('../gameAnalysis');
  for(const elo of [1000,2000,3000]) {
    const chess=new Chess();chess.move('e4');
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    try {
      const move=await bestMoveForPractice(chess.fen(),{level:elo===1000?2:3,elo,signal:controller.signal});
      assert.ok(move);assert.ok(chess.move(move));
    } finally {clearTimeout(timer);}
  }
});
