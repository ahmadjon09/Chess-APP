'use strict';

// Deliberately modest, bounded chess analysis, not Stockfish. A two-ply material
// search estimates mistakes; its annotations are suggestions, not authoritative
// chess.com-style classifications. It runs only in a worker thread.
const { Chess } = require('chess.js');
const { parentPort, workerData } = require('node:worker_threads');
const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const ENGINE_VERSION = 'material-2ply-v1';

function material(chess) {
  let score = 0;
  for (const row of chess.board()) for (const piece of row) {
    if (piece) score += (piece.color === 'w' ? 1 : -1) * VALUES[piece.type];
  }
  return score;
}

function evaluateWhite(chess) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -100000 : 100000;
  if (chess.isDraw()) return 0;
  return material(chess);
}

function estimateMove(chess, move, side, deadline) {
  chess.move(move);
  try {
    if (chess.isGameOver()) return evaluateWhite(chess) * side;
    const replies = chess.moves({ verbose: true });
    let worst = Infinity;
    for (const reply of replies) {
      if (Date.now() > deadline) return null;
      chess.move(reply);
      const value = evaluateWhite(chess) * side;
      chess.undo();
      worst = Math.min(worst, value);
    }
    return worst;
  } finally { chess.undo(); }
}

function analyzePgn(pgn, options = {}) {
  const game = new Chess();
  game.loadPgn(pgn);
  const history = game.history({ verbose: true });
  const maxPlies = Math.min(options.maxPlies ?? 160, 160);
  const budgetMs = options.budgetMs ?? 100;
  const annotations = [];
  for (let i = 0; i < Math.min(history.length, maxPlies); i++) {
    const played = history[i];
    const board = new Chess(played.before);
    const side = played.color === 'w' ? 1 : -1;
    const beforeMaterial = material(board) * side;
    const after = new Chess(played.after);
    // A checkmate from a substantial material deficit is a dramatic finish,
    // not a claim of verified brilliant play.
    if (after.isCheckmate() && beforeMaterial <= -300) {
      annotations.push({ ply: i + 1, kind: 'comeback_mate', symbol: '!!' });
      continue;
    }
    const candidates = board.moves({ verbose: true });
    const deadline = Date.now() + budgetMs;
    let best = -Infinity, actual = null, complete = true;
    for (const candidate of candidates) {
      const value = estimateMove(board, candidate, side, deadline);
      if (value === null) { complete = false; break; }
      best = Math.max(best, value);
      if (candidate.from === played.from && candidate.to === played.to && candidate.promotion === played.promotion) actual = value;
    }
    if (complete && actual !== null && best - actual >= 300 && best < 90000 && actual > -90000) {
      annotations.push({ ply: i + 1, kind: 'possible_mistake', symbol: '?', lossCp: Math.round(best - actual) });
    }
  }
  return { engine: ENGINE_VERSION, depth: 2, approximate: true, analyzedPlies: Math.min(history.length, maxPlies), totalPlies: history.length, annotations };
}

if (parentPort) {
  try { parentPort.postMessage({ result: analyzePgn(workerData.pgn) }); }
  catch (err) { parentPort.postMessage({ error: String(err.message || err) }); }
}
module.exports = { analyzePgn, ENGINE_VERSION };
