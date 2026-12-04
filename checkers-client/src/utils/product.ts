/** This standalone client uses the same server as FARZIN Chess. */
export const IS_CHECKERS = import.meta.env.VITE_GAME === "checkers";
export const CHESS_URL = import.meta.env.VITE_CHESS_URL || "";
export const CHECKERS_URL = import.meta.env.VITE_CHECKERS_URL || "";
