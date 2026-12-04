const ACTIVE_ONLINE_GAME_KEY = 'farzin_active_online_game_v1';

export function getActiveOnlineGameId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_ONLINE_GAME_KEY);
  } catch {
    return null;
  }
}

export function setActiveOnlineGameId(gameId: string | null): void {
  try {
    if (gameId) localStorage.setItem(ACTIVE_ONLINE_GAME_KEY, gameId);
    else localStorage.removeItem(ACTIVE_ONLINE_GAME_KEY);
  } catch {
    // Storage can be unavailable in private browsing; server-side identity lookup still works.
  }
}
