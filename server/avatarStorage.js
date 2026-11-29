'use strict';

const crypto = require('node:crypto');
const sharp = require('sharp');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');

// Object storage is opt-in; existing DB/ImgBB URLs remain valid. Use a public
// read-only CDN domain for this bucket, never embed credentials in the URL.
function createAvatarStorage(env = process.env) {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_PUBLIC_BASE_URL } = env;
  const values = [S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_PUBLIC_BASE_URL];
  if (values.every((v) => !v)) return null;
  if (values.some((v) => !v)) throw new Error('All S3 avatar storage settings must be configured together');
  const base = new URL(S3_PUBLIC_BASE_URL);
  if (base.protocol !== 'https:' && base.hostname !== 'localhost' && base.hostname !== '127.0.0.1') throw new Error('S3_PUBLIC_BASE_URL must use HTTPS');
  if (base.username || base.password || base.search || base.hash) throw new Error('Invalid S3_PUBLIC_BASE_URL');
  const client = new S3Client({
    endpoint: S3_ENDPOINT,
    region: env.S3_REGION || 'auto',
    credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
    forcePathStyle: env.S3_FORCE_PATH_STYLE === '1',
  });
  return {
    async uploadAvatar(buffer) {
      const id = crypto.randomUUID();
      const variants = await createAvatarVariants(buffer);
      await Promise.all(Object.entries(variants).map(([name, body]) => client.send(new PutObjectCommand({
        Bucket: S3_BUCKET, Key: `avatars/${id}/${name}.webp`, Body: body,
        ContentType: 'image/webp', CacheControl: 'public, max-age=31536000, immutable',
      }))));
      return { url: `${S3_PUBLIC_BASE_URL.replace(/\/$/, '')}/avatars/${id}/original.webp`, provider: 's3' };
    },
  };
}

async function createAvatarVariants(buffer) {
  const output = {};
  for (const [name, size] of [['thumb', 96], ['medium', 256], ['original', 512]]) {
    output[name] = await sharp(buffer, { limitInputPixels: 32_000_000, failOn: 'error' })
      .rotate().resize(size, size, { fit: 'cover' }).webp({ quality: 82 }).toBuffer();
  }
  return output;
}
module.exports = { createAvatarStorage, createAvatarVariants };
