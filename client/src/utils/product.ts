/** Each client is independently built; only shared services/assets are reused. */
export const IS_CHECKERS = import.meta.env.VITE_GAME === "checkers";
export const CHESS_URL = import.meta.env.VITE_CHESS_URL || "";
export const CHECKERS_URL = import.meta.env.VITE_CHECKERS_URL || "";
