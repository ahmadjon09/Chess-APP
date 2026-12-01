import * as rules from "../../../server/checkersRules.cjs";
import type { State, Move, Side } from "../../../server/checkersRules.cjs";
/** Bounded local search, not an Elo claim. Browser yields before each bot turn. */
export function chooseBotMove(state: State): Move | null {
  const side = state.turn;
  let nodes = 0;
  function evaluate(s: State, me: Side) {
    return s.board.reduce(
      (sum, p, i) =>
        sum +
        (!p
          ? 0
          : (rules.sideOf(p) === me ? 1 : -1) *
            (p === p.toUpperCase()
              ? 330
              : 100 +
                (rules.sideOf(p) === "w"
                  ? 7 - Math.floor(i / 8)
                  : Math.floor(i / 8)) *
                  3)),
      0,
    );
  }
  function search(
    s: State,
    depth: number,
    alpha: number,
    beta: number,
  ): number {
    const moves = rules.legalMoves(s);
    if (!moves.length) return s.turn === side ? -10000 - depth : 10000 + depth;
    if (!depth || ++nodes > 4000) return evaluate(s, side);
    let best = s.turn === side ? -Infinity : Infinity;
    for (const m of moves) {
      const value = search(rules.applyMove(s, m.path), depth - 1, alpha, beta);
      if (s.turn === side) {
        best = Math.max(best, value);
        alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, value);
        beta = Math.min(beta, best);
      }
      if (beta <= alpha || nodes > 4000) break;
    }
    return best;
  }
  let best: Move | null = null,
    value = -Infinity;
  for (const m of rules.legalMoves(state)) {
    const score = search(
      rules.applyMove(state, m.path),
      2,
      -Infinity,
      Infinity,
    );
    if (score > value) {
      value = score;
      best = m;
    }
  }
  return best;
}
