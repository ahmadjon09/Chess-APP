'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MemoryChatStore, conversationIdFor } = require('../chatStore');

test('read receipts persist and cutoff does not mark a newer incoming message read', async () => {
  const store = new MemoryChatStore();
  const conversation = conversationIdFor('a', 'b');
  await store.saveMessage({ conversation, from: 'a', to: 'b', text: 'first', ts: 100 });
  await store.saveMessage({ conversation, from: 'b', to: 'a', text: 'reply', ts: 150 });
  await store.saveMessage({ conversation, from: 'a', to: 'b', text: 'later', ts: 200 });
  assert.equal(await store.markRead('b', 'a', 150), 1);
  const rows = await store.getMessages(conversation);
  assert.deepEqual(rows.map(m => m.read), [true, false, false]);
  assert.equal((await store.listConversations('b', ['a'])).unreadByConv.get(conversation), 1);
  assert.equal(await store.markRead('b', 'a', 150), 0);
  assert.equal(await store.markRead('b', 'a', 200), 1);
  assert.equal((await store.listConversations('b', ['a'])).unreadByConv.get(conversation), undefined);
});
