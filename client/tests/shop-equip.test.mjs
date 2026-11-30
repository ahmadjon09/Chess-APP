import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('equipping updates both identity and item immediately, without mutating previous state', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { withEquippedItem } = await vite.ssrLoadModule('/src/utils/equipShopItem.ts');
    const original = { equippedFrameId: null, equippedFrame: null, coins: 42 };
    const item = { id: 'frame-1', type: 'frame' };
    const next = withEquippedItem(original, item, true);
    assert.equal(next.equippedFrameId, item.id);
    assert.equal(next.equippedFrame, item);
    assert.equal(original.equippedFrame, null);
    assert.equal(next.coins, 42);
    assert.equal(withEquippedItem(next, item, false).equippedFrameId, null);
    for (const type of ['avatar', 'effect', 'background']) {
      const changed = withEquippedItem(original, { id: type, type }, true);
      const key = type[0].toUpperCase() + type.slice(1);
      assert.equal(changed[`equipped${key}Id`], type);
      assert.equal(changed[`equipped${key}`].id, type);
    }
  } finally { await vite.close(); }
});
