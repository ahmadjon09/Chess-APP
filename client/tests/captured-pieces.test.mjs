import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('captured pieces are derived from moves, including en passant and historical ply', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { capturedPieces } = await vite.ssrLoadModule('/src/utils/capturedPieces.ts');
    const moves = ['e4', 'a6', 'e5', 'd5', 'exd6'].map(san => ({ san }));
    assert.deepEqual(capturedPieces(moves, 4), { w: [], b: [] });
    assert.deepEqual(capturedPieces(moves), { w: ['p'], b: [] });
  } finally { await vite.close(); }
});
