import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Language, UserProfile } from '../types';
import {
  apiFetch,
  getHybridRefreshToken,
  refreshAccessToken,
  setAccessToken,
  setHybridRefreshToken,
} from '../utils/api';
import {
  cacheImageAssets,
  getOfflineCache,
  setOfflineCache,
} from '../utils/offlineDb';

const CACHED_USER_LS_KEY = 'farzin_cached_user_v1';

function readCachedUserSync(): UserProfile | null {
  try {
    const raw = localStorage.getItem(CACHED_USER_LS_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

function writeCachedUserSync(u: UserProfile | null) {
  try {
    if (u) localStorage.setItem(CACHED_USER_LS_KEY, JSON.stringify(u));
    else localStorage.removeItem(CACHED_USER_LS_KEY);
  } catch {
    // ignore quota errors
  }
}

interface AuthResponse {
  accessToken: string;
  refreshToken?: string;
  user: UserProfile;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<UserProfile>;
  register: (data: {
    username: string;
    email: string;
    password: string;
    displayName?: string;
    preferredLang?: Language;
    country: string;
  }) => Promise<UserProfile>;
  applySession: (session: AuthResponse) => UserProfile;
  loginWithGoogle: (credential: string, preferredLang?: Language, country?: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setUserState: (u: UserProfile | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {

  // Immediately hydrate synchronously from localStorage so offline restarts keep the user signed in
  const [user, setUser] = useState<UserProfile | null>(readCachedUserSync);
  const [loading, setLoading] = useState(true);

  const persistUser = useCallback((u: UserProfile | null) => {
    setUser(u);
    writeCachedUserSync(u);
    setOfflineCache('cached_user_profile', u);
    if (u) {
      cacheImageAssets([
        u.avatarUrl,
        u.equippedAvatar?.imageUrl,
        u.equippedBackground?.imageUrl,
        u.equippedFrame?.imageUrl,
        u.equippedEffect?.imageUrl,
        ...(u.ownedItems || []).map((item) => item.imageUrl),
      ]);
    }
  }, []);

  const applySession = useCallback(
    (res: AuthResponse) => {
      setAccessToken(res.accessToken);
      if (res.refreshToken) setHybridRefreshToken(res.refreshToken);
      persistUser(res.user);
      return res.user;
    },
    [persistUser]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!navigator.onLine) {
          const cached = readCachedUserSync() || (await getOfflineCache<UserProfile>('cached_user_profile'));
          if (active && cached) persistUser(cached);
          return;
        }
        const token = await refreshAccessToken();
        if (token) {
          const me = await apiFetch<{ user: UserProfile }>('/api/auth/me');
          if (active) {
            persistUser(me.user);
          }
        } else {
          // If refresh token was explicitly cleared on 401/403 while online, sign out; if offline/network error, keep cache!
          const cached = readCachedUserSync();
          if (active && !navigator.onLine && cached) persistUser(cached);
          else if (active && navigator.onLine) {
            // Only clear if localStorage hybrid token was wiped by an explicit 401
            const stillHasHybrid = Boolean(localStorage.getItem('farzin_rt_hybrid_v1'));
            if (!stillHasHybrid && cached) persistUser(null);
          }
        }
      } catch (err: any) {
        const cached = readCachedUserSync() || (await getOfflineCache<UserProfile>('cached_user_profile'));
        if (active && cached && (!navigator.onLine || !err?.status)) {
          persistUser(cached);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [persistUser]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const res = await apiFetch<AuthResponse>('/api/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ identifier, password }),
      });
      return applySession(res);
    },
    [applySession]
  );

  const register = useCallback(
    async (data: {
      username: string;
      email: string;
      password: string;
      displayName?: string;
      preferredLang?: Language;
      country: string;
    }) => {
      const res = await apiFetch<AuthResponse>('/api/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify(data),
      });
      return applySession(res);
    },
    [applySession]
  );

  const loginWithGoogle = useCallback(
    async (credential: string, preferredLang?: Language, country?: string) => {
      const res = await apiFetch<AuthResponse>('/api/auth/google', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ credential, preferredLang, country }),
      });
      return applySession(res);
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    try {
      const refreshToken = getHybridRefreshToken();
      await apiFetch('/api/auth/logout', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      });
    } catch {
      // ignore offline logout errors
    }
    setAccessToken(null);
    setHybridRefreshToken(null);
    persistUser(null);
  }, [persistUser]);

  const refreshProfile = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const me = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      persistUser(me.user);
    } catch {
      // keep cached profile
    }
  }, [persistUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        loginWithGoogle,
        logout,
        applySession,
        refreshProfile,
        setUserState: persistUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
