'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MongoAnalysisStore, RETENTION_MS } = require('../mongoAnalysis');

test('analysis store uses end-time based expiration with strict reads', async () => {
  const documents = new Map(); let index;
  const collection = {
    async createIndex(keys, options) { index = { keys, options }; },
    async findOne(query) { const row = documents.get(query._id); return row && row.expiresAt > query.expiresAt.$gt ? row : null; },
    async updateOne(query, update, options) { assert.equal(options.upsert, true); documents.set(query._id, update.$set); },
  };
  const store = new MongoAnalysisStore(collection); await store.init();
  assert.equal(index.options.expireAfterSeconds, 0); assert.deepEqual(index.keys, { expiresAt: 1 });
  const end = new Date('2026-01-01T00:00:00Z'); const result = { engine: 'stockfish' };
  assert.equal(await store.save('game', result, end, end), true);
  assert.deepEqual(await store.get('game', new Date(end.getTime() + RETENTION_MS - 1)), result);
  assert.equal(await store.get('game', new Date(end.getTime() + RETENTION_MS)), null);
  assert.equal(await store.save('old', result, end, new Date(end.getTime() + RETENTION_MS)), false);
  await assert.rejects(store.save('bad', result, 'invalid'));
});
