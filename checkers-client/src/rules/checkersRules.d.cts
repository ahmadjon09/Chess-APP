export type Side = "w" | "b";
export type Piece = "w" | "b" | "W" | "B";
export interface State {
  board: (Piece | null)[];
  turn: Side;
  quiet: number;
  positions: Record<string, number>;
}
export interface Move {
  path: number[];
  captures: number[];
  piece: Piece;
}
export function initialState(): State;
export function legalMoves(state: State): Move[];
export function applyMove(state: State, path: number[]): State;
export function outcome(
  state: State,
): { result: string; reason: string } | null;
export function sideOf(piece: Piece | null): Side | null;
export function other(side: Side): Side;
export function notation(path: number[], capture?: boolean): string;
