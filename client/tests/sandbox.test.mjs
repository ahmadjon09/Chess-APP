import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('sandbox moves either color anywhere without changing real chess rules', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { initialSandbox, moveSandbox } = await vite.ssrLoadModule('/src/utils/sandboxBoard.ts');
    const initial = initialSandbox(); assert.equal(initial.e8.type, 'k');
    const a = moveSandbox(initial, 'a7', 'e1'); assert.deepEqual(a.e1, { type: 'p', color: 'b' }); assert.equal(a.a7, undefined); assert.equal(initial.e1.type, 'k');
    const b = moveSandbox(a, 'a2', 'a8'); assert.deepEqual(b.a8, { type: 'p', color: 'w' });
    assert.equal(moveSandbox(b, 'a3', 'a4'), b); assert.equal(moveSandbox(b, 'a8', 'z9'), b);
    assert.deepEqual(initialSandbox(), initial);
  } finally { await vite.close(); }
});
