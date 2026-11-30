import { Chess, type Move } from 'chess.js';
import type { BotRequest, BotResponse } from './botProtocol';

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (rank 8 down to rank 1)
const PST_PAWN = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 27, 27, 10, 5, 5,
  0, 0, 0, 24, 24, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -22, -22, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const PST_KNIGHT = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const PST_BISHOP = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 8, 12, 12, 8, 0, -10,
  -10, 6, 6, 12, 12, 6, 6, -10,
  -10, 0, 12, 12, 12, 12, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 6, 0, 0, 0, 0, 6, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const PST_ROOK = [
  0, 0, 0, 0, 0, 0, 0, 0,
  6, 12, 12, 12, 12, 12, 12, 6,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 6, 6, 0, 0, 0,
];

const PST_QUEEN = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const PST_KING_MID = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const PST_MAP: Record<string, number[]> = {
  p: PST_PAWN,
  n: PST_KNIGHT,
  b: PST_BISHOP,
  r: PST_ROOK,
  q: PST_QUEEN,
  k: PST_KING_MID,
};

function evaluateBoard(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -99999 : 99999;
  }
  if (chess.isDraw()) return 0;

  let evalWhite = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const base = PIECE_VALUES[sq.type] || 0;
      const pstIdx = sq.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      const pos = PST_MAP[sq.type]?.[pstIdx] || 0;
      if (sq.color === 'w') evalWhite += base + pos;
      else evalWhite -= base + pos;
    }
  }
  return chess.turn() === 'w' ? evalWhite : -evalWhite;
}

function scoreMoveOrder(m: Move): number {
  let s = 0;
  if (m.captured) {
    s += 10 * (PIECE_VALUES[m.captured] || 100) - (PIECE_VALUES[m.piece] || 100);
  }
  if (m.promotion) s += PIECE_VALUES[m.promotion] || 800;
  if (m.san.includes('+')) s += 45;
  if (m.san === 'O-O' || m.san === 'O-O-O') s += 35;
  return s;
}

function orderMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));
}

let deadline = 0;
let nodesVisited = 0;

function quiescence(chess: Chess, alpha: number, beta: number, qDepth: number): number {
  if ((++nodesVisited & 1023) === 0 && performance.now() > deadline) {
    throw new Error('TIME_UP');
  }
  if (chess.isGameOver()) return chess.isCheckmate() ? -99000 : 0;
  const inCheck = chess.isCheck();
  const standPat = evaluateBoard(chess);
  // A checked king cannot choose to stand still; search its legal evasions.
  if (!inCheck) {
    if (standPat >= beta) return beta;
    if (alpha < standPat) alpha = standPat;
  }
  if (qDepth <= 0) return inCheck ? standPat : alpha;

  const captures = orderMoves(chess.moves({ verbose: true }).filter((m) => inCheck || Boolean(m.captured) || Boolean(m.promotion)));
  for (const mv of captures) {
    chess.move(mv);
    let score: number;
    try {
      score = -quiescence(chess, -beta, -alpha, qDepth - 1);
    } finally {
      chess.undo();
    }
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(chess: Chess, depth: number, alpha: number, beta: number, useQuiescence: boolean): number {
  if ((++nodesVisited & 1023) === 0 && performance.now() > deadline) {
    throw new Error('TIME_UP');
  }
  if (chess.isGameOver()) {
    if (chess.isCheckmate()) return -99000 - depth;
    return 0;
  }
  if (depth <= 0) {
    return useQuiescence ? quiescence(chess, alpha, beta, 3) : evaluateBoard(chess);
  }

  const moves = orderMoves(chess.moves({ verbose: true }));
  let best = -Infinity;
  for (const mv of moves) {
    chess.move(mv);
    let score: number;
    try {
      score = -negamax(chess, depth - 1, -beta, -alpha, useQuiescence);
    } finally {
      chess.undo();
    }
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

const OPENING_BOOK: Record<string, string[]> = {
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1': ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1': ['c7c5', 'e7e5', 'e7e6', 'c7c6'],
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1': ['g8f6', 'd7d5', 'e7e6'],
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2': ['g1f3', 'f1c4', 'b1c3'],
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2': ['g1f3', 'b1c3', 'c2c3'],
};

function pickBestMove(fen: string, level: number) {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;

  // Book lookup for crisp variety at levels 3-5
  if (level >= 3 && OPENING_BOOK[fen]) {
    const bookChoices = OPENING_BOOK[fen];
    const uci = bookChoices[Math.floor(Math.random() * bookChoices.length)];
    const found = legal.find((m) => `${m.from}${m.to}${m.promotion || ''}` === uci);
    if (found) return { from: found.from, to: found.to, promotion: found.promotion, evalCp: 20 };
  }

  // Level 1: mostly tactical/random with slight material awareness
  if (level === 1) {
    const ordered = orderMoves(legal);
    const pool = ordered.slice(0, Math.min(ordered.length, 6));
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    return { from: chosen.from, to: chosen.to, promotion: chosen.promotion, evalCp: 0 };
  }

  const maxDepth = level === 2 ? 2 : level === 3 ? 2 : level === 4 ? 3 : 4;
  const budgetMs = level <= 2 ? 220 : level === 3 ? 450 : level === 4 ? 950 : 1650;
  const useQuiescence = level >= 3;

  deadline = performance.now() + budgetMs;
  nodesVisited = 0;

  let bestMove = legal[0];
  let bestScore = 0;

  for (let d = 1; d <= maxDepth; d++) {
    let curBestMove = bestMove;
    let curBestScore = -Infinity;
    const ordered = orderMoves([...legal]);
    try {
      for (const mv of ordered) {
        chess.move(mv);
        let s: number;
        try {
          s = -negamax(chess, d - 1, -Infinity, Infinity, useQuiescence);
        } finally {
          chess.undo();
        }
        // Slight randomness at Level 2 so learners can win
        const jitter = level === 2 ? (Math.random() - 0.5) * 85 : 0;
        if (s + jitter > curBestScore) {
          curBestScore = s + jitter;
          curBestMove = mv;
        }
      }
      bestMove = curBestMove;
      bestScore = curBestScore;
    } catch {
      // Iterative deepening cleanly keeps the last completed depth move if time runs out
      break;
    }
  }

  const whitePerspectiveEval = chess.turn() === 'w' ? bestScore : -bestScore;
  return {
    from: bestMove.from,
    to: bestMove.to,
    promotion: bestMove.promotion,
    evalCp: Math.round(whitePerspectiveEval),
  };
}

self.onmessage = (e: MessageEvent<BotRequest>) => {
  const { requestId, fen, level } = e.data;
  let response: BotResponse;
  try {
    response = { requestId, result: pickBestMove(fen, level || 3) };
  } catch (error) {
    response = { requestId, result: null, error: String(error) };
  }
  self.postMessage(response);
};
