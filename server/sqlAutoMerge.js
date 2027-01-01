'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

/**
 * Idempotent SQL Auto-Merge & Schema Migration Engine.
 * Safely merges base schema.sql plus incremental schema updates into an already-live
 * PostgreSQL (Neon) database on every server boot without dropping data or crashing
 * when columns/tables/indexes already exist.
 */
const INCREMENTAL_SQL_MIGRATIONS = [
  {
    id: '20261129_01_offline_stats_and_sync',
    sql: `
      ALTER TABLE users ADD COLUMN IF NOT EXISTS offline_games_played INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS offline_wins INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS offline_draws INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS offline_losses INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS offline_synced_games (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        client_game_id VARCHAR(96) NOT NULL,
        mode VARCHAR(24) NOT NULL CHECK (mode IN ('bot', 'p2p', 'ble', 'passplay')),
        white_name VARCHAR(48) NOT NULL,
        black_name VARCHAR(48) NOT NULL,
        user_color CHAR(1) NOT NULL DEFAULT 'w' CHECK (user_color IN ('w', 'b')),
        user_outcome VARCHAR(12) NOT NULL CHECK (user_outcome IN ('win', 'draw', 'loss')),
        result VARCHAR(10) NOT NULL,
        termination VARCHAR(32) NOT NULL DEFAULT 'normal',
        move_count INTEGER NOT NULL DEFAULT 0,
        pgn TEXT NOT NULL DEFAULT '',
        fen TEXT NOT NULL DEFAULT '',
        ended_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, client_game_id)
      );

      CREATE INDEX IF NOT EXISTS idx_offline_synced_user ON offline_synced_games (user_id, ended_at DESC);
    `,
  },
  {
    id: '20261129_02_player_search_indexes',
    sql: `
      CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users (username_lower);
      CREATE INDEX IF NOT EXISTS idx_users_display_lower ON users (LOWER(display_name));
    `,
  },
  {
    id: '20261129_03_sync_ble_mode_constraint',
    sql: `
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'offline_synced_games_mode_check'
        ) THEN
          ALTER TABLE offline_synced_games DROP CONSTRAINT offline_synced_games_mode_check;
        END IF;
        ALTER TABLE offline_synced_games
          ADD CONSTRAINT offline_synced_games_mode_check
          CHECK (mode IN ('bot', 'p2p', 'ble', 'passplay'));
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END $$;
    `,
  },
  {
    id: '20261129_04_profile_bio_avatar_shop_items',
    sql: `
      ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS equipped_avatar_id UUID;

      ALTER TABLE shop_items DROP CONSTRAINT IF EXISTS shop_items_type_check;
      ALTER TABLE shop_items
        ADD CONSTRAINT shop_items_type_check
        CHECK (type IN ('frame', 'effect', 'avatar'));
    `,
  },
  {
    id: '20261129_05_game_analysis',
    sql: `
      CREATE TABLE IF NOT EXISTS game_analysis (
        game_id UUID PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
        engine_version VARCHAR(64) NOT NULL,
        result JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `,
  },
  { id: '20261129_06_friendships', sql: `
CREATE TABLE IF NOT EXISTS friendships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_friendship_pair ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX IF NOT EXISTS idx_friendship_requester ON friendships (requester_id);
CREATE INDEX IF NOT EXISTS idx_friendship_addressee ON friendships (addressee_id);

  ` },
  { id: '20261129_07_country', sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS country CHAR(2);` },
  { id: '20261201_08_background_and_start_rating', sql: `
    ALTER TABLE users ALTER COLUMN rating SET DEFAULT 400;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS equipped_background_id UUID;
    ALTER TABLE shop_items DROP CONSTRAINT IF EXISTS shop_items_type_check;
    ALTER TABLE shop_items ADD CONSTRAINT shop_items_type_check CHECK (type IN ('frame','effect','avatar','background'));
  ` },
  {
    id: '20270101_09_arena_variant_column',
    sql: `ALTER TABLE games ADD COLUMN IF NOT EXISTS variant VARCHAR(32) NOT NULL DEFAULT 'standard';`,
  },
  {
    id: '20270101_10_monthly_league_tiers',
    sql: `CREATE TABLE IF NOT EXISTS monthly_league_tiers (
      tier_key VARCHAR(32) PRIMARY KEY,
      points INTEGER NOT NULL,
      name_uz VARCHAR(64) NOT NULL,
      name_ru VARCHAR(64) NOT NULL,
      name_en VARCHAR(64) NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );`,
  },
];

async function autoMergeSqlSchema(pool) {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(88421009)');

    const schemaPath = path.join(__dirname, 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      const baseSql = fs.readFileSync(schemaPath, 'utf8');
      await client.query(baseSql);
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(64) PRIMARY KEY,
        checksum CHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    let appliedCount = 0;
    for (const mig of INCREMENTAL_SQL_MIGRATIONS) {
      const checksum = crypto.createHash('sha256').update(mig.sql.trim()).digest('hex');
      const { rows } = await client.query(
        'SELECT checksum FROM schema_migrations WHERE id = $1 LIMIT 1',
        [mig.id]
      );
      if (rows[0]?.checksum === checksum) {
        continue;
      }
      await client.query('BEGIN');
      try {
        await client.query(mig.sql);
        await client.query(
          `INSERT INTO schema_migrations (id, checksum)
           VALUES ($1, $2)
           ON CONFLICT (id) DO UPDATE SET checksum = EXCLUDED.checksum, applied_at = NOW()`,
          [mig.id, checksum]
        );
        await client.query('COMMIT');
        appliedCount += 1;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    console.log(
      `[SQL AUTO-MERGE] Schema synchronized cleanly (${INCREMENTAL_SQL_MIGRATIONS.length} total, ${appliedCount} newly merged).`
    );
    return { total: INCREMENTAL_SQL_MIGRATIONS.length, applied: appliedCount };
  } finally {
    await client.query('SELECT pg_advisory_unlock(88421009)').catch(() => {});
    client.release();
  }
}

if (require.main === module) {
  require('dotenv').config();
  const { Pool } = require('pg');
  const dbUrl = process.env.DATABASE_URL || '';
  if (!dbUrl) {
    console.log('[SQL AUTO-MERGE] DATABASE_URL not set -> nothing to migrate (local JSON mode).');
    process.exit(0);
  }
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes('neon.tech') || dbUrl.includes('sslmode=require') || process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: false }
      : false,
  });
  autoMergeSqlSchema(pool)
    .then(() => pool.end())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[SQL AUTO-MERGE ERROR]', err);
      process.exit(1);
    });
}

module.exports = { autoMergeSqlSchema, INCREMENTAL_SQL_MIGRATIONS };
