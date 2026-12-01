'use strict';

// Direct-message chat persistence for friends.
// Primary store is MongoDB (MONGODB_URI); an in-memory fallback keeps local
// development working without a database. Messages are keyed by a canonical
// conversation id built from the two participant user ids.

function conversationIdFor(a, b) {
  return [String(a), String(b)].sort().join('|');
}

class MemoryChatStore {
  constructor() {
    this.messages = [];
    this.seq = 0;
  }
  async init() {}
  async listConversations(userId, friendIds) {
    const wanted = new Set(friendIds.map((id) => conversationIdFor(userId, id)));
    const lastByConv = new Map();
    const unreadByConv = new Map();
    for (const m of this.messages) {
      if (!wanted.has(m.conversation)) continue;
      const prev = lastByConv.get(m.conversation);
      if (!prev || m.ts > prev.ts || (m.ts === prev.ts && m.seq > prev.seq)) lastByConv.set(m.conversation, m);
      if (m.to === userId && !m.read) unreadByConv.set(m.conversation, (unreadByConv.get(m.conversation) || 0) + 1);
    }
    return { lastByConv, unreadByConv };
  }
  async getMessages(conversation, beforeTs = null, limit = 30) {
    let rows = this.messages.filter((m) => m.conversation === conversation);
    if (beforeTs != null) rows = rows.filter((m) => m.ts < Number(beforeTs));
    rows.sort((a, b) => b.ts - a.ts || b.seq - a.seq);
    return rows.slice(0, limit).reverse().map((m) => ({ ...m }));
  }
  async saveMessage(msg) {
    this.seq += 1;
    const row = { ...msg, seq: this.seq, read: false };
    this.messages.push(row);
    if (this.messages.length > 20000) this.messages.splice(0, this.messages.length - 20000);
    return row;
  }
  async markRead(userId, otherId, through = Date.now()) {
    const conv = conversationIdFor(userId, otherId);
    let count = 0;
    for (const m of this.messages) {
      if (m.conversation === conv && m.to === userId && !m.read && m.ts <= through) {
        m.read = true;
        count += 1;
      }
    }
    return count;
  }
  async close() {}
}

class MongoChatStore {
  constructor(collection, client = null) {
    this.collection = collection;
    this.client = client;
  }
  async init() {
    await this.collection.createIndex({ conversation: 1, ts: -1, seq: -1 }, { name: 'chat_conv_ts' });
    await this.collection.createIndex({ to: 1, read: 1 }, { name: 'chat_unread' });
  }
  async listConversations(userId, friendIds) {
    const wanted = friendIds.map((id) => conversationIdFor(userId, id));
    if (!wanted.length) return { lastByConv: new Map(), unreadByConv: new Map() };
    const [lastRows, unreadCounts] = await Promise.all([
      this.collection
        .aggregate([
          { $match: { conversation: { $in: wanted } } },
          { $sort: { ts: -1, seq: -1 } },
          { $group: { _id: '$conversation', doc: { $first: '$$ROOT' } } },
        ])
        .toArray(),
      this.collection
        .aggregate([
          { $match: { conversation: { $in: wanted }, to: userId, read: false } },
          { $group: { _id: '$conversation', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const lastByConv = new Map(lastRows.map((r) => [r._id, r.doc]));
    const unreadByConv = new Map(unreadCounts.map((r) => [r._id, r.n]));
    return { lastByConv, unreadByConv };
  }
  async getMessages(conversation, beforeTs = null, limit = 30) {
    const query = { conversation };
    if (beforeTs != null) query.ts = { $lt: Number(beforeTs) };
    const rows = await this.collection
      .find(query)
      .sort({ ts: -1, seq: -1 })
      .limit(Math.min(100, Math.max(1, limit)))
      .toArray();
    return rows.reverse().map((m) => ({ ...m, _id: undefined }));
  }
  async saveMessage(msg) {
    const seq = Date.now();
    const row = { ...msg, seq, read: false };
    await this.collection.insertOne({ ...row });
    return row;
  }
  async markRead(userId, otherId, through = Date.now()) {
    const conv = conversationIdFor(userId, otherId);
    const res = await this.collection.updateMany(
      { conversation: conv, to: userId, read: false, ts: { $lte: through } },
      { $set: { read: true, readAt: Date.now() } }
    );
    return res.modifiedCount || 0;
  }
  async close() {
    if (this.client) await this.client.close();
  }
}

async function connectMongoChat(uri, databaseName) {
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 5 });
  await client.connect();
  const store = new MongoChatStore(client.db(databaseName || undefined).collection('chat_messages'), client);
  await store.init();
  return store;
}

module.exports = { conversationIdFor, MemoryChatStore, MongoChatStore, connectMongoChat };
