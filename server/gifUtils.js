'use strict';

/** Count complete image descriptors in a structurally complete GIF file. */
function countGifFrames(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 13) return 0;
  const header = buffer.subarray(0, 6).toString('ascii');
  if (header !== 'GIF87a' && header !== 'GIF89a') return 0;

  const screenPacked = buffer[10];
  let offset = 13;
  if (screenPacked & 0x80) {
    offset += 3 * (2 ** ((screenPacked & 0x07) + 1));
  }
  if (offset > buffer.length) return 0;

  let frames = 0;
  let hasTrailer = false;

  const skipSubBlocks = () => {
    let hasData = false;
    while (offset < buffer.length) {
      const size = buffer[offset++];
      if (size === 0) return { valid: true, hasData };
      hasData = true;
      offset += size;
      if (offset > buffer.length) return { valid: false, hasData };
    }
    return { valid: false, hasData };
  };

  while (offset < buffer.length) {
    const marker = buffer[offset];
    if (marker === 0x3b) {
      hasTrailer = true;
      break;
    }
    if (marker === 0x21) {
      if (offset + 2 > buffer.length) break;
      offset += 2; // Extension introducer and label.
      if (!skipSubBlocks().valid) break;
      continue;
    }
    if (marker !== 0x2c || offset + 10 > buffer.length) break;

    const imagePacked = buffer[offset + 9];
    offset += 10;
    if (imagePacked & 0x80) {
      offset += 3 * (2 ** ((imagePacked & 0x07) + 1));
    }
    if (offset >= buffer.length) break;
    offset += 1; // LZW minimum code size.

    const imageData = skipSubBlocks();
    if (!imageData.valid || !imageData.hasData) break;
    frames += 1;
  }

  // Requiring the trailer prevents truncated or malformed GIFs from being
  // mistaken for animated assets just because they contain two descriptors.
  return hasTrailer ? frames : 0;
}

module.exports = { countGifFrames };
