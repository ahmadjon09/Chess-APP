import React from "react";
import type { State, Move, Side } from "../../../server/checkersRules.cjs";
import { useSettings } from "../context/SettingsContext";
import { BOARD_PALETTES } from "../components/chess/ChessBoard";

export function DraughtsBoard({
  state,
  moves,
  path,
  onSquare,
  orientation = "w",
  last = [],
}: {
  state: State;
  moves: Move[];
  path: number[];
  onSquare: (at: number) => void;
  orientation?: Side;
  last?: number[];
}) {
  const { boardTheme, showCoords } = useSettings();
  const palette = BOARD_PALETTES[boardTheme] || BOARD_PALETTES.emerald;
  const targets = moves
    .filter((m) => path.every((p, i) => m.path[i] === p))
    .map((m) => m.path[path.length]);
  const indices = Array.from({ length: 64 }, (_, i) =>
    orientation === "w" ? i : 63 - i,
  );
  return (
    <div
      role="group"
      aria-label="Russian draughts board"
      className="grid grid-cols-8 aspect-square w-full overflow-hidden rounded-lg shadow-2xl select-none"
    >
      {indices.map((at, display) => {
        const row = Math.floor(at / 8),
          col = at % 8,
          dark = (row + col) % 2 === 1;
        const piece = state.board[at];
        const white = piece?.toLowerCase() === "w";
        const selected = path[0] === at,
          target = path.length > 0 && targets.includes(at);
        const highlighted = last.includes(at) || path.includes(at);
        return (
          <button
            type="button"
            key={at}
            aria-label={`${"abcdefgh"[col]}${8 - row}${piece ? ` ${white ? "white" : "black"} ${piece === piece.toUpperCase() ? "king" : "man"}` : ""}`}
            aria-pressed={selected}
            onClick={() => onSquare(at)}
            className="relative flex items-center justify-center aspect-square focus-visible:z-10 focus-visible:outline focus-visible:outline-4 focus-visible:outline-sky-400"
            style={{
              backgroundColor: highlighted
                ? dark
                  ? palette.lastDark
                  : palette.lastLight
                : dark
                  ? palette.dark
                  : palette.light,
              backgroundImage: dark
                ? palette.darkTexture || palette.texture
                : palette.lightTexture || palette.texture,
            }}
          >
            {piece && (
              <span
                className={`relative z-10 flex h-[78%] w-[78%] items-center justify-center rounded-full border-[4px] shadow-[0_4px_3px_#0008,inset_0_2px_3px_#fff8] ${white ? "border-[#e9dec7] bg-gradient-to-br from-white to-[#c6b797] text-[#77613f]" : "border-[#363431] bg-gradient-to-br from-[#68645e] to-[#171615] text-[#e4ca81]"} ${selected ? "ring-4 ring-[#f3eb61]" : ""}`}
              >
                <span className="flex h-[75%] w-[75%] items-center justify-center rounded-full border-2 border-current/30 text-[clamp(16px,4vw,34px)] font-black">
                  {piece === piece.toUpperCase() ? "♛" : ""}
                </span>
              </span>
            )}
            {target && (
              <span className="absolute z-20 h-1/4 w-1/4 rounded-full bg-black/30 ring-2 ring-white/30" />
            )}
            {showCoords && display >= 56 && (
              <span
                className="absolute bottom-0 right-1 text-[10px] font-bold"
                style={{ color: dark ? palette.coordDark : palette.coordLight }}
              >
                {"abcdefgh"[col]}
              </span>
            )}
            {showCoords && display % 8 === 0 && (
              <span
                className="absolute left-1 top-0 text-[10px] font-bold"
                style={{ color: dark ? palette.coordDark : palette.coordLight }}
              >
                {8 - row}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
