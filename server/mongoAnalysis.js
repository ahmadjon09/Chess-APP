'use strict';
const { MongoClient } = require('mongodb');
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

class MongoAnalysisStore {
  constructor(collection, client = null) { this.collection = collection; this.client = client; }
  async init() { await this.collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'analysis_expiry' }); }
  async get(id, now = new Date()) {
    const row = await this.collection.findOne({ _id: id, expiresAt: { $gt: now } });
    return row?.result || null;
  }
  async save(id, result, endedAt, now = new Date()) {
    const ended = new Date(endedAt);
    if (!Number.isFinite(ended.getTime())) throw new Error('INVALID_GAME_END_TIME');
    const expiresAt = new Date(ended.getTime() + RETENTION_MS);
    if (expiresAt <= now) return false;
    await this.collection.updateOne({ _id: id }, { $set: { result, endedAt: ended, expiresAt } }, { upsert: true });
    return true;
  }
  async close() { if (this.client) await this.client.close(); }
}
async function connectMongoAnalysis(uri, databaseName) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 5 });
  try {
    await client.connect();
    const store = new MongoAnalysisStore(client.db(databaseName || undefined).collection('game_analysis'), client);
    await store.init();
    return store;
  } catch (err) { await client.close().catch(() => {}); throw err; }
}
module.exports = { MongoAnalysisStore, connectMongoAnalysis, RETENTION_MS };
