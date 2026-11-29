import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

async function bundleModule(entryPoint) {
  const bundle = await build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
  });
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
}

const p2p = await bundleModule('src/utils/p2pWebRtc.ts');
const bluetooth = await bundleModule('src/utils/bluetoothP2p.ts');

const profile = {
  username: 'peer_one',
  displayName: 'Peer One',
  avatarUrl: 'https://cdn.example.test/avatar.gif',
  rating: 1420,
  equippedAvatar: { id: 'avatar-1', type: 'avatar', imageUrl: 'https://cdn.example.test/shop.gif' },
  equippedFrame: { id: 'frame-1', type: 'frame', imageUrl: 'https://cdn.example.test/frame.png' },
  equippedEffect: { id: 'effect-1', type: 'effect', cssClass: 'rainbow' },
};

test('WebRTC P2P transports avatar, frame, and effect profile metadata', () => {
  const bridge = new p2p.LocalP2PBridge();
  let packet = '';
  bridge.dc = {
    readyState: 'open',
    send(value) { packet = value; },
  };

  bridge.send({ type: 'profile', payload: profile });
  assert.deepEqual(JSON.parse(packet), { type: 'profile', payload: profile });
  bridge.close();
});

test('Bluetooth transports profile metadata across 20-byte writes', async () => {
  const bridge = bluetooth.activeBluetoothP2P;
  bridge.close();
  const writes = [];
  bridge.writeChar = {
    properties: { writeWithoutResponse: false },
    async writeValue(value) { writes.push(Buffer.from(value)); },
  };

  await bridge.send({ type: 'profile', payload: profile });
  const packet = Buffer.concat(writes).toString('utf8');
  assert.ok(writes.length > 1, 'profile packet should be split into BLE-sized writes');
  assert.ok(writes.every((write) => write.length <= 20));
  assert.deepEqual(JSON.parse(packet.trim()), { type: 'profile', payload: profile });
  bridge.close();
});
