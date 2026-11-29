import type { PieceSymbol } from 'chess.js';

// The UI and worker share a single message contract.
export interface BotRequest {
  requestId: number;
  fen: string;
  level: number;
}

export interface BotMove {
  from: string;
  to: string;
  promotion?: PieceSymbol;
  evalCp: number;
}

export interface BotResponse {
  requestId: number;
  result: BotMove | null;
  error?: string;
}

export function isCurrentBotResponse(
  pending: { id: number; fen: string } | null,
  response: BotResponse,
  currentFen: string,
): boolean {
  return pending !== null && response.requestId === pending.id && currentFen === pending.fen;
}
