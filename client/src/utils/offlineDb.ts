import { resolveAssetUrl } from './api';

export interface OfflineGameRecord {
  id: string;
  userId?: string | null;
  mode: 'bot' | 'p2p' | 'ble' | 'passplay';
  whiteName: string;
  blackName: string;
  userColor: 'w' | 'b';
  userOutcome: 'win' | 'draw' | 'loss';
  result: string;
  termination: string;
  pgn: string;
  fen: string;
  moveCount: number;
  endedAt: string;
  synced?: boolean;
}

const DB_NAME = 'farzin_chess_offline_db';
const DB_VERSION = 2;
const IMAGE_CACHE_NAME = 'farzin-images-v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('offline_games')) {
        db.createObjectStore('offline_games', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('kv_cache')) {
        db.createObjectStore('kv_cache', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineGame(record: OfflineGameRecord) {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('offline_games', 'readwrite');
      tx.objectStore('offline_games').put({ synced: false, ...record });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('farzin:offline-game-saved'));
    }
  } catch {
    // ignore storage quota errors
  }
}

export async function listOfflineGames(limit = 30): Promise<OfflineGameRecord[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction('offline_games', 'readonly');
      const req = tx.objectStore('offline_games').getAll();
      req.onsuccess = () => {
        const list = ((req.result || []) as OfflineGameRecord[]).sort(
          (a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime()
        );
        resolve(list.slice(0, limit));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function listUnsyncedOfflineGames(): Promise<OfflineGameRecord[]> {
  try {
    const all = await listOfflineGames(200);
    return all.filter((g) => !g.synced);
  } catch {
    return [];
  }
}

export async function markOfflineGamesSynced(ids: string[]) {
  if (!ids.length) return;
  try {
    const idSet = new Set(ids);
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction('offline_games', 'readwrite');
      const store = tx.objectStore('offline_games');
      const req = store.getAll();
      req.onsuccess = () => {
        for (const rec of (req.result || []) as OfflineGameRecord[]) {
          if (idSet.has(rec.id)) {
            store.put({ ...rec, synced: true });
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function setOfflineCache<T>(key: string, value: T) {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction('kv_cache', 'readwrite');
      tx.objectStore('kv_cache').put({ key, value, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // noop
  }
}

export async function getOfflineCache<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction('kv_cache', 'readonly');
      const req = tx.objectStore('kv_cache').get(key);
      req.onsuccess = () => resolve(req.result?.value ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Pre-warms Cache Storage ('farzin-images-v1') for user avatars, uploaded assets,
 * and shop frame PNGs so all profile and leaderboard imagery renders cleanly offline.
 */
export async function cacheImageAssets(rawUrls: Array<string | null | undefined>) {
  if (typeof window === 'undefined' || !('caches' in window) || !navigator.onLine) return;
  const resolved = Array.from(
    new Set(
      rawUrls
        .flatMap((u) => {
          if (!u || !/\/avatars\/[0-9a-f-]{36}\/original\.webp$/i.test(u)) return [u];
          return [u.replace(/original\.webp$/, 'thumb.webp'), u.replace(/original\.webp$/, 'medium.webp')];
        })
        .map((u) => resolveAssetUrl(u))
        .filter((u): u is string => Boolean(u && !u.startsWith('data:')))
    )
  );
  if (resolved.length === 0) return;

  try {
    const cache = await caches.open(IMAGE_CACHE_NAME);
    // Limit simultaneous image fetches on low-power devices.
    for (let offset = 0; offset < resolved.length; offset += 4) {
      if (!navigator.onLine) break;
      await Promise.all(resolved.slice(offset, offset + 4).map(async (url) => {
        try {
          const existing = await cache.match(url);
          if (existing) return;
          const isExternal = !new URL(url, window.location.origin).href.startsWith(window.location.origin + '/');
          const req = new Request(url, { mode: isExternal ? 'no-cors' : 'cors' });
          const res = await fetch(req);
          if (res.ok || res.type === 'opaque') await cache.put(url, res);
        } catch { /* Individual remote images can be unavailable offline. */ }
      }));
    }
  } catch {
    // ignore storage limits
  }
}

// Public, read-only snapshots only. Keep the cache bounded; never persist tokens,
// private user endpoints, or live game state here.
const PUBLIC_PREFIX = 'public_snapshot:';
export async function getPublicSnapshot<T>(path: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction('kv_cache', 'readonly');
      const request = tx.objectStore('kv_cache').get(PUBLIC_PREFIX + path);
      request.onsuccess = () => {
        const row = request.result;
        resolve(row && Number.isFinite(row.updatedAt) && Date.now() - row.updatedAt <= 7 * 24 * 60 * 60 * 1000 ? row.value : null);
      };
      request.onerror = () => resolve(null);
    });
  } catch { return null; }
}
export async function setPublicSnapshot<T>(path: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction('kv_cache', 'readwrite');
      const store = tx.objectStore('kv_cache');
      store.put({ key: PUBLIC_PREFIX + path, value, updatedAt: Date.now() });
      const all = store.getAll();
      all.onsuccess = () => {
        const entries = (all.result || []).filter((entry) => typeof entry.key === 'string' && entry.key.startsWith(PUBLIC_PREFIX));
        entries.sort((a, b) => b.updatedAt - a.updatedAt);
        for (const entry of entries.slice(64)) store.delete(entry.key);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch { /* Storage may be unavailable or full. */ }
}
