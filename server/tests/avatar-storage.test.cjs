'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { createAvatarVariants, createAvatarStorage } = require('../avatarStorage');

test('creates bounded webp avatar sizes', async () => {
  const image = await sharp({ create: { width: 600, height: 600, channels: 3, background: 'red' } }).png().toBuffer();
  const variants = await createAvatarVariants(image);
  for (const [name, size] of [['thumb', 96], ['medium', 256], ['original', 512]]) {
    const metadata = await sharp(variants[name]).metadata();
    assert.equal(metadata.format, 'webp');
    assert.equal(metadata.width, size);
    assert.equal(metadata.height, size);
  }
});
test('requires complete storage settings', () => {
  assert.equal(createAvatarStorage({}), null);
  assert.throws(() => createAvatarStorage({ S3_ENDPOINT: 'https://example.test' }), /configured together/);
});
