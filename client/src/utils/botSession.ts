import { Chess } from 'chess.js';

export type BotResult = { result: '1-0' | '0-1' | '1/2-1/2'; reason: string };
export interface BotSnapshot {
  id: string; pgn: string; clocks: { w: number; b: number }; savedAt: number; result: BotResult | null;
  side: 'w' | 'b'; level: number; tc: string;
}
const KEY = 'farzin_bot_game_v1';
export function loadBotSnapshot(id: string, side: 'w' | 'b', level: number, tc: string, now = Date.now()): { game: Chess; clocks: { w: number; b: number }; result: BotResult | null } | null {
  if (!id) return null;
  try {
    const data: BotSnapshot = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!data || data.id !== id || data.side !== side || data.level !== level || data.tc !== tc || typeof data.pgn !== 'string' || data.pgn.length > 100000 || !Number.isFinite(data.savedAt) || !Number.isFinite(data.clocks?.w) || !Number.isFinite(data.clocks?.b)) return null;
    const game = new Chess(); if (data.pgn) game.loadPgn(data.pgn);
    const clocks = { w: Math.max(0, data.clocks.w), b: Math.max(0, data.clocks.b) };
    let result = data.result;
    if (!result && tc !== 'untimed') {
      const turn = game.turn(); clocks[turn] = Math.max(0, clocks[turn] - Math.max(0, now - data.savedAt));
      if (!clocks[turn]) result = { result: turn === 'w' ? '0-1' : '1-0', reason: 'timeout' };
    }
    return { game, clocks, result };
  } catch { return null; }
}
export function saveBotSnapshot(snapshot: BotSnapshot): void { try { localStorage.setItem(KEY, JSON.stringify(snapshot)); } catch { /* storage may be disabled */ } }
