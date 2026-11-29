'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyzePgn, ENGINE_VERSION } = require('../gameAnalysis');

test('bounded analysis preserves ply indices and produces versioned approximate results', () => {
  const result = analyzePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6', { maxPlies: 3, budgetMs: 20 });
  assert.equal(result.engine, ENGINE_VERSION);
  assert.equal(result.approximate, true);
  assert.equal(result.analyzedPlies, 3);
  assert.equal(result.totalPlies, 6);
  assert.ok(result.annotations.every((entry) => entry.ply >= 1 && entry.ply <= 3));
});
test('rejects invalid PGN rather than caching misleading analysis', () => {
  assert.throws(() => analyzePgn('1. e4 invalid_move'));
});
