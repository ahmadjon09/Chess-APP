import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { LiveGameState, LiveGameSummary } from '../types';
import { API_BASE, getAccessToken } from '../utils/api';
import { getActiveOnlineGameId, setActiveOnlineGameId } from '../utils/onlineGameSession';
import { useAuth } from './AuthContext';
import { useSettings } from './SettingsContext';
import { useToast } from './ToastContext';

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  liveGames: LiveGameSummary[];
  searchingTc: string | null;
  matchedGame: LiveGameState | null;
  clearMatchedGame: () => void;
  setSearchingTc: (tc: string | null) => void;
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
  const { isOnline, t } = useSettings();
  const { pushToast } = useToast();

  const socketRef = useRef<Socket | null>(null);
  const stringsRef = useRef({ guest: t.status.guest, loginNeeded: t.playModal.loginNeededRated });
  stringsRef.current = { guest: t.status.guest, loginNeeded: t.playModal.loginNeededRated };

  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [liveGames, setLiveGames] = useState<LiveGameSummary[]>([]);
  const [searchingTc, setSearchingTc] = useState<string | null>(null);
  const [matchedGame, setMatchedGame] = useState<LiveGameState | null>(null);

  const clearMatchedGame = useCallback(() => setMatchedGame(null), []);

  useEffect(() => {
    if (!isOnline || authLoading) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocket(null);
      setConnected(false);
      return;
    }

    const s = io(API_BASE || window.location.origin, {
      auth: (callback) => {
        callback({
          token: getAccessToken() || undefined,
          guestId: getGuestId(),
          guestName: stringsRef.current.guest,
        });
      },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 6000,
    });
    socketRef.current = s;
    setSocket(s);

    const announceResume = () => {
      setConnected(true);
      s.emit('game:resume', { gameId: getActiveOnlineGameId() });
    };
    const handleDisconnect = () => setConnected(false);
    const handleMatchFound = ({ game }: { gameId: string; game: LiveGameState }) => {
      if (!game) return;
      setSearchingTc(null);
      setActiveOnlineGameId(game.id);
      setMatchedGame(game);
    };
    const handleResumeFound = ({ game }: { game: LiveGameState }) => {
      if (!game) return;
      setSearchingTc(null);
      setActiveOnlineGameId(game.id);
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
    s.on('match:found', handleMatchFound);
    s.on('game:resume_found', handleResumeFound);
    s.on('game:resume_none', () => setActiveOnlineGameId(null));
    s.on('auth:socket_ok', () => {
      s.emit('game:resume', { gameId: getActiveOnlineGameId() });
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

    window.addEventListener('farzin:access-token-changed', handleTokenRefresh);

    return () => {
      window.removeEventListener('farzin:access-token-changed', handleTokenRefresh);
      s.disconnect();
      if (socketRef.current === s) socketRef.current = null;
      setSocket((current) => (current === s ? null : current));
      setConnected(false);
    };
  }, [isOnline, authLoading, user?.id, pushToast]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        liveGames,
        searchingTc,
        matchedGame,
        clearMatchedGame,
        setSearchingTc,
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
