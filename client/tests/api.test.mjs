import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Bundle the actual browser API module, then simulate the Spaces edge that
// does not allow credentialed cross-origin requests.
test('API uses token auth without cross-origin cookies and rotates refresh tokens', async () => {
  const code = await build({ entryPoints: ['src/utils/api.ts'], bundle: true, write: false, format: 'esm', platform: 'browser' });
  const api = await import(`data:text/javascript;base64,${Buffer.from(code.outputFiles[0].text).toString('base64')}`);
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  const storage = new Map();
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options });
    assert.equal(options.credentials, 'omit');
    if (url.endsWith('/api/auth/refresh')) {
      assert.deepEqual(JSON.parse(options.body), { refreshToken: 'old-refresh' });
      return Response.json({ accessToken: 'new-access', refreshToken: 'new-refresh' });
    }
    if (url.endsWith('/api/auth/me')) {
      if (options.headers.Authorization === 'Bearer new-access') return Response.json({ user: { id: 'u' } });
      return Response.json({ error: 'EXPIRED' }, { status: 401 });
    }
    return Response.json({ ok: true });
  };

  api.setHybridRefreshToken('old-refresh');
  api.setAccessToken('expired');
  assert.deepEqual(await api.apiFetch('/api/auth/me'), { user: { id: 'u' } });
  assert.equal(api.getHybridRefreshToken(), 'new-refresh');
  assert.equal(calls.length, 3);
  assert.equal(calls[0].headers.Authorization, 'Bearer expired');
  assert.equal(calls[2].headers.Authorization, 'Bearer new-access');
  api.setHybridRefreshToken(null);
  assert.equal(await api.refreshAccessToken(), null);
  assert.equal(calls.length, 3);
});
