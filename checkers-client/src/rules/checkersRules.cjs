"use strict";
// Russian draughts: dark squares, mandatory capture (not longest capture),
// backwards man captures, flying kings, immediate crowning during a jump.
// Captured pieces remain blockers until the entire capture sequence ends.
const other = (side) => (side === "w" ? "b" : "w");
const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const sideOf = (p) => (p ? (p.toLowerCase() === "w" ? "w" : "b") : null);
const king = (p) => p === "W" || p === "B";
const crown = (p, row) =>
  p === "w" && row === 0 ? "W" : p === "b" && row === 7 ? "B" : p;
const directions = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];
function initialState() {
  const board = Array(64).fill(null);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2) board[r * 8 + c] = r < 3 ? "b" : r > 4 ? "w" : null;
    }
  return {
    board,
    turn: "w",
    quiet: 0,
    positions: { [board.join(".") + ":w"]: 1 },
  };
}
function legalMoves(state) {
  const { board, turn } = state;
  const captures = [];
  function jump(at, piece, path, taken, cells) {
    let found = false;
    const row = Math.floor(at / 8),
      col = at % 8;
    for (const [dr, dc] of directions) {
      let r = row + dr,
        c = col + dc,
        target = -1;
      while (inside(r, c)) {
        const idx = r * 8 + c,
          occupant = cells[idx];
        if (occupant) {
          if (target !== -1 || sideOf(occupant) === turn || taken.includes(idx))
            break;
          target = idx;
        } else if (target !== -1) {
          found = true;
          const next = cells.slice();
          next[at] = null;
          const promoted = crown(piece, r);
          next[idx] = promoted;
          jump(idx, promoted, [...path, idx], [...taken, target], next);
          if (!king(piece)) break;
        } else if (!king(piece)) break;
        if (!king(piece) && target === -1) break;
        r += dr;
        c += dc;
      }
    }
    if (!found && taken.length) captures.push({ path, captures: taken, piece });
  }
  for (let at = 0; at < 64; at++)
    if (sideOf(board[at]) === turn) jump(at, board[at], [at], [], board);
  if (captures.length) return captures;
  const moves = [];
  for (let at = 0; at < 64; at++) {
    const piece = board[at];
    if (sideOf(piece) !== turn) continue;
    for (const [dr, dc] of directions) {
      if (!king(piece) && dr !== (turn === "w" ? -1 : 1)) continue;
      let r = Math.floor(at / 8) + dr,
        c = (at % 8) + dc;
      while (inside(r, c) && !board[r * 8 + c]) {
        moves.push({
          path: [at, r * 8 + c],
          captures: [],
          piece: crown(piece, r),
        });
        if (!king(piece)) break;
        r += dr;
        c += dc;
      }
    }
  }
  return moves;
}
function applyMove(state, path) {
  if (
    !Array.isArray(path) ||
    path.length < 2 ||
    path.length > 33 ||
    !path.every((i) => Number.isInteger(i) && i >= 0 && i < 64)
  )
    throw new Error("INVALID_MOVE");
  const move = legalMoves(state).find(
    (m) =>
      m.path.length === path.length && m.path.every((p, i) => p === path[i]),
  );
  if (!move) throw new Error("ILLEGAL_MOVE");
  const board = state.board.slice();
  const before = board[path[0]];
  board[path[0]] = null;
  move.captures.forEach((at) => {
    board[at] = null;
  });
  board[path.at(-1)] = move.piece;
  const turn = other(state.turn),
    key = board.join(".") + ":" + turn;
  const quiet = move.captures.length || !king(before) ? 0 : state.quiet + 1;
  const positions = quiet === 0 ? {} : { ...state.positions };
  positions[key] = (positions[key] || 0) + 1;
  return { board, turn, quiet, positions };
}
function outcome(state) {
  if (!legalMoves(state).length)
    return { result: state.turn === "w" ? "0-1" : "1-0", reason: "no_moves" };
  if (Object.values(state.positions).some((n) => n >= 3))
    return { result: "1/2-1/2", reason: "repetition" };
  if (state.quiet >= 30) return { result: "1/2-1/2", reason: "no_progress" };
  return null;
}
function notation(path, capture = false) {
  return path
    .map((i) => "abcdefgh"[i % 8] + (8 - Math.floor(i / 8)))
    .join(capture ? ":" : "-");
}
module.exports = {
  initialState,
  legalMoves,
  applyMove,
  outcome,
  sideOf,
  other,
  notation,
};
