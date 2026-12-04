'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('offline checkers rules stay identical to authoritative server rules', () => {
  for (const name of ['checkersRules.cjs', 'checkersRules.d.cts']) {
    assert.equal(
      fs.readFileSync(path.join(__dirname, '../checkers-client/src/rules', name), 'utf8'),
      fs.readFileSync(path.join(__dirname, '../server', name), 'utf8'),
      `${name} differs; update both copies and test the rules`,
    );
  }
});
