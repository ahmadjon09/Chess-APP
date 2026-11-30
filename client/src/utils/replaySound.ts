import type { ChessSoundKind } from './sound';

/** A single step forwards has one sound; rewinds, resets and scrubbing stay quiet. */
export function replayStepSound(previous: number, next: number, move?: { san: string; flags: string; captured?: string; promotion?: string }): ChessSoundKind | null {
  if (next !== previous + 1 || !move) return null;
  if (/[+#]/.test(move.san)) return 'move-check';
  if (move.promotion) return 'promote';
  if (move.flags.includes('k') || move.flags.includes('q')) return 'castle';
  if (move.captured) return 'capture';
  return next % 2 ? 'move-self' : 'move-opponent';
}
