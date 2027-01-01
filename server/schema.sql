-- Farzin Chess Platform - PostgreSQL Schema (Neon Postgres compatible)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS schema_migrations (
  id VARCHAR(64) PRIMARY KEY,
  checksum CHAR(64) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(24) NOT NULL UNIQUE,
  username_lower VARCHAR(24) NOT NULL UNIQUE,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT,
  google_sub VARCHAR(128) UNIQUE,
  display_name VARCHAR(48) NOT NULL,
  avatar_url TEXT,
  country CHAR(2),
  role VARCHAR(16) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  ban_reason TEXT,
  coins INTEGER NOT NULL DEFAULT 100 CHECK (coins >= 0),
  rating DOUBLE PRECISION NOT NULL DEFAULT 400,
  rating_deviation DOUBLE PRECISION NOT NULL DEFAULT 350,
  volatility DOUBLE PRECISION NOT NULL DEFAULT 0.06,
  games_played INTEGER NOT NULL DEFAULT 0,
  games_won INTEGER NOT NULL DEFAULT 0,
  games_drawn INTEGER NOT NULL DEFAULT 0,
  games_lost INTEGER NOT NULL DEFAULT 0,
  offline_games_played INTEGER NOT NULL DEFAULT 0,
  offline_wins INTEGER NOT NULL DEFAULT 0,
  offline_draws INTEGER NOT NULL DEFAULT 0,
  offline_losses INTEGER NOT NULL DEFAULT 0,
  equipped_frame_id UUID,
  equipped_effect_id UUID,
  equipped_background_id UUID,
  preferred_lang VARCHAR(4) NOT NULL DEFAULT 'uz' CHECK (preferred_lang IN ('uz', 'ru', 'en')),
  last_daily_bonus_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_rating ON users (rating DESC) WHERE is_banned = FALSE;
CREATE INDEX IF NOT EXISTS idx_users_last_seen ON users (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users (username_lower);
CREATE INDEX IF NOT EXISTS idx_users_display_lower ON users (LOWER(display_name));

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  family_id UUID NOT NULL,
  replaced_by_hash CHAR(64),
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens (user_id);

CREATE TABLE IF NOT EXISTS shop_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(64) NOT NULL UNIQUE,
  type VARCHAR(16) NOT NULL CHECK (type IN ('frame', 'effect', 'avatar', 'background')),
  name_uz VARCHAR(80) NOT NULL,
  name_ru VARCHAR(80) NOT NULL,
  name_en VARCHAR(80) NOT NULL,
  description_uz TEXT NOT NULL DEFAULT '',
  description_ru TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  price_coins INTEGER NOT NULL CHECK (price_coins >= 0),
  image_url TEXT,
  frame_shape VARCHAR(24) CHECK (frame_shape IN ('rectangular', 'chamfered', 'ornate', 'pixel')),
  css_class VARCHAR(64),
  css_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_inventory (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
  price_paid INTEGER NOT NULL DEFAULT 0,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, item_id)
);

CREATE TABLE IF NOT EXISTS coin_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  reason VARCHAR(40) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_coin_tx_user ON coin_transactions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  white_id UUID REFERENCES users(id) ON DELETE SET NULL,
  black_id UUID REFERENCES users(id) ON DELETE SET NULL,
  white_name VARCHAR(48) NOT NULL,
  black_name VARCHAR(48) NOT NULL,
  mode VARCHAR(24) NOT NULL CHECK (mode IN ('online', 'challenge', 'bot')),
  variant VARCHAR(32) NOT NULL DEFAULT 'standard',
  time_control VARCHAR(16) NOT NULL,
  rated BOOLEAN NOT NULL DEFAULT TRUE,
  status VARCHAR(24) NOT NULL DEFAULT 'completed' CHECK (status IN ('active', 'completed', 'aborted')),
  result VARCHAR(10) NOT NULL DEFAULT '*',
  termination VARCHAR(32) NOT NULL DEFAULT 'normal',
  fen TEXT NOT NULL,
  pgn TEXT NOT NULL DEFAULT '',
  moves_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  white_rating_before DOUBLE PRECISION,
  black_rating_before DOUBLE PRECISION,
  white_rating_after DOUBLE PRECISION,
  black_rating_after DOUBLE PRECISION,
  cheat_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  cheat_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_games_ended ON games (ended_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_white ON games (white_id, ended_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_black ON games (black_id, ended_at DESC);

CREATE TABLE IF NOT EXISTS game_analysis (
  game_id UUID PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
  engine_version VARCHAR(64) NOT NULL,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reported_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  game_id UUID,
  category VARCHAR(24) NOT NULL CHECK (category IN ('cheating', 'harassment', 'stalling', 'other')),
  details TEXT NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned')),
  admin_notes TEXT NOT NULL DEFAULT '',
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status, created_at DESC);

CREATE TABLE IF NOT EXISTS uploaded_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  mime_type VARCHAR(64) NOT NULL,
  width INTEGER,
  height INTEGER,
  data_base64 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

-- Russian draughts archives are separate from chess ratings and rewards.
CREATE TABLE IF NOT EXISTS checkers_games (
  id UUID PRIMARY KEY,
  white_id UUID NOT NULL,
  black_id UUID,
  snapshot JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS checkers_games_white_idx ON checkers_games(white_id);
CREATE INDEX IF NOT EXISTS checkers_games_black_idx ON checkers_games(black_id);

-- Reports can reference live game UUIDs before their archive row exists.
-- The API validates the room and both participants instead of this FK.
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_game_id_fkey;

-- Managed bot identities share accounts/inventory but cannot log in as humans.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_bot BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS bot_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS bot_level SMALLINT NOT NULL DEFAULT 3 CHECK (bot_level BETWEEN 1 AND 3);

-- Nominal strength profile, not a calibrated leaderboard rating.
ALTER TABLE users ADD COLUMN IF NOT EXISTS bot_elo SMALLINT CHECK (bot_elo IS NULL OR bot_elo BETWEEN 100 AND 3200);

CREATE TABLE IF NOT EXISTS monthly_league_tiers (
  tier_key VARCHAR(32) PRIMARY KEY,
  points INTEGER NOT NULL,
  name_uz VARCHAR(64) NOT NULL,
  name_ru VARCHAR(64) NOT NULL,
  name_en VARCHAR(64) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
