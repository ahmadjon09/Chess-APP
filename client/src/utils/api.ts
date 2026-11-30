// Development uses Vite's same-origin proxy; production can override the API
// origin at build time, and otherwise retains the existing Space deployment.
export const API_BASE = import.meta.env?.VITE_API_BASE ?? (import.meta.env?.DEV ? '' : 'https://johny7d-chessapp.hf.space');

// Short-lived Access Token stays strictly in JS memory (XSS-hardened).
let memoryAccessToken: string | null = null;
// Hybrid refresh token stored across localStorage so reopened PWAs & Safari ITP keep login offline and across restarts.
const HYBRID_RT_KEY = 'farzin_rt_hybrid_v1';

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function setAccessToken(token: string | null) {
  memoryAccessToken = token;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('farzin:access-token-changed'));
  }
}

/** Only publicly readable, non-live GET data can be persisted offline. */
export function isPublicSnapshotPath(path: string): boolean {
  const url = new URL(path, 'https://offline.invalid');
  if (url.origin !== 'https://offline.invalid') return false;
  if (url.pathname === '/api/leaderboard') return ['weekly', 'monthly', 'alltime'].includes(url.searchParams.get('period') || '');
  if (url.pathname === '/api/shop') return !url.search;
  if (url.pathname === '/api/players') return !url.searchParams.get('q');
  return false;
}
/** Shared SWR fetcher. Failed authentication and server errors never fall back
 * to cached data. Public snapshots are stale read-only data, not game state. */
export async function apiSWRFetcher<T = unknown>(key: string | readonly unknown[]): Promise<T> {
  const path = Array.isArray(key) ? key[0] : key;
  if (typeof path !== 'string') throw new Error('INVALID_API_CACHE_KEY');
  if (!isPublicSnapshotPath(path)) return apiFetch<T>(path);
  const { getPublicSnapshot, setPublicSnapshot } = await import('./offlineDb');
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline) {
    const saved = await getPublicSnapshot<T>(path);
    if (saved !== null) return saved;
  }
  try {
    const value = await apiFetch<T>(path);
    void setPublicSnapshot(path, value);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('farzin:fresh-snapshot', { detail: path }));
    return value;
  } catch (error) {
    if (!(error instanceof Error) || !('status' in error)) {
      const saved = await getPublicSnapshot<T>(path);
      if (saved !== null) {
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('farzin:cached-snapshot', { detail: path }));
        return saved;
      }
    }
    throw error;
  }
}

export function setHybridRefreshToken(token: string | null) {
  try {
    if (token) localStorage.setItem(HYBRID_RT_KEY, token);
    else localStorage.removeItem(HYBRID_RT_KEY);
  } catch {
    // ignore private browsing restrictions
  }
}

export function getHybridRefreshToken(): string | null {
  try {
    return localStorage.getItem(HYBRID_RT_KEY);
  } catch {
    return null;
  }
}

export function resolveAssetUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;
  if (url.startsWith('/api/')) return `${API_BASE}${url}`;
  return url;
}

let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  if (refreshPromise) return refreshPromise;
  const hybridRt = getHybridRefreshToken();
  if (!hybridRt) return null;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: hybridRt }),
      });
      if (res.status === 401 || res.status === 403) {
        setAccessToken(null);
        setHybridRefreshToken(null);
        return null;
      }
      if (!res.ok) {
        // Server temporary 5xx should not destroy offline session cache
        return null;
      }
      const data = await res.json();
      setAccessToken(data.accessToken || null);
      if (data.refreshToken) setHybridRefreshToken(data.refreshToken);
      return data.accessToken || null;
    } catch {
      // Network error / offline -> preserve hybrid refresh token cleanly
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const { skipAuth, headers, ...rest } = options;
  const buildHeaders = (token: string | null): HeadersInit => {
    const h: Record<string, string> = {
      ...(headers as Record<string, string>),
    };
    if (!(rest.body instanceof FormData) && !h['Content-Type']) {
      h['Content-Type'] = 'application/json';
    }
    if (!skipAuth && token) {
      h['Authorization'] = `Bearer ${token}`;
    }
    return h;
  };

  let res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    credentials: 'omit',
    headers: buildHeaders(memoryAccessToken),
  });

  if (res.status === 401 && !skipAuth) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      res = await fetch(`${API_BASE}${path}`, {
        ...rest,
        credentials: 'omit',
        headers: buildHeaders(nextToken),
      });
    }
  }

  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }

  if (!res.ok) {
    const err = new Error(json?.error || json?.message || `HTTP_${res.status}`) as Error & {
      status?: number;
      payload?: unknown;
    };
    err.status = res.status;
    err.payload = json;
    throw err;
  }

  return json as T;
}
