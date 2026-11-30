import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { createServer } from 'vite';

test('replay sounds follow forward moves and stay silent for resets or scrubbing', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { replayStepSound } = await vite.ssrLoadModule('/src/utils/replaySound.ts');
    const chess = new Chess();
    const a = chess.move('e4'), b = chess.move('d5'), capture = chess.move('exd5');
    assert.equal(replayStepSound(0, 1, a), 'move-self'); assert.equal(replayStepSound(1, 2, b), 'move-opponent'); assert.equal(replayStepSound(2, 3, capture), 'capture');
    assert.equal(replayStepSound(3, 2, capture), null); assert.equal(replayStepSound(0, 3, capture), null); assert.equal(replayStepSound(0, 0, a), null);
    assert.equal(replayStepSound(3, 4, { san: 'O-O', flags: 'k' }), 'castle');
    assert.equal(replayStepSound(3, 4, { san: 'e8=Q', flags: 'p', promotion: 'q' }), 'promote');
    assert.equal(replayStepSound(3, 4, { san: 'Qh5+', flags: 'n' }), 'move-check');
  } finally { await vite.close(); }
});
