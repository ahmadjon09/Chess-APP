import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { LiveGameState, LiveGameSummary } from '../types';
import { API_BASE, getAccessToken } from '../utils/api';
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

function getGuestId(): string {
  try {
    let id = localStorage.getItem('farzin_guest_id');
    if (!id) {
      id = `g_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('farzin_guest_id', id);
    }
    return id;
  } catch {
    return 'g_anon';
  }
}

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { isOnline, t } = useSettings();
  const { pushToast } = useToast();

  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [liveGames, setLiveGames] = useState<LiveGameSummary[]>([]);
  const [searchingTc, setSearchingTc] = useState<string | null>(null);
  const [matchedGame, setMatchedGame] = useState<LiveGameState | null>(null);

  useEffect(() => {
    if (!isOnline) {
      socketRef.current?.disconnect();
      setConnected(false);
      return;
    }
    const token = getAccessToken();
    const s = io(API_BASE || window.location.origin, {
      auth: {
        token: token || undefined,
        guestId: getGuestId(),
        guestName: user?.displayName || t.status.guest,
      },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 6000,
    });
    socketRef.current = s;

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('lobby:live_games', (games: LiveGameSummary[]) => {
      setLiveGames(Array.isArray(games) ? games : []);
    });
    s.on('match:found', ({ game }: { gameId: string; game: LiveGameState }) => {
      setSearchingTc(null);
      setMatchedGame(game);
    });
    s.on('matchmaking:waiting', ({ timeControl }: { timeControl: string }) => {
      setSearchingTc(timeControl);
    });
    s.on('matchmaking:left', () => setSearchingTc(null));
    s.on('error:toast', ({ code }: { code: string }) => {
      if (code === 'LOGIN_REQUIRED_FOR_RATED') {
        setSearchingTc(null);
        pushToast(t.playModal.loginNeededRated, 'error');
      } else {
        pushToast(code, 'error');
      }
    });

    return () => {
      s.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [isOnline, user?.id, pushToast, t.playModal.loginNeededRated, t.status.guest]);

  return (
    <SocketContext.Provider
      value={{
        socket: socketRef.current,
        connected,
        liveGames,
        searchingTc,
        matchedGame,
        clearMatchedGame: () => setMatchedGame(null),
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
