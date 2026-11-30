import { Chess, type PieceSymbol } from 'chess.js';

export type CapturedPiece = Exclude<PieceSymbol, 'k'>;
export type CapturedBySide = Record<'w' | 'b', CapturedPiece[]>;

/** Replay SAN, not piece counts, so promotions and en passant are represented accurately. */
export function capturedPieces(moves: readonly { san: string }[], ply = moves.length): CapturedBySide {
  const result: CapturedBySide = { w: [], b: [] };
  const chess = new Chess();
  for (const { san } of moves.slice(0, Math.max(0, ply))) {
    try {
      const move = chess.move(san);
      if (move?.captured && move.captured !== 'k') result[move.color].push(move.captured);
    } catch { break; }
  }
  return result;
}
