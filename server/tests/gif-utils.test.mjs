import test from 'node:test';
import assert from 'node:assert/strict';
import gifUtils from '../gifUtils.js';

const { countGifFrames } = gifUtils;

function makeGif(frameCount, { trailer = true } = {}) {
  const parts = [
    Buffer.from('GIF89a', 'ascii'),
    // 150x150 logical screen with a two-color global palette.
    Buffer.from([0x96, 0x00, 0x96, 0x00, 0x80, 0x00, 0x00]),
    Buffer.from([0x00, 0x00, 0x00, 0xff, 0xff, 0xff]),
  ];

  for (let index = 0; index < frameCount; index += 1) {
    parts.push(
      // Graphic Control Extension with a short frame delay.
      Buffer.from([0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00]),
      // 1x1 image descriptor and its small LZW data block.
      Buffer.from([0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]),
      Buffer.from([0x02, 0x02, 0x44, 0x01, 0x00])
    );
  }
  if (trailer) parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

test('counts complete animated GIF image frames', () => {
  assert.equal(countGifFrames(makeGif(2)), 2);
  assert.equal(countGifFrames(makeGif(4)), 4);
});

test('does not treat static or truncated GIFs as animated', () => {
  assert.equal(countGifFrames(makeGif(1)), 1);
  assert.equal(countGifFrames(makeGif(2, { trailer: false })), 0);
  assert.equal(countGifFrames(Buffer.from('not a GIF')), 0);
});

test('requires complete image data blocks before counting a frame', () => {
  const malformed = Buffer.concat([
    makeGif(1).subarray(0, makeGif(1).length - 6),
    Buffer.from([0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x3b]),
  ]);
  assert.equal(countGifFrames(malformed), 0);
});
