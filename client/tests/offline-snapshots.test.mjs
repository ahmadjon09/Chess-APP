import test from 'node:test';
import assert from 'node:assert/strict';
import { indexedDB } from 'fake-indexeddb';
import { createServer } from 'vite';

test('public snapshots survive offline restart; private and server errors never use them', async () => {
  const saved = { fetch: globalThis.fetch, navigator: globalThis.navigator, indexedDB: globalThis.indexedDB };
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  Object.defineProperty(globalThis, 'indexedDB', { value: indexedDB, configurable: true });
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { apiSWRFetcher, isPublicSnapshotPath } = await vite.ssrLoadModule('/src/utils/api.ts');
    const { getPublicSnapshot } = await vite.ssrLoadModule('/src/utils/offlineDb.ts');
    assert.equal(isPublicSnapshotPath('/api/leaderboard?period=monthly'), true);
    assert.equal(isPublicSnapshotPath('/api/users/me/games'), false);
    assert.equal(isPublicSnapshotPath('/api/friends'), false);
    assert.equal(isPublicSnapshotPath('/api/players/alice'), false); // Contains game history.
    assert.equal(isPublicSnapshotPath('/api/games/history/00000000-0000-0000-0000-000000000001'), false);
    assert.equal(isPublicSnapshotPath('/api/players?q=alice'), false);
    assert.equal(isPublicSnapshotPath('https://evil.example/api/shop'), false);
    const url = '/api/leaderboard?period=monthly';
    globalThis.fetch = async () => new Response(JSON.stringify({ entries: [{ id: 'one', rating: 1400 }] }), { status: 200 });
    assert.equal((await apiSWRFetcher(url)).entries[0].rating, 1400);
    // Wait for the asynchronous IndexedDB write, without mocking the database.
    for (let n = 0; n < 30 && !(await getPublicSnapshot(url)); n++) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(await getPublicSnapshot(url));
    globalThis.navigator.onLine = false;
    globalThis.fetch = async () => { throw new TypeError('offline'); };
    assert.equal((await apiSWRFetcher(url)).entries[0].rating, 1400);
    await assert.rejects(apiSWRFetcher('/api/friends'), /offline/);
    globalThis.navigator.onLine = true;
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'BANNED' }), { status: 403 });
    await assert.rejects(apiSWRFetcher(url), /BANNED/);
    globalThis.fetch = async () => { throw new TypeError('network unavailable'); };
    assert.equal((await apiSWRFetcher(url)).entries[0].rating, 1400);
  } finally {
    await vite.close();
    globalThis.fetch = saved.fetch;
    Object.defineProperty(globalThis, 'navigator', { value: saved.navigator, configurable: true });
    Object.defineProperty(globalThis, 'indexedDB', { value: saved.indexedDB, configurable: true });
  }
});
