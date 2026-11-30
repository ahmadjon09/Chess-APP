import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { Chess } from 'chess.js';

test('bot game resumes without network and charges elapsed time to the active side', async () => {
  const data = new Map();
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: k => data.get(k) || null, setItem: (k, v) => data.set(k, v) };
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { saveBotSnapshot, loadBotSnapshot } = await vite.ssrLoadModule('/src/utils/botSession.ts');
    const game = new Chess(); game.move('e4');
    const snapshot = { id: 'one', pgn: game.pgn(), clocks: { w: 295000, b: 300000 }, savedAt: 1000, side: 'w', level: 3, tc: '5+0', result: null };
    saveBotSnapshot(snapshot);
    const restored = loadBotSnapshot('one', 'w', 3, '5+0', 6000);
    assert.equal(restored.game.fen(), game.fen()); assert.deepEqual(restored.clocks, { w: 295000, b: 295000 });
    assert.equal(loadBotSnapshot('other', 'w', 3, '5+0', 6000), null);
    const expired = loadBotSnapshot('one', 'w', 3, '5+0', 400000);
    assert.equal(expired.result.reason, 'timeout'); assert.equal(expired.result.result, '1-0');
    saveBotSnapshot({ ...snapshot, tc: 'untimed' });
    assert.equal(loadBotSnapshot('one', 'w', 3, 'untimed', 400000).clocks.b, 300000);
  } finally { await vite.close(); globalThis.localStorage = previous; }
});
