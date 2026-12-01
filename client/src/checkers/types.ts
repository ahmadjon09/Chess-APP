import type { ShopItem } from "../types";
import type { State, Side } from "../../../server/checkersRules.cjs";
export interface Player {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  equippedFrame?: ShopItem | null;
  equippedEffect?: ShopItem | null;
  equippedAvatar?: ShopItem | null;
}
export interface DraughtsGame {
  id: string;
  state: State;
  white: Player;
  black: Player;
  status: "active" | "completed" | "aborted";
  result: string | null;
  reason: string | null;
  createdAt: number;
  endedAt: number | null;
  moves: { path: number[]; label: string; state: State }[];
  clocks: Record<Side, number>;
  firstMoveRemainingMs: number | null;
  drawBy: Side | null;
}
