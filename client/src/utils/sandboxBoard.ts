import { Chess, type Square, type PieceSymbol, type Color } from 'chess.js';
export type SandboxBoard = Partial<Record<Square, { type: PieceSymbol; color: Color }>>;
export function initialSandbox(): SandboxBoard {
  const board: SandboxBoard = {};
  for (const row of new Chess().board()) for (const piece of row) if (piece) board[piece.square] = { type: piece.type, color: piece.color };
  return board;
}
export function moveSandbox(board: SandboxBoard, from: string, to: string): SandboxBoard {
  if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to) || from === to || !board[from as Square]) return board;
  const next = { ...board, [to]: board[from as Square] };
  delete next[from as Square];
  return next;
}
