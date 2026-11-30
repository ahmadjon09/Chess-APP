import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('recorded board move and capture play independently of classic samples and honor mute', async () => {
  const fetched = [], played = [];
  class Context {
    state = 'running'; currentTime = 0; destination = {};
    decodeAudioData = async data => ({ id: new TextDecoder().decode(data) });
    createBufferSource() { return { connect() { return this; }, start() { played.push(this.buffer.id); } }; }
    createGain() { return { gain: { value: 0 }, connect() { return this; } }; }
  }
  globalThis.window = { AudioContext: Context, addEventListener() {}, removeEventListener() {} };
  globalThis.fetch = async url => { fetched.push(url); return { ok: true, arrayBuffer: async () => new TextEncoder().encode(url).buffer }; };
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { soundEngine } = await vite.ssrLoadModule('/src/utils/sound.ts');
    soundEngine.moveTheme = 'real-board';
    await soundEngine.preview('move-self'); await soundEngine.preview('capture');
    assert.ok(played.includes('/sounds/real-board/board-move.wav')); assert.ok(played.includes('/sounds/real-board/board-capture.wav'));
    soundEngine.moveTheme = 'classic'; await soundEngine.preview('move-self');
    assert.ok(played.includes('/sounds/move-self.wav'));
    const count = played.length; soundEngine.enabled = false; await soundEngine.preview('move-self'); soundEngine.play('capture'); assert.equal(played.length, count);
    assert.ok(fetched.includes('/sounds/real-board/board-move.wav'));
  } finally { await vite.close(); delete globalThis.window; }
});
