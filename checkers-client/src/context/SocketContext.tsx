import { IS_CHECKERS } from '../utils/product';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { LiveGameState, LiveGameSummary } from '../types';
import { API_BASE, apiFetch, getAccessToken } from '../utils/api';
import { getActiveOnlineGameId, setActiveOnlineGameId } from '../utils/onlineGameSession';
import { useAuth } from './AuthContext';
import { useSettings } from './SettingsContext';
import { useToast } from './ToastContext';

interface CachedMatchEntry {
  game: LiveGameState;
  playerSide?: 'w' | 'b' | null;
}

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  liveGames: LiveGameSummary[];
  searchingTc: string | null;
  matchedGame: LiveGameState | null;
  getCachedMatch: (gameId: string) => CachedMatchEntry | null;
  cacheMatchState: (game: LiveGameState, playerSide?: 'w' | 'b' | null) => void;
  clearMatchedGame: () => void;
  setSearchingTc: (tc: string | null) => void;
  /** Live online map for any user ids the app has asked about. */
  onlineUsers: Record<string, boolean>;
  /** Batch-fetch online state for visible user ids (deduplicated). */
  fetchPresence: (ids: string[]) => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);

let ephemeralGuestId: string | null = null;

function getGuestId(): string {
  try {
    let id = localStorage.getItem('farzin_guest_id');
    if (!id) {
      id = `g_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
      localStorage.setItem('farzin_guest_id', id);
    }
    return id;
  } catch {
    // Use a per-runtime identity if storage is blocked; never share a global guest ID.
    if (!ephemeralGuestId) {
      ephemeralGuestId = `g_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    }
    return ephemeralGuestId;
  }
}

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { isOnline, t, lang } = useSettings();
  const { pushToast } = useToast();

  const socketRef = useRef<Socket | null>(null);
  const cachedMatchesRef = useRef<Map<string, CachedMatchEntry>>(new Map());
  const declined = lang === 'uz' ? 'O‘yin taklifi rad etildi' : lang === 'ru' ? 'Приглашение отклонено' : 'Challenge declined';
  const unavailable = lang === 'uz' ? 'Foydalanuvchi online emas' : lang === 'ru' ? 'Игрок не в сети' : 'Player is offline';
  const stringsRef = useRef({ guest: t.status.guest, loginNeeded: t.playModal.loginNeededRated, declined, unavailable });
  stringsRef.current = { guest: t.status.guest, loginNeeded: t.playModal.loginNeededRated, declined, unavailable };

  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [liveGames, setLiveGames] = useState<LiveGameSummary[]>([]);
  const [searchingTc, setSearchingTc] = useState<string | null>(null);
  const [matchedGame, setMatchedGame] = useState<LiveGameState | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<Record<string, boolean>>({});
  const presenceRequested = useRef<Set<string>>(new Set());

  const fetchPresence = useCallback((ids: string[]) => {
    const fresh = ids.filter((id) => id && !presenceRequested.current.has(id));
    if (!fresh.length) return;
    for (const id of fresh) presenceRequested.current.add(id);
    void apiFetch<{ online: Record<string, boolean> }>(`/api/presence?ids=${encodeURIComponent(fresh.join(','))}`)
      .then((data) => {
        if (data?.online) setOnlineUsers((prev) => ({ ...prev, ...data.online }));
      })
      .catch(() => { for (const id of fresh) presenceRequested.current.delete(id); });
    // Re-check bot presence even though machines have no browser socket.
    window.setTimeout(() => { for (const id of fresh) presenceRequested.current.delete(id); }, 15000);
  }, []);

  const cacheMatchState = useCallback((game: LiveGameState, playerSide?: 'w' | 'b' | null) => {
    const prev = cachedMatchesRef.current.get(game.id);
    cachedMatchesRef.current.set(game.id, {
      game,
      playerSide: playerSide !== undefined ? playerSide : prev?.playerSide,
    });
    if (cachedMatchesRef.current.size > 10) {
      const oldestKey = cachedMatchesRef.current.keys().next().value;
      if (oldestKey) cachedMatchesRef.current.delete(oldestKey);
    }
  }, []);

  const getCachedMatch = useCallback(
    (gameId: string) => cachedMatchesRef.current.get(gameId) || null,
    []
  );

  const clearMatchedGame = useCallback(() => setMatchedGame(null), []);

  useEffect(() => {
    if (!isOnline || authLoading) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocket(null);
      setConnected(false);
      setSearchingTc(null);
      return;
    }

    const s = io(API_BASE || window.location.origin, {
      auth: (callback) => {
        callback({
          token: getAccessToken() || undefined,
          game: IS_CHECKERS ? 'checkers' : 'chess',
          guestId: getGuestId(),
          guestName: stringsRef.current.guest,
        });
      },
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 6000,
    });
    socketRef.current = s;
    setSocket(s);

    const announceResume = () => {
      setConnected(true);
      if (!IS_CHECKERS) s.emit('game:resume', { gameId: getActiveOnlineGameId() });
    };
    const handleDisconnect = () => { setConnected(false); setSearchingTc(null); };
    const handleMatchFound = ({
      game,
      playerSide,
    }: {
      gameId: string;
      game: LiveGameState;
      playerSide?: 'w' | 'b' | null;
    }) => {
      if (!game || IS_CHECKERS) return;
      setSearchingTc(null);
      setActiveOnlineGameId(game.id);
      cacheMatchState(game, playerSide);
      setMatchedGame(game);
    };
    const handleResumeFound = ({
      game,
      playerSide,
    }: {
      game: LiveGameState;
      playerSide?: 'w' | 'b' | null;
    }) => {
      if (!game || IS_CHECKERS) return;
      setSearchingTc(null);
      setActiveOnlineGameId(game.id);
      cacheMatchState(game, playerSide);
      setMatchedGame(game);
    };
    const handleTokenRefresh = () => {
      const token = getAccessToken();
      if (token && s.connected) s.emit('auth:refresh_socket', { token });
    };

    s.on('connect', announceResume);
    s.on('disconnect', handleDisconnect);
    s.on('lobby:live_games', (games: LiveGameSummary[]) => {
      setLiveGames(Array.isArray(games) ? games : []);
    });
    s.on('challenge:declined', () => pushToast(stringsRef.current.declined, 'info'));
    s.on('challenge:unavailable', () => pushToast(stringsRef.current.unavailable, 'error'));
    s.on('match:found', handleMatchFound);
    s.on('game:resume_found', handleResumeFound);
    s.on('game:resume_none', () => { if (!IS_CHECKERS) setActiveOnlineGameId(null); });
    s.on('auth:socket_ok', () => {
      if (!IS_CHECKERS) s.emit('game:resume', { gameId: getActiveOnlineGameId() });
    });
    s.on('matchmaking:waiting', ({ timeControl }: { timeControl: string }) => {
      setSearchingTc(timeControl);
    });
    s.on('matchmaking:left', () => setSearchingTc(null));
    s.on('error:toast', ({ code }: { code: string }) => {
      if (code === 'LOGIN_REQUIRED_FOR_RATED') {
        setSearchingTc(null);
        pushToast(stringsRef.current.loginNeeded, 'error');
      } else {
        pushToast(code, 'error');
      }
    });
    s.on('presence:update', ({ userId, online }: { userId: string; online: boolean }) => {
      if (userId) setOnlineUsers((prev) => ({ ...prev, [userId]: online }));
    });

    window.addEventListener('farzin:access-token-changed', handleTokenRefresh);

    return () => {
      window.removeEventListener('farzin:access-token-changed', handleTokenRefresh);
      s.disconnect();
      if (socketRef.current === s) socketRef.current = null;
      setSocket((current) => (current === s ? null : current));
      setConnected(false);
    };
  }, [isOnline, authLoading, user?.id, pushToast, cacheMatchState]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        liveGames,
        searchingTc,
        matchedGame,
        getCachedMatch,
        cacheMatchState,
        clearMatchedGame,
        setSearchingTc,
        onlineUsers,
        fetchPresence,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside SocketProvider');
  return ctx;
}
