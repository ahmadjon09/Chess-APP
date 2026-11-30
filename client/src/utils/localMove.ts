import { Chess, type Square } from 'chess.js';

/** Accept only the next legal move from the remote side. */
export function applyPeerMove(game: Chess, side: 'w' | 'b', value: Record<string, unknown> | undefined): boolean {
  if (!value || game.turn() !== side || value.ply !== game.history().length + 1 || typeof value.from !== 'string' || typeof value.to !== 'string' || !/^[a-h][1-8]$/.test(value.from) || !/^[a-h][1-8]$/.test(value.to) || (value.promotion !== undefined && !['q', 'r', 'b', 'n'].includes(String(value.promotion)))) return false;
  try { return Boolean(game.move({ from: value.from as Square, to: value.to as Square, promotion: value.promotion as string | undefined })); } catch { return false; }
}
