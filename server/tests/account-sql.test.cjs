'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { INSERT_USER_SQL, usernameAssignments } = require('../accountSql');

test('PostgreSQL can register and rename users with case-insensitive usernames', async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE users (
      username varchar(24) NOT NULL, username_lower varchar(24) NOT NULL UNIQUE,
      email varchar(255), password_hash text, google_sub text, display_name text,
      avatar_url text, role text, coins integer, preferred_lang text, country char(2)
    )`);
    const inserted = await db.query(INSERT_USER_SQL, ['Player_One', 'User@Example.com', 'hash', null, 'Player', null, 'user', 100, 'uz', 'UZ']);
    assert.equal(inserted.rows[0].username_lower, 'player_one');
    assert.equal(inserted.rows[0].email, 'user@example.com');
    const updated = await db.query(`UPDATE users SET ${usernameAssignments(1).join(', ')} WHERE username_lower = $2 RETURNING *`, ['New_Player', 'player_one']);
    assert.equal(updated.rows[0].username, 'New_Player');
    assert.equal(updated.rows[0].username_lower, 'new_player');
    await assert.rejects(db.query(INSERT_USER_SQL, ['new_player', 'another@example.com', 'hash', null, 'Player', null, 'user', 100, 'uz', 'UZ']), { code: '23505' });
  } finally {
    await db.close();
  }
});

test('fresh PostgreSQL schema supports persisted game analysis', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const db = new PGlite();
  try {
    // PGlite has gen_random_uuid built in but does not ship the pgcrypto extension.
    const schema = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8').replace('CREATE EXTENSION IF NOT EXISTS "pgcrypto";', '');
    await db.exec(schema);
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9';
    await db.query(`INSERT INTO games (id, white_name, black_name, mode, time_control, fen) VALUES ($1, 'White', 'Black', 'online', '5+0', 'test')`, [id]);
    await db.query(`INSERT INTO game_analysis (game_id, engine_version, result) VALUES ($1, $2, $3::jsonb)`, [id, 'material-2ply-v1', JSON.stringify({ annotations: [] })]);
    const result = await db.query('SELECT result FROM game_analysis WHERE game_id = $1', [id]);
    assert.deepEqual(result.rows[0].result, { annotations: [] });
  } finally { await db.close(); }
});
