import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { Chess } from 'chess.js';

test('peer moves require correct side, order and chess legality', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { applyPeerMove } = await vite.ssrLoadModule('/src/utils/localMove.ts');
    const game = new Chess();
    const e4 = { from: 'e2', to: 'e4', ply: 1 };
    assert.equal(applyPeerMove(game, 'b', e4), false);
    assert.equal(applyPeerMove(game, 'w', { ...e4, ply: 2 }), false);
    assert.equal(applyPeerMove(game, 'w', { ...e4, to: 'e5' }), false);
    assert.equal(game.history().length, 0);
    assert.equal(applyPeerMove(game, 'w', e4), true);
    assert.equal(applyPeerMove(game, 'w', e4), false);
    assert.equal(applyPeerMove(game, 'b', { from: 'e7', to: 'e5', ply: 2 }), true);
  } finally { await vite.close(); }
});
