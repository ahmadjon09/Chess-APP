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

test('Postgres monthly rank batching, friend joins, and atomic admin grants', async () => {
  const fs = require('node:fs'); const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const sql = (prefix) => { const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); const match = source.match(new RegExp('`(' + escaped + '[\\s\\S]*?)`')); assert.ok(match, prefix); return match[1]; };
  const db = new PGlite();
  try {
    await db.exec(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8').replace('CREATE EXTENSION IF NOT EXISTS "pgcrypto";', ''));
    const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', b = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
    for (const [id, name] of [[a, 'alice'], [b, 'bob']]) await db.query('INSERT INTO users (id, username, username_lower, email, display_name) VALUES ($1,$2,$2,$3,$2)', [id, name, `${name}@example.com`]);
    assert.equal((await db.query('SELECT rating FROM users WHERE id = $1', [a])).rows[0].rating, 400);
    await db.query("INSERT INTO friendships (requester_id, addressee_id) VALUES ($1, $2)", [a, b]);
    const friends = await db.query(sql('SELECT f.id AS friendship_id'), [a]); assert.equal(friends.rows.length, 1); assert.equal(friends.rows[0].username, 'bob');
    await db.query("INSERT INTO games (white_id, black_id, white_name, black_name, mode, time_control, rated, status, result, fen, ended_at) VALUES ($1,$2,'A','B','online','5+0',true,'completed','1-0','fen','2026-11-05')", [a, b]);
    const scores = await db.query(sql('SELECT uid, SUM(points)::int AS points'), [[a, b], '2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z']);
    assert.equal(scores.rows.find((row) => row.uid === a).points, 3); assert.equal(scores.rows.find((row) => row.uid === b).points, 0);
    const grant = sql('WITH changed AS (UPDATE users SET coins');
    assert.equal((await db.query(grant, [b, 500000, a])).rows[0].coins, 500100);
    assert.equal((await db.query(grant, [b, 2147483647, a])).rows.length, 0);
    const log = await db.query('SELECT amount, metadata FROM coin_transactions WHERE user_id = $1', [b]);
    assert.equal(log.rows.length, 1); assert.equal(log.rows[0].amount, 500000); assert.equal(log.rows[0].metadata.adminId, a);
    await db.query('DELETE FROM users WHERE id = $1', [b]);
    assert.equal((await db.query('SELECT * FROM friendships')).rows.length, 0);
    assert.equal((await db.query('SELECT black_id FROM games')).rows[0].black_id, null);
  } finally { await db.close(); }
});

test('background and rating migration preserves existing users and inventory', async () => {
  const { INCREMENTAL_SQL_MIGRATIONS } = require('../sqlAutoMerge');
  const db = new PGlite();
  try {
    await db.exec("CREATE TABLE users (id uuid PRIMARY KEY, rating double precision NOT NULL DEFAULT 1200); CREATE TABLE shop_items (id uuid PRIMARY KEY, type varchar(16) NOT NULL CONSTRAINT shop_items_type_check CHECK (type IN ('frame','effect','avatar'))); INSERT INTO users VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 1675); INSERT INTO shop_items VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'frame');");
    const migration = INCREMENTAL_SQL_MIGRATIONS.find(m => m.id === '20261201_08_background_and_start_rating');
    assert.ok(migration); await db.exec(migration.sql);
    assert.equal((await db.query("SELECT rating FROM users WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'")).rows[0].rating, 1675);
    const fresh = await db.query("INSERT INTO users (id) VALUES ('cccccccc-cccc-4ccc-8ccc-cccccccccccc') RETURNING rating"); assert.equal(fresh.rows[0].rating, 400);
    await db.exec("INSERT INTO shop_items VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'background')");
    assert.equal((await db.query('SELECT COUNT(*) AS count FROM shop_items')).rows[0].count, 2);
  } finally { await db.close(); }
});
