/**
 * FARZIN CHESS PLATFORM - MONOLITHIC NODE.JS SERVER
 * --------------------------------------------------------------------------
 * Single-file Express + Socket.IO server intentionally structured with clear
 * section boundaries for future MVC / service-layer extraction:
 *   SECTION 1: Configuration & Environment Validation
 *   SECTION 2: Database Adapter (Neon Postgres + Local Dev JSON Store) & Redis Store
 *   SECTION 3: Security Middleware, Rate Limiting & Binary Image Validators
 *   SECTION 4: Auth Service & Routes (Email/Password, Google OAuth, JWT + Refresh Rotation)
 *   SECTION 5: Glicko-2 Rating Engine & Heuristic Anti-Cheat Telemetry
 *   SECTION 6: Economy, Shop, Avatar Upload (ImgBB Proxy) & User Profile Routes
 *   SECTION 7: Leaderboards (Weekly / Monthly / All-Time) & Admin Moderation Panel
 *   SECTION 8: Authoritative Real-Time Chess Engine & Socket.IO Gateway
 *   SECTION 9: HTTP Server Bootstrap, Sweeper Timers & Graceful Shutdown
 */

'use strict';

require('dotenv').config();

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const express = require('express');
const compression = require('compression');
const { Server: SocketIOServer } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { Pool } = require('pg');
const Redis = require('ioredis');
const multer = require('multer');
const { z } = require('zod');
const { Chess } = require('chess.js');
const countries = require('i18n-iso-countries');
const { autoMergeSqlSchema } = require('./sqlAutoMerge');
const { INSERT_USER_SQL, usernameAssignments } = require('./accountSql');
const { countGifFrames } = require('./gifUtils');
const { createAvatarStorage } = require('./avatarStorage');
const { ENGINE_VERSION, analyzePgn, bestMoveForPractice } = require('./gameAnalysis');
const { connectMongoAnalysis, RETENTION_MS } = require('./mongoAnalysis');
const { conversationIdFor, MemoryChatStore, connectMongoChat } = require('./chatStore');
const arenaEngine = require('./arenaEngine');
const avatarStorage = createAvatarStorage();

// ============================================================================
// SECTION 1: CONFIGURATION & ENVIRONMENT VALIDATION
// ============================================================================
// Future split -> src/config/env.js

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3001);

const JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ||
  (IS_PROD ? '' : 'farzin_dev_access_secret_do_not_use_in_production_64ch_minimum');
const JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  (IS_PROD ? '' : 'farzin_dev_refresh_secret_do_not_use_in_production_64ch_minimum');

if (IS_PROD && (!JWT_ACCESS_SECRET || !JWT_REFRESH_SECRET)) {
  console.error('[FATAL] JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in production.');
  process.exit(1);
}

const ACCESS_TTL_SEC = 15 * 60; // 15 minutes
const REFRESH_TTL_SEC = 30 * 24 * 60 * 60; // 30 days
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const IMGBB_API_KEY = process.env.IMGBB_API_KEY || '';
const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN || undefined;
const DATABASE_URL = process.env.DATABASE_URL || '';
const REDIS_URL = process.env.REDIS_URL || '';
// Optional checkpoints support a sequential single-writer restart, not clustering.
const REDIS_RECOVERY = process.env.REDIS_RECOVERY === '1';
if (REDIS_RECOVERY && !REDIS_URL) throw new Error('REDIS_RECOVERY requires REDIS_URL');

const ALLOWED_ORIGINS = (
  process.env.CORS_ORIGINS ||
  'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,https://farzin-chess.pages.dev'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function isOriginAllowed(origin) {
  if (!origin) return true; // non-browser tools / curl / same-origin
  if (
    origin === 'https://chess.vebox.uz' ||
    origin === 'https://chees.vebox.uz' ||
    origin === 'https://checkers.vebox.uz' ||
    origin === 'http://checkers.vebox.uz' ||
    ALLOWED_ORIGINS.includes(origin)
  ) return true;
  if (/^https?:\/\/localhost(:\d+)?$/.test(origin)) return true;
  if (/^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin)) return true;
  if (/^https:\/\/(?:[a-z0-9-]+\.)*?[a-z0-9-]+\.pages\.dev$/.test(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.hf\.space$/.test(origin)) return true;
  if (/^https:\/\/\d+-[a-z0-9-]+\.e2b\.app$/.test(origin)) return true;
  return false;
}

const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

const TIME_CONTROLS = {
  '1+0': { baseMs: 60_000, incMs: 0, label: '1+0 Bullet', category: 'bullet' },
  '3+2': { baseMs: 180_000, incMs: 2_000, label: '3+2 Blitz', category: 'blitz' },
  '5+0': { baseMs: 300_000, incMs: 0, label: '5+0 Blitz', category: 'blitz' },
  '10+0': { baseMs: 600_000, incMs: 0, label: '10+0 Rapid', category: 'rapid' },
  '15+10': { baseMs: 900_000, incMs: 10_000, label: '15+10 Classical', category: 'classical' },
};

// Custom vaqt: "7+3" kabi (minut+increment). Serverda parse qilinadi — klientga ishonilmaydi.
function resolveTimeControl(tc) {
  const key = String(tc || '').trim();
  if (TIME_CONTROLS[key]) return { key, ...TIME_CONTROLS[key] };
  const m = /^(\d{1,3})\+(\d{1,2})$/.exec(key);
  if (!m) return null;
  const minutes = Number(m[1]); const inc = Number(m[2]);
  if (!(minutes >= 1 && minutes <= 180 && inc >= 0 && inc <= 60)) return null;
  return { key: `${minutes}+${inc}`, baseMs: minutes * 60_000, incMs: inc * 1000, label: `${minutes}+${inc}`, category: minutes <= 1 ? 'bullet' : minutes <= 10 ? 'blitz' : 'rapid' };
}

// ============================================================================
// SECTION 2: DATABASE ADAPTER (NEON POSTGRES + DEV JSON) & REDIS STORE
// ============================================================================
// Future split -> src/db/postgres.js, src/db/redis.js, src/repositories/*

class MemoryRedis {
  constructor() {
    this.kv = new Map();
    this.sets = new Map();
    this.zsets = new Map();
  }
  _purgeIfExpired(key) {
    const entry = this.kv.get(key);
    if (entry && entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.kv.delete(key);
      return true;
    }
    return false;
  }
  async get(key) {
    this._purgeIfExpired(key);
    return this.kv.has(key) ? this.kv.get(key).value : null;
  }
  async set(key, value, mode, ttlSec) {
    const expiresAt = mode === 'EX' && ttlSec ? Date.now() + ttlSec * 1000 : null;
    this.kv.set(key, { value: String(value), expiresAt });
    return 'OK';
  }
  async del(key) {
    this.kv.delete(key);
    this.sets.delete(key);
    this.zsets.delete(key);
    return 1;
  }
  async incr(key) {
    this._purgeIfExpired(key);
    const cur = Number((await this.get(key)) || 0) + 1;
    const prev = this.kv.get(key);
    this.kv.set(key, { value: String(cur), expiresAt: prev ? prev.expiresAt : null });
    return cur;
  }
  async expire(key, ttlSec) {
    const prev = this.kv.get(key);
    if (prev) prev.expiresAt = Date.now() + ttlSec * 1000;
    return 1;
  }
  async sadd(key, member) {
    if (!this.sets.has(key)) this.sets.set(key, new Set());
    this.sets.get(key).add(String(member));
    return 1;
  }
  async srem(key, member) {
    const s = this.sets.get(key);
    if (s) s.delete(String(member));
    return 1;
  }
  async smembers(key) {
    const s = this.sets.get(key);
    return s ? Array.from(s) : [];
  }
  async zadd(key, score, member) {
    if (!this.zsets.has(key)) this.zsets.set(key, new Map());
    this.zsets.get(key).set(String(member), Number(score));
    return 1;
  }
  async zrem(key, member) {
    const z = this.zsets.get(key);
    if (z) z.delete(String(member));
    return 1;
  }
  async zrange(key, start, stop) {
    const z = this.zsets.get(key);
    if (!z) return [];
    const sorted = Array.from(z.entries())
      .sort((a, b) => a[1] - b[1])
      .map((e) => e[0]);
    const end = stop < 0 ? sorted.length + stop + 1 : stop + 1;
    return sorted.slice(start, end);
  }
}

const memoryRedisFallback = new MemoryRedis();
let redisClient = memoryRedisFallback;
let redisMode = 'memory';

async function initRedis() {
  if (!REDIS_URL) {
    console.log('[REDIS] REDIS_URL not set -> using built-in in-memory Redis store.');
    return;
  }
  try {
    const client = new Redis(REDIS_URL, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      tls: REDIS_URL.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined,
      lazyConnect: true,
    });
    client.on('error', (err) => {
      console.warn('[REDIS] Error:', err.message);
    });
    await client.connect();
    await client.ping();
    redisClient = client;
    redisMode = 'redis';
    console.log('[REDIS] Connected to Redis instance.');
  } catch (err) {
    if (REDIS_RECOVERY) throw new Error(`REDIS_RECOVERY requires Redis: ${err.message}`);
    console.warn('[REDIS] Connection failed, falling back to memory store:', err.message);
    redisClient = new MemoryRedis();
    redisMode = 'memory';
  }
}

// Seed definitions shared by both Neon Postgres and Local Dev Store
// Oylik liga pog'onalari (admin paneldan tahrirlanadi; sukutdagi qiymatlar).
const DEFAULT_LEAGUE_TIERS = [
  { key: 'bronze', points: 0, names: { uz: 'Bronza', ru: 'Бронза', en: 'Bronze' } },
  { key: 'silver', points: 5, names: { uz: 'Kumush', ru: 'Серебро', en: 'Silver' } },
  { key: 'gold', points: 15, names: { uz: 'Oltin', ru: 'Золото', en: 'Gold' } },
  { key: 'ruby', points: 30, names: { uz: 'Yoqut', ru: 'Рубин', en: 'Ruby' } },
  { key: 'diamond', points: 50, names: { uz: 'Olmos', ru: 'Алмаз', en: 'Diamond' } },
];

const DEFAULT_SHOP_ITEMS = [
  { id: '33333333-3333-4333-8333-333333333001', slug: 'background-atlas-night', type: 'background', nameUz: 'Atlas', nameRu: 'Атлас', nameEn: 'Atlas', descriptionUz: '', descriptionRu: '', descriptionEn: '', priceCoins: 80, imageUrl: '/backgrounds/atlas-night.jpg', frameShape: null, cssClass: null, cssConfig: {}, isActive: true, sortOrder: 0 },
  {
    id: '11111111-1111-4111-8111-111111111001',
    slug: 'frame-registan-gold',
    type: 'frame',
    nameUz: 'Registon Oltin Romi',
    nameRu: 'Золотая рамка Регистан',
    nameEn: 'Registan Gold Frame',
    descriptionUz: 'Samarqand Registon naqshli to‘rt burchakli oltin rom (150×150).',
    descriptionRu: 'Прямоугольная золотая рамка с узором Регистана (150×150).',
    descriptionEn: 'Four-cornered royal gold frame inspired by Samarkand Registan (150×150).',
    priceCoins: 120,
    imageUrl: '/frames/registan-gold.png',
    frameShape: 'ornate',
    cssClass: 'frame-ornate-gold',
    cssConfig: { borderColor: '#E5B85B', accentColor: '#10B981' },
    isActive: true,
    sortOrder: 1,
  },
  {
    id: '11111111-1111-4111-8111-111111111002',
    slug: 'frame-samarkand-turquoise',
    type: 'frame',
    nameUz: 'Samarqand Feruza Romi',
    nameRu: 'Бирюзовая рамка Самарканд',
    nameEn: 'Samarkand Turquoise Frame',
    descriptionUz: 'Firuzarang to‘rt burchakli sharqona rom (150×150).',
    descriptionRu: 'Четырёхугольная восточная бирюзовая рамка (150×150).',
    descriptionEn: 'Turquoise mosaic rectangular frame with gold corner accents (150×150).',
    priceCoins: 90,
    imageUrl: '/frames/samarkand-turquoise.png',
    frameShape: 'rectangular',
    cssClass: 'frame-turquoise',
    cssConfig: { borderColor: '#14B8A6', accentColor: '#FBBF24' },
    isActive: true,
    sortOrder: 2,
  },
  {
    id: '11111111-1111-4111-8111-111111111003',
    slug: 'frame-cyber-neon',
    type: 'frame',
    nameUz: 'Kiber Neon Rom',
    nameRu: 'Кибер Неон Рамка',
    nameEn: 'Cyber Neon Frame',
    descriptionUz: 'Keskin qirrali kiber-neon to‘rtburchak rom (150×150).',
    descriptionRu: 'Четырёхугольная неоновая рамка со скошенными углами (150×150).',
    descriptionEn: 'Chamfered cyan & crimson rectangular frame (150×150).',
    priceCoins: 150,
    imageUrl: '/frames/cyber-neon.png',
    frameShape: 'chamfered',
    cssClass: 'frame-cyber',
    cssConfig: { borderColor: '#22D3EE', accentColor: '#F43F5E' },
    isActive: true,
    sortOrder: 3,
  },
  {
    id: '11111111-1111-4111-8111-111111111004',
    slug: 'frame-pixel-emerald',
    type: 'frame',
    nameUz: 'Zumrad Piksel Romi',
    nameRu: 'Изумрудный Пиксель',
    nameEn: 'Pixel Emerald Frame',
    descriptionUz: '8-bit retro zumrad kvadrat rom (150×150).',
    descriptionRu: 'Ретро 8-бит изумрудная прямоугольная рамка (150×150).',
    descriptionEn: 'Retro pixel-corner emerald rectangular frame (150×150).',
    priceCoins: 75,
    imageUrl: '/frames/pixel-emerald.png',
    frameShape: 'pixel',
    cssClass: 'frame-pixel',
    cssConfig: { borderColor: '#10B981', accentColor: '#A7F3D0' },
    isActive: true,
    sortOrder: 4,
  },
  {
    id: '22222222-2222-4222-8222-222222222001',
    slug: 'effect-registan-gold',
    type: 'effect',
    nameUz: 'Oltin Yaltirash',
    nameRu: 'Золотое сияние',
    nameEn: 'Registan Gold Shimmer',
    descriptionUz: 'Ismingiz ustidan oqib o‘tuvchi oltin nur effekti.',
    descriptionRu: 'Анимированный золотой перелив для вашего ника.',
    descriptionEn: 'Animated molten-gold shimmer sweep across your username.',
    priceCoins: 140,
    imageUrl: null,
    frameShape: null,
    cssClass: 'fx-gold-shimmer',
    cssConfig: {
      gradient: 'linear-gradient(90deg, #D4A64A, #FFF0B3, #E5B85B, #B8862D, #FFF0B3)',
      glow: '0 0 12px rgba(229, 184, 91, 0.45)',
      animation: 'shimmer',
    },
    isActive: true,
    sortOrder: 5,
  },
  {
    id: '22222222-2222-4222-8222-222222222002',
    slug: 'effect-samarkand-emerald',
    type: 'effect',
    nameUz: 'Zumrad To‘lqini',
    nameRu: 'Изумрудная волна',
    nameEn: 'Samarkand Emerald Pulse',
    descriptionUz: 'Yumshoq zumrad va feruza gradient nurlanishi.',
    descriptionRu: 'Плавный изумрудно-бирюзовый градиент с мягким свечением.',
    descriptionEn: 'Emerald-to-teal glowing gradient effect.',
    priceCoins: 100,
    imageUrl: null,
    frameShape: null,
    cssClass: 'fx-emerald-pulse',
    cssConfig: {
      gradient: 'linear-gradient(90deg, #10B981, #2DD4BF, #34D399)',
      glow: '0 0 10px rgba(16, 185, 129, 0.5)',
      animation: 'pulse',
    },
    isActive: true,
    sortOrder: 6,
  },
  {
    id: '22222222-2222-4222-8222-222222222003',
    slug: 'effect-cyber-neon',
    type: 'effect',
    nameUz: 'Toshkent Neon',
    nameRu: 'Ташкент Неон',
    nameEn: 'Tashkent Cyber Neon',
    descriptionUz: 'Moviy va pushti elektr neon nuri.',
    descriptionRu: 'Яркий циан-маджента неоновый эффект.',
    descriptionEn: 'Electric cyan-to-rose cyber glow.',
    priceCoins: 160,
    imageUrl: null,
    frameShape: null,
    cssClass: 'fx-cyber-neon',
    cssConfig: {
      gradient: 'linear-gradient(90deg, #22D3EE, #A855F7, #F43F5E)',
      glow: '0 0 14px rgba(34, 211, 238, 0.55)',
      animation: 'shimmer',
    },
    isActive: true,
    sortOrder: 7,
  },
  {
    id: '22222222-2222-4222-8222-222222222004',
    slug: 'effect-prismatic-champion',
    type: 'effect',
    nameUz: 'Chempion Prizmasi',
    nameRu: 'Призма Чемпиона',
    nameEn: 'Prismatic Champion',
    descriptionUz: 'Grossmeysterlar uchun kamalak rangli dinamik effekt.',
    descriptionRu: 'Радужный переливающийся эффект для чемпионов.',
    descriptionEn: 'Iridescent rainbow gradient animation for top contenders.',
    priceCoins: 280,
    imageUrl: null,
    frameShape: null,
    cssClass: 'fx-prismatic',
    cssConfig: {
      gradient: 'linear-gradient(90deg, #F59E0B, #10B981, #38BDF8, #C084FC, #F43F5E, #F59E0B)',
      glow: '0 0 14px rgba(192, 132, 252, 0.45)',
      animation: 'rainbow',
    },
    isActive: true,
    sortOrder: 8,
  },
];

// Helper mappers
function mapPgUser(r) {
  if (!r) return null;
  return {
    id: r.id,
    username: r.username,
    email: r.email,
    passwordHash: r.password_hash,
    googleSub: r.google_sub,
    displayName: r.display_name,
    bio: r.bio || '',
    avatarUrl: r.avatar_url,
    country: r.country || null,
    role: r.role,
    isBanned: r.is_banned,
    bot: Boolean(r.is_bot),
    botEnabled: Boolean(r.bot_enabled),
    botLevel: Number(r.bot_level || 3),
    botElo: r.bot_elo == null ? null : Number(r.bot_elo),
    banReason: r.ban_reason,
    coins: Number(r.coins),
    rating: Number(r.rating),
    ratingDeviation: Number(r.rating_deviation),
    volatility: Number(r.volatility),
    gamesPlayed: Number(r.games_played),
    gamesWon: Number(r.games_won),
    gamesDrawn: Number(r.games_drawn),
    gamesLost: Number(r.games_lost),
    offlineGamesPlayed: Number(r.offline_games_played || 0),
    offlineWins: Number(r.offline_wins || 0),
    offlineDraws: Number(r.offline_draws || 0),
    offlineLosses: Number(r.offline_losses || 0),
    equippedFrameId: r.equipped_frame_id,
    equippedEffectId: r.equipped_effect_id,
    equippedAvatarId: r.equipped_avatar_id,
    equippedBackgroundId: r.equipped_background_id,
    preferredLang: r.preferred_lang || 'uz',
    lastDailyBonusAt: r.last_daily_bonus_at ? new Date(r.last_daily_bonus_at).toISOString() : null,
    lastSeenAt: r.last_seen_at ? new Date(r.last_seen_at).toISOString() : new Date().toISOString(),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  };
}

function mapPgShopItem(r) {
  if (!r) return null;
  return {
    id: r.id,
    slug: r.slug,
    type: r.type,
    nameUz: r.name_uz,
    nameRu: r.name_ru,
    nameEn: r.name_en,
    descriptionUz: r.description_uz,
    descriptionRu: r.description_ru,
    descriptionEn: r.description_en,
    priceCoins: Number(r.price_coins),
    imageUrl: r.image_url,
    frameShape: r.frame_shape,
    cssClass: r.css_class,
    cssConfig: typeof r.css_config === 'string' ? JSON.parse(r.css_config) : r.css_config || {},
    isActive: Boolean(r.is_active),
    sortOrder: Number(r.sort_order || 0),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapPgGame(r) {
  if (!r) return null;
  return {
    id: r.id,
    whiteId: r.white_id,
    blackId: r.black_id,
    whiteName: r.white_name,
    blackName: r.black_name,
    mode: r.mode,
    variant: r.variant || 'standard',
    timeControl: r.time_control,
    rated: Boolean(r.rated),
    status: r.status,
    result: r.result,
    termination: r.termination,
    fen: r.fen,
    pgn: r.pgn,
    moves: typeof r.moves_json === 'string' ? JSON.parse(r.moves_json) : r.moves_json || [],
    whiteRatingBefore: r.white_rating_before != null ? Number(r.white_rating_before) : null,
    blackRatingBefore: r.black_rating_before != null ? Number(r.black_rating_before) : null,
    whiteRatingAfter: r.white_rating_after != null ? Number(r.white_rating_after) : null,
    blackRatingAfter: r.black_rating_after != null ? Number(r.black_rating_after) : null,
    cheatScore: Number(r.cheat_score || 0),
    cheatFlagged: Boolean(r.cheat_flagged),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    endedAt: r.ended_at ? new Date(r.ended_at).toISOString() : new Date().toISOString(),
  };
}

class LocalJsonStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = {
      users: [],
      refreshTokens: [],
      friendships: [],
      shopItems: [],
      inventory: [], // { userId, itemId, pricePaid, purchasedAt }
      coinTransactions: [],
      games: [],
      gameAnalysis: {},
      offlineSyncedGames: [],
      reports: [],
      uploadedAssets: [], // { id, ownerId, mimeType, width, height, dataBase64, createdAt }
      monthlyLeagueTiers: [], // { key, points, names: { uz, ru, en } }
    };
    this._load();
  }
  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        this.data = { ...this.data, ...parsed };
      }
    } catch (e) {
      console.warn('[DB] Failed to load dev store, reinitializing:', e.message);
    }
  }
  _save() {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (e) {
      console.warn('[DB] Failed to persist dev store:', e.message);
    }
  }
  async getLeagueTiers() {
    if (!Array.isArray(this.data.monthlyLeagueTiers) || !this.data.monthlyLeagueTiers.length) {
      this.data.monthlyLeagueTiers = JSON.parse(JSON.stringify(DEFAULT_LEAGUE_TIERS));
      this._save();
    }
    return [...this.data.monthlyLeagueTiers].sort((a, b) => a.points - b.points);
  }

  async saveLeagueTiers(tiers) {
    this.data.monthlyLeagueTiers = tiers;
    this._save();
    return tiers;
  }

  async seedIfEmpty() {
    for (const item of DEFAULT_SHOP_ITEMS) {
      if (!this.data.shopItems.some((s) => s.id === item.id || s.slug === item.slug)) {
        this.data.shopItems.push({
          ...item,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    if (this.data.users.length === 0) {
      const adminHash = await bcrypt.hash('AdminChess2026!', 10);
      const demoHash = await bcrypt.hash('Farzin2026!', 10);
      const now = Date.now();
      const seedUsers = [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
          username: 'admin_farzin',
          email: 'admin@farzin.uz',
          passwordHash: adminHash,
          googleSub: null,
          displayName: 'Farzin Admin',
          avatarUrl: null,
          role: 'admin',
          isBanned: false,
          banReason: null,
          coins: 5000,
          rating: 1920,
          ratingDeviation: 65,
          volatility: 0.06,
          gamesPlayed: 48,
          gamesWon: 36,
          gamesDrawn: 6,
          gamesLost: 6,
          equippedFrameId: '11111111-1111-4111-8111-111111111001',
          equippedEffectId: '22222222-2222-4222-8222-222222222001',
          preferredLang: 'uz',
          lastDailyBonusAt: null,
          lastSeenAt: new Date(now - 1000 * 60 * 10).toISOString(),
          createdAt: new Date(now - 1000 * 60 * 60 * 24 * 30).toISOString(),
        },
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
          username: 'nodir_uz',
          email: 'nodir@farzin.uz',
          passwordHash: demoHash,
          googleSub: null,
          displayName: 'Nodirbek GM',
          avatarUrl: null,
          role: 'user',
          isBanned: false,
          banReason: null,
          coins: 840,
          rating: 2145,
          ratingDeviation: 48,
          volatility: 0.058,
          gamesPlayed: 112,
          gamesWon: 84,
          gamesDrawn: 14,
          gamesLost: 14,
          equippedFrameId: '11111111-1111-4111-8111-111111111001',
          equippedEffectId: '22222222-2222-4222-8222-222222222004',
          preferredLang: 'uz',
          lastDailyBonusAt: null,
          lastSeenAt: new Date(now - 1000 * 60 * 25).toISOString(),
          createdAt: new Date(now - 1000 * 60 * 60 * 24 * 24).toISOString(),
        },
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
          username: 'samarkand_queen',
          email: 'madina@farzin.uz',
          passwordHash: demoHash,
          googleSub: null,
          displayName: 'Madina Registan',
          avatarUrl: null,
          role: 'user',
          isBanned: false,
          banReason: null,
          coins: 610,
          rating: 1988,
          ratingDeviation: 52,
          volatility: 0.06,
          gamesPlayed: 89,
          gamesWon: 61,
          gamesDrawn: 11,
          gamesLost: 17,
          equippedFrameId: '11111111-1111-4111-8111-111111111002',
          equippedEffectId: '22222222-2222-4222-8222-222222222002',
          preferredLang: 'uz',
          lastDailyBonusAt: null,
          lastSeenAt: new Date(now - 1000 * 60 * 90).toISOString(),
          createdAt: new Date(now - 1000 * 60 * 60 * 24 * 20).toISOString(),
        },
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
          username: 'tashkent_blitz',
          email: 'timur@farzin.uz',
          passwordHash: demoHash,
          googleSub: null,
          displayName: 'Timur Blitz',
          avatarUrl: null,
          role: 'user',
          isBanned: false,
          banReason: null,
          coins: 420,
          rating: 1842,
          ratingDeviation: 62,
          volatility: 0.061,
          gamesPlayed: 67,
          gamesWon: 43,
          gamesDrawn: 7,
          gamesLost: 17,
          equippedFrameId: '11111111-1111-4111-8111-111111111003',
          equippedEffectId: '22222222-2222-4222-8222-222222222003',
          preferredLang: 'ru',
          lastDailyBonusAt: null,
          lastSeenAt: new Date(now - 1000 * 60 * 60 * 3).toISOString(),
          createdAt: new Date(now - 1000 * 60 * 60 * 24 * 15).toISOString(),
        },
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
          username: 'bukhara_knight',
          email: 'jasur@farzin.uz',
          passwordHash: demoHash,
          googleSub: null,
          displayName: 'Jasur Buxoro',
          avatarUrl: null,
          role: 'user',
          isBanned: false,
          banReason: null,
          coins: 295,
          rating: 1695,
          ratingDeviation: 74,
          volatility: 0.06,
          gamesPlayed: 41,
          gamesWon: 24,
          gamesDrawn: 5,
          gamesLost: 12,
          equippedFrameId: '11111111-1111-4111-8111-111111111004',
          equippedEffectId: null,
          preferredLang: 'uz',
          lastDailyBonusAt: null,
          lastSeenAt: new Date(now - 1000 * 60 * 60 * 14).toISOString(),
          createdAt: new Date(now - 1000 * 60 * 60 * 24 * 12).toISOString(),
        },
      ];
      this.data.users.push(...seedUsers);
      for (const u of seedUsers) {
        if (u.equippedFrameId) {
          this.data.inventory.push({
            userId: u.id,
            itemId: u.equippedFrameId,
            pricePaid: 0,
            purchasedAt: u.createdAt,
          });
        }
        if (u.equippedEffectId) {
          this.data.inventory.push({
            userId: u.id,
            itemId: u.equippedEffectId,
            pricePaid: 0,
            purchasedAt: u.createdAt,
          });
        }
      }
      // Seed recent completed games so Weekly & Monthly leaderboards and game history start rich
      const sampleGames = [
        {
          id: 'gggggggg-gggg-4ggg-8ggg-ggggggggggg1',
          whiteId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
          blackId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
          whiteName: 'Nodirbek GM',
          blackName: 'Madina Registan',
          mode: 'online',
          timeControl: '3+2',
          rated: true,
          status: 'completed',
          result: '1-0',
          termination: 'checkmate',
          fen: 'r1bq1rk1/ppp2ppp/2n2n2/2bpp3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7',
          pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 5. Nc3 d6 6. O-O O-O 1-0',
          moves: [],
          whiteRatingBefore: 2132,
          blackRatingBefore: 1998,
          whiteRatingAfter: 2145,
          blackRatingAfter: 1988,
          cheatScore: 8,
          cheatFlagged: false,
          createdAt: new Date(now - 1000 * 60 * 60 * 18).toISOString(),
          endedAt: new Date(now - 1000 * 60 * 60 * 17.8).toISOString(),
        },
        {
          id: 'gggggggg-gggg-4ggg-8ggg-ggggggggggg2',
          whiteId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
          blackId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
          whiteName: 'Madina Registan',
          blackName: 'Timur Blitz',
          mode: 'online',
          timeControl: '5+0',
          rated: true,
          status: 'completed',
          result: '1-0',
          termination: 'resignation',
          fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
          pgn: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 1-0',
          moves: [],
          whiteRatingBefore: 1974,
          blackRatingBefore: 1856,
          whiteRatingAfter: 1988,
          blackRatingAfter: 1842,
          cheatScore: 11,
          cheatFlagged: false,
          createdAt: new Date(now - 1000 * 60 * 60 * 48).toISOString(),
          endedAt: new Date(now - 1000 * 60 * 60 * 47.7).toISOString(),
        },
        {
          id: 'gggggggg-gggg-4ggg-8ggg-ggggggggggg3',
          whiteId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
          blackId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
          whiteName: 'Timur Blitz',
          blackName: 'Jasur Buxoro',
          mode: 'online',
          timeControl: '10+0',
          rated: true,
          status: 'completed',
          result: '1-0',
          termination: 'timeout',
          fen: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1',
          pgn: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 1-0',
          moves: [],
          whiteRatingBefore: 1830,
          blackRatingBefore: 1707,
          whiteRatingAfter: 1842,
          blackRatingAfter: 1695,
          cheatScore: 5,
          cheatFlagged: false,
          createdAt: new Date(now - 1000 * 60 * 60 * 24 * 9).toISOString(),
          endedAt: new Date(now - 1000 * 60 * 60 * 24 * 9 + 600000).toISOString(),
        },
      ];
      this.data.games.push(...sampleGames);
    }
    this._save();
  }
  async findUserById(id) {
    return this.data.users.find((u) => u.id === id) || null;
  }
  async findUserByEmail(email) {
    const low = String(email).toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === low) || null;
  }
  async findUserByUsername(username) {
    const low = String(username).toLowerCase();
    return this.data.users.find((u) => u.username.toLowerCase() === low) || null;
  }
  async findUserByGoogleSub(sub) {
    return this.data.users.find((u) => u.googleSub === sub) || null;
  }
  async createUser(user) {
    if (this.data.users.some((existing) => existing.username.toLowerCase() === user.username.toLowerCase())) {
      throw Object.assign(new Error('duplicate username'), { code: '23505', constraint: 'users_username_lower_key' });
    }
    if (this.data.users.some((existing) => existing.email.toLowerCase() === user.email.toLowerCase())) {
      throw Object.assign(new Error('duplicate email'), { code: '23505', constraint: 'users_email_key' });
    }
    const u = {
      id: crypto.randomUUID(),
      username: user.username,
      email: user.email.toLowerCase(),
      passwordHash: user.passwordHash || null,
      googleSub: user.googleSub || null,
      displayName: user.displayName || user.username,
      bio: user.bio || '',
      avatarUrl: user.avatarUrl || null,
      country: user.country || null,
      role: user.role || 'user',
      bot: Boolean(user.bot),
      botEnabled: Boolean(user.botEnabled),
      botLevel: user.botLevel || 3,
      botElo: user.botElo || null,
      isBanned: false,
      banReason: null,
      coins: user.coins ?? 100,
      rating: 400,
      ratingDeviation: 350,
      volatility: 0.06,
      gamesPlayed: 0,
      gamesWon: 0,
      gamesDrawn: 0,
      gamesLost: 0,
      offlineGamesPlayed: 0,
      offlineWins: 0,
      offlineDraws: 0,
      offlineLosses: 0,
      equippedFrameId: null,
      equippedEffectId: null,
      equippedAvatarId: null,
      equippedBackgroundId: null,
      preferredLang: user.preferredLang || 'uz',
      lastDailyBonusAt: null,
      lastSeenAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    this.data.users.push(u);
    this._save();
    return u;
  }
  async updateUser(id, patch) {
    const idx = this.data.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    const normalized = { ...patch };
    if (typeof normalized.username === 'string') {
      normalized.username = normalized.username.trim();
      const conflict = this.data.users.find(
        (u) => u.id !== id && u.username.toLowerCase() === normalized.username.toLowerCase()
      );
      if (conflict) {
        throw Object.assign(new Error('duplicate username'), { code: '23505', constraint: 'users_username_lower_key' });
      }
    }
    if (typeof normalized.email === 'string') {
      normalized.email = normalized.email.trim().toLowerCase();
      const conflict = this.data.users.find(
        (u) => u.id !== id && u.email.toLowerCase() === normalized.email
      );
      if (conflict) {
        throw Object.assign(new Error('duplicate email'), { code: '23505', constraint: 'users_email_key' });
      }
    }
    this.data.users[idx] = { ...this.data.users[idx], ...normalized };
    this._save();
    return this.data.users[idx];
  }
  async saveRefreshToken(rt) {
    this.data.refreshTokens.push({
      id: crypto.randomUUID(),
      ...rt,
      replacedByHash: null,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    });
    this._save();
  }
  async findRefreshToken(tokenHash) {
    return this.data.refreshTokens.find((t) => t.tokenHash === tokenHash) || null;
  }
  async rotateRefreshToken(oldHash, newHash) {
    const t = this.data.refreshTokens.find((x) => x.tokenHash === oldHash);
    if (t) {
      t.replacedByHash = newHash;
      t.revokedAt = new Date().toISOString();
      this._save();
    }
  }
  async revokeTokenFamily(familyId) {
    const now = new Date().toISOString();
    for (const t of this.data.refreshTokens) {
      if (t.familyId === familyId && !t.revokedAt) t.revokedAt = now;
    }
    this._save();
  }
  async revokeUserRefreshTokens(userId) {
    const now = new Date().toISOString();
    for (const token of this.data.refreshTokens) {
      if (token.userId === userId && !token.revokedAt) token.revokedAt = now;
    }
    this._save();
  }
  async getMonthlyPoints(ids, start, end) {
    const scores = Object.fromEntries(ids.map((id) => [id, 0]));
    for (const game of this.data.games) {
      if (!game.rated || game.status !== 'completed' || game.endedAt < start || game.endedAt >= end) continue;
      for (const [id, won] of [[game.whiteId, game.result === '1-0'], [game.blackId, game.result === '0-1']]) {
        if (Object.hasOwn(scores, id)) scores[id] += won ? 3 : game.result === '1/2-1/2' ? 1 : 0;
      }
    }
    return scores;
  }
  async listFriendsWithUsers(userId) {
    const users = new Map(this.data.users.map((u) => [u.id, u]));
    return (await this.listFriendships(userId)).map((f) => ({ ...f, other: users.get(f.requesterId === userId ? f.addresseeId : f.requesterId) })).filter((f) => f.other);
  }
  async deleteUser(id) {
    const found = this.data.users.some((u) => u.id === id);
    if (!found) return false;
    this.data.users = this.data.users.filter((u) => u.id !== id);
    for (const key of ['refreshTokens', 'inventory', 'coinTransactions', 'offlineSyncedGames']) this.data[key] = this.data[key].filter((r) => r.userId !== id);
    this.data.friendships = this.data.friendships.filter((f) => f.requesterId !== id && f.addresseeId !== id);
    this.data.reports = this.data.reports.filter((r) => r.reportedUserId !== id).map((r) => ({ ...r, reporterId: r.reporterId === id ? null : r.reporterId, resolvedBy: r.resolvedBy === id ? null : r.resolvedBy }));
    for (const game of this.data.games) { if (game.whiteId === id) game.whiteId = null; if (game.blackId === id) game.blackId = null; }
    for (const asset of this.data.uploadedAssets) if (asset.ownerId === id) asset.ownerId = null;
    this._save(); return true;
  }
  async grantAdminCoins(id, amount, adminId) {
    const user = await this.findUserById(id);
    if (!user) return null;
    if (user.coins + amount > 2147483647) throw new Error('COIN_LIMIT');
    return this.recordCoinTx(id, amount, 'admin_grant', { adminId });
  }
  async listFriendships(userId) {
    return this.data.friendships.filter((f) => f.requesterId === userId || f.addresseeId === userId);
  }
  async findFriendship(a, b) {
    return this.data.friendships.find((f) => (f.requesterId === a && f.addresseeId === b) || (f.requesterId === b && f.addresseeId === a)) || null;
  }
  async createFriendship(a, b) {
    if (this.data.friendships.some((f) => (f.requesterId === a && f.addresseeId === b) || (f.requesterId === b && f.addresseeId === a))) return null;
    const friendship = { id: crypto.randomUUID(), requesterId: a, addresseeId: b, status: 'pending', createdAt: new Date().toISOString() };
    this.data.friendships.push(friendship); this._save(); return friendship;
  }
  async acceptFriendship(id, userId) {
    const f = this.data.friendships.find((item) => item.id === id && item.addresseeId === userId && item.status === 'pending');
    if (!f) return null;
    f.status = 'accepted'; this._save(); return f;
  }
  async deleteFriendship(id, userId) {
    const index = this.data.friendships.findIndex((f) => f.id === id && (f.requesterId === userId || f.addresseeId === userId));
    if (index < 0) return false;
    this.data.friendships.splice(index, 1); this._save(); return true;
  }
  async listShopItems(includeInactive = false) {
    return this.data.shopItems
      .filter((s) => includeInactive || s.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }
  async findShopItemById(id) {
    return this.data.shopItems.find((s) => s.id === id) || null;
  }
  async createShopItem(item) {
    const row = {
      id: crypto.randomUUID(),
      ...item,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.data.shopItems.push(row);
    this._save();
    return row;
  }
  async updateShopItem(id, patch) {
    const idx = this.data.shopItems.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    this.data.shopItems[idx] = {
      ...this.data.shopItems[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this._save();
    return this.data.shopItems[idx];
  }
  async deleteShopItem(id) {
    const before = this.data.shopItems.length;
    this.data.shopItems = this.data.shopItems.filter((s) => s.id !== id);
    this.data.inventory = this.data.inventory.filter((i) => i.itemId !== id);
    for (const u of this.data.users) {
      if (u.equippedFrameId === id) u.equippedFrameId = null;
      if (u.equippedEffectId === id) u.equippedEffectId = null;
      if (u.equippedAvatarId === id) u.equippedAvatarId = null;
      if (u.equippedBackgroundId === id) u.equippedBackgroundId = null;
    }
    this._save();
    return this.data.shopItems.length < before;
  }
  async getUserInventoryIds(userId) {
    return this.data.inventory.filter((i) => i.userId === userId).map((i) => i.itemId);
  }
  async purchaseItem(userId, item) {
    const user = await this.findUserById(userId);
    if (!user) throw new Error('USER_NOT_FOUND');
    if (this.data.inventory.some((i) => i.userId === userId && i.itemId === item.id)) {
      throw new Error('ALREADY_OWNED');
    }
    if (user.coins < item.priceCoins) {
      throw new Error('INSUFFICIENT_COINS');
    }
    user.coins -= item.priceCoins;
    this.data.inventory.push({
      userId,
      itemId: item.id,
      pricePaid: item.priceCoins,
      purchasedAt: new Date().toISOString(),
    });
    this.data.coinTransactions.push({
      id: crypto.randomUUID(),
      userId,
      amount: -item.priceCoins,
      reason: 'shop_purchase',
      metadata: { itemId: item.id, slug: item.slug },
      createdAt: new Date().toISOString(),
    });
    this._save();
    return user;
  }
  async recordCoinTx(userId, amount, reason, metadata = {}) {
    const user = await this.findUserById(userId);
    if (!user) return null;
    const nextCoins = Math.max(0, user.coins + amount);
    user.coins = nextCoins;
    this.data.coinTransactions.push({
      id: crypto.randomUUID(),
      userId,
      amount,
      reason,
      metadata,
      createdAt: new Date().toISOString(),
    });
    this._save();
    return user;
  }
  async saveCompletedGame(game) {
    this.data.games.unshift(game);
    if (this.data.games.length > 2000) this.data.games.length = 2000;
    this._save();
    return game;
  }
  async getGamesForUser(userId, limit = 20) {
    return this.data.games
      .filter((g) => g.whiteId === userId || g.blackId === userId)
      .sort((a, b) => new Date(b.endedAt) - new Date(a.endedAt))
      .slice(0, limit);
  }
  async getGameById(id) {
    return this.data.games.find((g) => g.id === id) || null;
  }
  async getGameAnalysis(id) { return this.data.gameAnalysis[id] || null; }
  async saveGameAnalysis(id, result) {
    this.data.gameAnalysis[id] = result;
    this._save();
  }
  async getLastRatingChanges(userIds) {
    const wanted = new Set(userIds);
    const changes = {};
    const games = this.data.games.filter(g => g.rated && g.status === 'completed')
      .slice().sort((a, b) => new Date(b.endedAt) - new Date(a.endedAt) || String(b.id).localeCompare(String(a.id)));
    for (const game of games) {
      for (const color of ['white', 'black']) {
        const id = game[`${color}Id`], before = game[`${color}RatingBefore`], after = game[`${color}RatingAfter`];
        if (wanted.has(id) && !(id in changes) && before != null && after != null) changes[id] = Math.round(after) - Math.round(before);
      }
      if (Object.keys(changes).length === wanted.size) break;
    }
    return changes;
  }
  async getLeaderboard(period = 'alltime', limit = 50) {
    const itemsMap = new Map(this.data.shopItems.map((i) => [i.id, i]));
    const activeUsers = this.data.users.filter((u) => !u.isBanned && !u.bot && u.role !== 'admin');

    if (period === 'alltime') {
      return activeUsers
        .slice()
        .sort((a, b) => b.rating - a.rating || b.gamesWon - a.gamesWon)
        .slice(0, limit)
        .map((u, idx) => ({
          rank: idx + 1,
          id: u.id,
          username: u.username,
          displayName: u.displayName,
          avatarUrl: u.avatarUrl,
          rating: Math.round(u.rating),
          ratingDeviation: Math.round(u.ratingDeviation),
          gamesPlayed: u.gamesPlayed,
          gamesWon: u.gamesWon,
          periodWins: u.gamesWon,
          periodGames: u.gamesPlayed,
          periodDelta: 0,
          score: Math.round(u.rating),
          equippedFrame: u.equippedFrameId ? itemsMap.get(u.equippedFrameId) || null : null,
          equippedEffect: u.equippedEffectId ? itemsMap.get(u.equippedEffectId) || null : null,
          equippedAvatar: u.equippedAvatarId ? itemsMap.get(u.equippedAvatarId) || null : null,
        }));
    }

    const days = period === 'weekly' ? 7 : 30;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const stats = new Map();
    for (const g of this.data.games) {
      if (!g.rated || g.status !== 'completed') continue;
      const ended = new Date(g.endedAt).getTime();
      if (ended < cutoff) continue;
      const sides = [
        { id: g.whiteId, won: g.result === '1-0', draw: g.result === '1/2-1/2', d: (g.whiteRatingAfter ?? g.whiteRatingBefore ?? 0) - (g.whiteRatingBefore ?? 0) },
        { id: g.blackId, won: g.result === '0-1', draw: g.result === '1/2-1/2', d: (g.blackRatingAfter ?? g.blackRatingBefore ?? 0) - (g.blackRatingBefore ?? 0) },
      ];
      for (const s of sides) {
        if (!s.id) continue;
        if (!stats.has(s.id)) stats.set(s.id, { games: 0, wins: 0, draws: 0, delta: 0 });
        const cur = stats.get(s.id);
        cur.games += 1;
        if (s.won) cur.wins += 1;
        if (s.draw) cur.draws += 1;
        cur.delta += s.d;
      }
    }

    return activeUsers
      .map((u) => {
        const st = stats.get(u.id) || { games: 0, wins: 0, draws: 0, delta: 0 };
        const activityFactor = Math.min(1, st.games / 3);
        const composite = u.rating * (0.7 + 0.3 * activityFactor) + st.wins * 18 + st.draws * 6 + st.delta * 0.8;
        return {
          user: u,
          st,
          composite,
        };
      })
      .filter((x) => x.st.games > 0 || activeUsers.length <= 10)
      .sort((a, b) => b.composite - a.composite)
      .slice(0, limit)
      .map((x, idx) => ({
        rank: idx + 1,
        id: x.user.id,
        username: x.user.username,
        displayName: x.user.displayName,
        avatarUrl: x.user.avatarUrl,
        rating: Math.round(x.user.rating),
        ratingDeviation: Math.round(x.user.ratingDeviation),
        gamesPlayed: x.user.gamesPlayed,
        gamesWon: x.user.gamesWon,
        periodWins: x.st.wins,
        periodGames: x.st.games,
        periodDelta: Math.round(x.st.delta),
        score: Math.round(x.composite),
        equippedFrame: x.user.equippedFrameId ? itemsMap.get(x.user.equippedFrameId) || null : null,
        equippedEffect: x.user.equippedEffectId ? itemsMap.get(x.user.equippedEffectId) || null : null,
        equippedAvatar: x.user.equippedAvatarId ? itemsMap.get(x.user.equippedAvatarId) || null : null,
      }));
  }
  async createReport(report) {
    const r = {
      id: crypto.randomUUID(),
      status: 'pending',
      adminNotes: '',
      resolvedBy: null,
      resolvedAt: null,
      createdAt: new Date().toISOString(),
      ...report,
    };
    this.data.reports.unshift(r);
    this._save();
    return r;
  }
  async listReports(limit = 100) {
    const userMap = new Map(this.data.users.map((u) => [u.id, u]));
    return this.data.reports.slice(0, limit).map((r) => ({
      ...r,
      reportedUsername: userMap.get(r.reportedUserId)?.username || 'unknown',
      reporterUsername: r.reporterId ? userMap.get(r.reporterId)?.username || 'system' : 'anti-cheat',
    }));
  }
  async updateReport(id, patch) {
    const idx = this.data.reports.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    this.data.reports[idx] = { ...this.data.reports[idx], ...patch };
    this._save();
    return this.data.reports[idx];
  }
  async listUsersAdmin(query = '', limit = 100) {
    const q = query.trim().toLowerCase();
    return this.data.users
      .filter((u) => !q || u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, limit);
  }
  async getAnalyticsAdmin() {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const dau = this.data.users.filter((u) => now - new Date(u.lastSeenAt).getTime() <= dayMs).length;
    const wau = this.data.users.filter((u) => now - new Date(u.lastSeenAt).getTime() <= 7 * dayMs).length;
    const totalSpent = this.data.coinTransactions
      .filter((t) => t.amount < 0 && t.reason === 'shop_purchase')
      .reduce((acc, t) => acc + Math.abs(t.amount), 0);
    const gamesToday = this.data.games.filter((g) => now - new Date(g.endedAt).getTime() <= dayMs).length;
    const pendingReports = this.data.reports.filter((r) => r.status === 'pending').length;
    const flaggedGames = this.data.games.filter((g) => g.cheatFlagged).length;

    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const start = new Date(now - i * dayMs);
      const dayKey = start.toISOString().slice(0, 10);
      const count = this.data.games.filter((g) => g.endedAt.slice(0, 10) === dayKey).length;
      last7Days.push({ date: dayKey, games: count });
    }
    return {
      totalUsers: this.data.users.length,
      dau,
      wau,
      totalGames: this.data.games.length,
      gamesToday,
      coinsSpentInShop: totalSpent,
      pendingReports,
      flaggedGames,
      last7Days,
    };
  }
  async saveUploadedAsset(asset) {
    const row = { id: crypto.randomUUID(), ...asset, createdAt: new Date().toISOString() };
    this.data.uploadedAssets.push(row);
    if (this.data.uploadedAssets.length > 500) this.data.uploadedAssets.shift();
    this._save();
    return row;
  }
  async getUploadedAsset(id) {
    return this.data.uploadedAssets.find((a) => a.id === id) || null;
  }
  async searchPlayers(query = '', limit = 25) {
    const q = String(query || '').trim().toLowerCase();
    const itemsMap = new Map(this.data.shopItems.map((i) => [i.id, i]));
    const active = this.data.users.filter((u) => !u.isBanned && !u.bot && u.role !== 'admin');
    const ranked = active
      .slice()
      .sort((a, b) => b.rating - a.rating || b.gamesWon - a.gamesWon);
    const rankById = new Map(ranked.map((u, idx) => [u.id, idx + 1]));

    const filtered = (q ? this.data.users : this.data.users.filter(u => !u.isBanned && u.role !== 'admin' && (!u.bot || u.botEnabled))).filter(
      (u) =>
        u.role === 'admin' ? Boolean(q && u.username.toLowerCase() === q) :
        !q || u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)
    );
    filtered.sort((a, b) => {
      if (q) {
        const aExact = a.username.toLowerCase() === q ? 1 : 0;
        const bExact = b.username.toLowerCase() === q ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aStarts = a.username.toLowerCase().startsWith(q) ? 1 : 0;
        const bStarts = b.username.toLowerCase().startsWith(q) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
      }
      return b.rating - a.rating;
    });
    return filtered.slice(0, limit).map((u) => ({
      id: u.id,
      rank: rankById.get(u.id) || 0,
      isBanned: Boolean(u.isBanned),
      country: u.country || null,
      username: u.username,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl,
      rating: Math.round(u.rating),
      gamesPlayed: u.gamesPlayed,
      gamesWon: u.gamesWon,
      gamesDrawn: u.gamesDrawn,
      gamesLost: u.gamesLost,
      offlineGamesPlayed: u.offlineGamesPlayed || 0,
      offlineWins: u.offlineWins || 0,
      lastSeenAt: u.lastSeenAt,
      equippedFrame: u.equippedFrameId ? itemsMap.get(u.equippedFrameId) || null : null,
      equippedEffect: u.equippedEffectId ? itemsMap.get(u.equippedEffectId) || null : null,
      equippedAvatar: u.equippedAvatarId ? itemsMap.get(u.equippedAvatarId) || null : null,
    }));
  }
  async getUserRank(userId) {
    const sorted = this.data.users
      .filter((u) => !u.isBanned && !u.bot && u.role !== 'admin')
      .sort((a, b) => b.rating - a.rating || b.gamesWon - a.gamesWon);
    const idx = sorted.findIndex((u) => u.id === userId);
    return idx === -1 ? null : idx + 1;
  }
  async getOfflineGamesForUser(userId, limit = 30) {
    if (!Array.isArray(this.data.offlineSyncedGames)) this.data.offlineSyncedGames = [];
    return this.data.offlineSyncedGames
      .filter((g) => g.userId === userId)
      .sort((a, b) => new Date(b.endedAt) - new Date(a.endedAt))
      .slice(0, limit);
  }

}

class PostgresStore {
  constructor(pool) {
    this.pool = pool;
  }
  async initSchema() {
    await autoMergeSqlSchema(this.pool);
  }
  async getLeagueTiers() {
    const { rows } = await this.pool.query(
      'SELECT tier_key, points, name_uz, name_ru, name_en FROM monthly_league_tiers ORDER BY points ASC',
    );
    if (!rows.length) {
      await this.saveLeagueTiers(DEFAULT_LEAGUE_TIERS);
      return DEFAULT_LEAGUE_TIERS;
    }
    return rows.map((r) => ({ key: r.tier_key, points: Number(r.points), names: { uz: r.name_uz, ru: r.name_ru, en: r.name_en } }));
  }

  async saveLeagueTiers(tiers) {
    for (const [i, t] of tiers.entries()) {
      await this.pool.query(
        `INSERT INTO monthly_league_tiers (tier_key, points, name_uz, name_ru, name_en, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tier_key) DO UPDATE SET points = EXCLUDED.points, name_uz = EXCLUDED.name_uz,
           name_ru = EXCLUDED.name_ru, name_en = EXCLUDED.name_en, sort_order = EXCLUDED.sort_order`,
        [t.key, t.points, t.names.uz, t.names.ru, t.names.en, i],
      );
    }
    if (tiers.length) {
      const keys = tiers.map((t) => t.key);
      await this.pool.query(
        `DELETE FROM monthly_league_tiers WHERE tier_key NOT IN (${keys.map((_, i) => '$' + (i + 1)).join(',')})`,
        keys,
      );
    }
    return tiers;
  }

  async seedIfEmpty() {
    for (const item of DEFAULT_SHOP_ITEMS) {
      await this.pool.query(
        `INSERT INTO shop_items
          (id, slug, type, name_uz, name_ru, name_en, description_uz, description_ru, description_en,
           price_coins, image_url, frame_shape, css_class, css_config, is_active, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16)
         ON CONFLICT (slug) DO NOTHING`,
        [
          item.id, item.slug, item.type, item.nameUz, item.nameRu, item.nameEn,
          item.descriptionUz, item.descriptionRu, item.descriptionEn,
          item.priceCoins, item.imageUrl, item.frameShape, item.cssClass,
          JSON.stringify(item.cssConfig), item.isActive, item.sortOrder,
        ]
      );
    }
    const { rows } = await this.pool.query('SELECT COUNT(*)::int AS cnt FROM users');
    if (rows[0].cnt === 0) {
      const adminHash = await bcrypt.hash('AdminChess2026!', 10);
      const demoHash = await bcrypt.hash('Farzin2026!', 10);
      await this.pool.query(
        `INSERT INTO users (id, username, username_lower, email, password_hash, display_name, role, coins, rating, rating_deviation, games_played, games_won, equipped_frame_id, equipped_effect_id, preferred_lang)
         VALUES
         ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','admin_farzin','admin_farzin','admin@farzin.uz',$1,'Farzin Admin','admin',5000,1920,65,48,36,'11111111-1111-4111-8111-111111111001','22222222-2222-4222-8222-222222222001','uz'),
         ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','nodir_uz','nodir_uz','nodir@farzin.uz',$2,'Nodirbek GM','user',840,2145,48,112,84,'11111111-1111-4111-8111-111111111001','22222222-2222-4222-8222-222222222004','uz'),
         ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','samarkand_queen','samarkand_queen','madina@farzin.uz',$2,'Madina Registan','user',610,1988,52,89,61,'11111111-1111-4111-8111-111111111002','22222222-2222-4222-8222-222222222002','uz')
         ON CONFLICT DO NOTHING`,
        [adminHash, demoHash]
      );
    }
  }
  async findUserById(id) {
    const { rows } = await this.pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    return mapPgUser(rows[0]);
  }
  async findUserByEmail(email) {
    const { rows } = await this.pool.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1', [email]);
    return mapPgUser(rows[0]);
  }
  async findUserByUsername(username) {
    const { rows } = await this.pool.query('SELECT * FROM users WHERE username_lower = LOWER($1) LIMIT 1', [username]);
    return mapPgUser(rows[0]);
  }
  async findUserByGoogleSub(sub) {
    const { rows } = await this.pool.query('SELECT * FROM users WHERE google_sub = $1 LIMIT 1', [sub]);
    return mapPgUser(rows[0]);
  }
  async createUser(user) {
    const { rows } = await this.pool.query(
      INSERT_USER_SQL,
      [
        user.username,
        user.email,
        user.passwordHash || null,
        user.googleSub || null,
        user.displayName || user.username,
        user.avatarUrl || null,
        user.role || 'user',
        user.coins ?? 100,
        user.preferredLang || 'uz',
        user.country || null,
      ]
    );
    return mapPgUser(rows[0]);
  }
  async updateUser(id, patch) {
    const colMap = {
      bot: 'is_bot', botEnabled: 'bot_enabled', botLevel: 'bot_level', botElo: 'bot_elo',
      bio: 'bio',
      displayName: 'display_name',
      avatarUrl: 'avatar_url',
      googleSub: 'google_sub',
      passwordHash: 'password_hash',
      country: 'country',
      role: 'role',
      isBanned: 'is_banned',
      banReason: 'ban_reason',
      coins: 'coins',
      rating: 'rating',
      ratingDeviation: 'rating_deviation',
      volatility: 'volatility',
      gamesPlayed: 'games_played',
      gamesWon: 'games_won',
      gamesDrawn: 'games_drawn',
      gamesLost: 'games_lost',
      offlineGamesPlayed: 'offline_games_played',
      offlineWins: 'offline_wins',
      offlineDraws: 'offline_draws',
      offlineLosses: 'offline_losses',
      equippedFrameId: 'equipped_frame_id',
      equippedEffectId: 'equipped_effect_id',
      equippedAvatarId: 'equipped_avatar_id',
      equippedBackgroundId: 'equipped_background_id',
      preferredLang: 'preferred_lang',
      lastDailyBonusAt: 'last_daily_bonus_at',
      lastSeenAt: 'last_seen_at',
    };
    const sets = [];
    const vals = [];
    let idx = 1;
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'username') {
        sets.push(...usernameAssignments(idx));
        vals.push(v);
        idx += 1;
      } else if (k === 'email') {
        sets.push(`email = LOWER($${idx++})`);
        vals.push(v);
      } else if (colMap[k]) {
        sets.push(`${colMap[k]} = $${idx++}`);
        vals.push(v);
      }
    }
    if (!sets.length) return this.findUserById(id);
    vals.push(id);
    const { rows } = await this.pool.query(
      `UPDATE users SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
      vals
    );
    return mapPgUser(rows[0]);
  }
  async saveRefreshToken(rt) {
    await this.pool.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [rt.userId, rt.tokenHash, rt.familyId, rt.expiresAt, rt.ipAddress || null, rt.userAgent || null]
    );
  }
  async findRefreshToken(tokenHash) {
    const { rows } = await this.pool.query('SELECT * FROM refresh_tokens WHERE token_hash = $1 LIMIT 1', [tokenHash]);
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      tokenHash: r.token_hash,
      familyId: r.family_id,
      replacedByHash: r.replaced_by_hash,
      revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
      expiresAt: new Date(r.expires_at).toISOString(),
    };
  }
  async rotateRefreshToken(oldHash, newHash) {
    await this.pool.query(
      `UPDATE refresh_tokens SET replaced_by_hash = $2, revoked_at = NOW() WHERE token_hash = $1`,
      [oldHash, newHash]
    );
  }
  async revokeTokenFamily(familyId) {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL`,
      [familyId]
    );
  }
  async revokeUserRefreshTokens(userId) {
    await this.pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
  }
  mapFriendship(row) { return row && { id: row.id, requesterId: row.requester_id, addresseeId: row.addressee_id, status: row.status, createdAt: row.created_at }; }
  async getMonthlyPoints(ids, start, end) {
    if (!ids.length) return {};
    const { rows } = await this.pool.query(`SELECT uid, SUM(points)::int AS points FROM (
      SELECT white_id AS uid, CASE WHEN result = '1-0' THEN 3 WHEN result = '1/2-1/2' THEN 1 ELSE 0 END AS points FROM games WHERE white_id = ANY($1::uuid[]) AND rated = TRUE AND status = 'completed' AND ended_at >= $2 AND ended_at < $3
      UNION ALL
      SELECT black_id AS uid, CASE WHEN result = '0-1' THEN 3 WHEN result = '1/2-1/2' THEN 1 ELSE 0 END AS points FROM games WHERE black_id = ANY($1::uuid[]) AND rated = TRUE AND status = 'completed' AND ended_at >= $2 AND ended_at < $3
    ) results GROUP BY uid`, [ids, start, end]);
    return Object.fromEntries(rows.map((r) => [r.uid, Number(r.points)]));
  }
  async listFriendsWithUsers(userId) {
    const { rows } = await this.pool.query(`SELECT f.id AS friendship_id, f.requester_id, f.addressee_id, f.status AS friendship_status, f.created_at AS friendship_created_at, u.* FROM friendships f JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END WHERE f.requester_id = $1 OR f.addressee_id = $1 ORDER BY f.created_at DESC`, [userId]);
    return rows.map((r) => ({ id: r.friendship_id, requesterId: r.requester_id, addresseeId: r.addressee_id, status: r.friendship_status, createdAt: r.friendship_created_at, other: mapPgUser(r) }));
  }
  async deleteUser(id) { const { rowCount } = await this.pool.query('DELETE FROM users WHERE id = $1', [id]); return rowCount > 0; }
  async grantAdminCoins(id, amount, adminId) {
    const { rows } = await this.pool.query(`WITH changed AS (UPDATE users SET coins = coins + $2 WHERE id = $1 AND coins::bigint + $2::bigint <= 2147483647 RETURNING *), log AS (INSERT INTO coin_transactions (user_id, amount, reason, metadata) SELECT id, $2, 'admin_grant', jsonb_build_object('adminId', $3::text) FROM changed) SELECT * FROM changed`, [id, amount, adminId]);
    if (!rows.length) throw new Error('COIN_LIMIT');
    return mapPgUser(rows[0]);
  }
  async listFriendships(userId) {
    const { rows } = await this.pool.query('SELECT * FROM friendships WHERE requester_id = $1 OR addressee_id = $1 ORDER BY created_at DESC', [userId]);
    return rows.map((row) => this.mapFriendship(row));
  }
  async findFriendship(a, b) {
    const { rows } = await this.pool.query('SELECT * FROM friendships WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)', [a, b]);
    return this.mapFriendship(rows[0]) || null;
  }
  async createFriendship(a, b) {
    const { rows } = await this.pool.query("INSERT INTO friendships (requester_id, addressee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING *", [a, b]);
    return this.mapFriendship(rows[0]) || null;
  }
  async acceptFriendship(id, userId) {
    const { rows } = await this.pool.query("UPDATE friendships SET status = 'accepted' WHERE id = $1 AND addressee_id = $2 AND status = 'pending' RETURNING *", [id, userId]);
    return this.mapFriendship(rows[0]) || null;
  }
  async deleteFriendship(id, userId) {
    const { rowCount } = await this.pool.query('DELETE FROM friendships WHERE id = $1 AND (requester_id = $2 OR addressee_id = $2)', [id, userId]);
    return rowCount > 0;
  }
  async listShopItems(includeInactive = false) {
    const { rows } = await this.pool.query(
      `SELECT * FROM shop_items ${includeInactive ? '' : 'WHERE is_active = TRUE'} ORDER BY sort_order ASC, created_at ASC`
    );
    return rows.map(mapPgShopItem);
  }
  async findShopItemById(id) {
    const { rows } = await this.pool.query('SELECT * FROM shop_items WHERE id = $1 LIMIT 1', [id]);
    return mapPgShopItem(rows[0]);
  }
  async createShopItem(item) {
    const { rows } = await this.pool.query(
      `INSERT INTO shop_items
        (slug, type, name_uz, name_ru, name_en, description_uz, description_ru, description_en,
         price_coins, image_url, frame_shape, css_class, css_config, is_active, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15)
       RETURNING *`,
      [
        item.slug, item.type, item.nameUz, item.nameRu, item.nameEn,
        item.descriptionUz || '', item.descriptionRu || '', item.descriptionEn || '',
        item.priceCoins, item.imageUrl || null, item.frameShape || null, item.cssClass || null,
        JSON.stringify(item.cssConfig || {}), item.isActive ?? true, item.sortOrder ?? 100,
      ]
    );
    return mapPgShopItem(rows[0]);
  }
  async updateShopItem(id, patch) {
    const map = {
      nameUz: 'name_uz', nameRu: 'name_ru', nameEn: 'name_en',
      descriptionUz: 'description_uz', descriptionRu: 'description_ru', descriptionEn: 'description_en',
      priceCoins: 'price_coins', imageUrl: 'image_url', frameShape: 'frame_shape',
      cssClass: 'css_class', isActive: 'is_active', sortOrder: 'sort_order',
    };
    const sets = [];
    const vals = [];
    let i = 1;
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'cssConfig') {
        sets.push(`css_config = $${i++}::jsonb`);
        vals.push(JSON.stringify(v));
      } else if (map[k]) {
        sets.push(`${map[k]} = $${i++}`);
        vals.push(v);
      }
    }
    sets.push('updated_at = NOW()');
    vals.push(id);
    const { rows } = await this.pool.query(`UPDATE shop_items SET ${sets.join(', ')} WHERE id = $${i} RETURNING *`, vals);
    return mapPgShopItem(rows[0]);
  }
  async deleteShopItem(id) {
    await this.pool.query('UPDATE users SET equipped_frame_id = NULL WHERE equipped_frame_id = $1', [id]);
    await this.pool.query('UPDATE users SET equipped_effect_id = NULL WHERE equipped_effect_id = $1', [id]);
    await this.pool.query('UPDATE users SET equipped_avatar_id = NULL WHERE equipped_avatar_id = $1', [id]);
    await this.pool.query('UPDATE users SET equipped_background_id = NULL WHERE equipped_background_id = $1', [id]);
    const res = await this.pool.query('DELETE FROM shop_items WHERE id = $1', [id]);
    return res.rowCount > 0;
  }
  async getUserInventoryIds(userId) {
    const { rows } = await this.pool.query('SELECT item_id FROM user_inventory WHERE user_id = $1', [userId]);
    return rows.map((r) => r.item_id);
  }
  async purchaseItem(userId, item) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: inv } = await client.query(
        'SELECT 1 FROM user_inventory WHERE user_id = $1 AND item_id = $2',
        [userId, item.id]
      );
      if (inv.length > 0) throw new Error('ALREADY_OWNED');
      const { rows: upd } = await client.query(
        'UPDATE users SET coins = coins - $2 WHERE id = $1 AND coins >= $2 RETURNING *',
        [userId, item.priceCoins]
      );
      if (upd.length === 0) throw new Error('INSUFFICIENT_COINS');
      await client.query(
        'INSERT INTO user_inventory (user_id, item_id, price_paid) VALUES ($1, $2, $3)',
        [userId, item.id, item.priceCoins]
      );
      await client.query(
        'INSERT INTO coin_transactions (user_id, amount, reason, metadata) VALUES ($1, $2, $3, $4::jsonb)',
        [userId, -item.priceCoins, 'shop_purchase', JSON.stringify({ itemId: item.id, slug: item.slug })]
      );
      await client.query('COMMIT');
      return mapPgUser(upd[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  async recordCoinTx(userId, amount, reason, metadata = {}) {
    const { rows } = await this.pool.query(
      'UPDATE users SET coins = GREATEST(0, coins + $2) WHERE id = $1 RETURNING *',
      [userId, amount]
    );
    if (!rows[0]) return null;
    await this.pool.query(
      'INSERT INTO coin_transactions (user_id, amount, reason, metadata) VALUES ($1, $2, $3, $4::jsonb)',
      [userId, amount, reason, JSON.stringify(metadata)]
    );
    return mapPgUser(rows[0]);
  }
  async saveCompletedGame(game) {
    const { rows } = await this.pool.query(
      `INSERT INTO games
        (id, white_id, black_id, white_name, black_name, mode, variant, time_control, rated, status, result,
         termination, fen, pgn, moves_json, white_rating_before, black_rating_before,
         white_rating_after, black_rating_after, cheat_score, cheat_flagged, created_at, ended_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19,$20,$21,$22,$23)
       RETURNING *`,
      [
        game.id, game.whiteId || null, game.blackId || null, game.whiteName, game.blackName,
        game.mode, game.variant || 'standard', game.timeControl, game.rated, game.status, game.result, game.termination,
        game.fen, game.pgn, JSON.stringify(game.moves || []),
        game.whiteRatingBefore, game.blackRatingBefore, game.whiteRatingAfter, game.blackRatingAfter,
        game.cheatScore || 0, Boolean(game.cheatFlagged), game.createdAt, game.endedAt,
      ]
    );
    return mapPgGame(rows[0]);
  }
  async getGamesForUser(userId, limit = 20) {
    const { rows } = await this.pool.query(
      'SELECT * FROM games WHERE white_id = $1 OR black_id = $1 ORDER BY ended_at DESC LIMIT $2',
      [userId, limit]
    );
    return rows.map(mapPgGame);
  }
  async getGameById(id) {
    const { rows } = await this.pool.query('SELECT * FROM games WHERE id = $1 LIMIT 1', [id]);
    return mapPgGame(rows[0]);
  }
  async getGameAnalysis(id) {
    const { rows } = await this.pool.query('SELECT result FROM game_analysis WHERE game_id = $1 AND engine_version = $2', [id, ENGINE_VERSION]);
    return rows[0]?.result || null;
  }
  async saveGameAnalysis(id, result) {
    await this.pool.query(`INSERT INTO game_analysis (game_id, engine_version, result) VALUES ($1, $2, $3::jsonb)
      ON CONFLICT (game_id) DO UPDATE SET engine_version = EXCLUDED.engine_version, result = EXCLUDED.result, created_at = NOW()`, [id, ENGINE_VERSION, JSON.stringify(result)]);
  }
  async getLastRatingChanges(userIds) {
    if (!userIds.length) return {};
    const { rows } = await this.pool.query(
      `SELECT ids.uid, recent.before_rating, recent.after_rating
       FROM unnest($1::uuid[]) AS ids(uid)
       LEFT JOIN LATERAL (
         SELECT before_rating, after_rating FROM (
           SELECT id, ended_at, white_rating_before AS before_rating, white_rating_after AS after_rating
           FROM games WHERE white_id = ids.uid AND rated = TRUE AND status = 'completed' AND white_rating_before IS NOT NULL AND white_rating_after IS NOT NULL
           UNION ALL
           SELECT id, ended_at, black_rating_before AS before_rating, black_rating_after AS after_rating
           FROM games WHERE black_id = ids.uid AND rated = TRUE AND status = 'completed' AND black_rating_before IS NOT NULL AND black_rating_after IS NOT NULL
         ) changes ORDER BY ended_at DESC NULLS LAST, id DESC LIMIT 1
       ) recent ON TRUE`, [userIds]);
    return Object.fromEntries(rows.filter(r => r.before_rating != null && r.after_rating != null)
      .map(r => [r.uid, Math.round(Number(r.after_rating)) - Math.round(Number(r.before_rating))]));
  }
  async getLeaderboard(period = 'alltime', limit = 50) {
    const items = await this.listShopItems(true);
    const itemsMap = new Map(items.map((i) => [i.id, i]));
    if (period === 'alltime') {
      const { rows } = await this.pool.query(
        "SELECT * FROM users WHERE is_banned = FALSE AND is_bot = FALSE AND role <> 'admin' ORDER BY rating DESC, games_won DESC LIMIT $1",
        [limit]
      );
      return rows.map((r, idx) => {
        const u = mapPgUser(r);
        return {
          rank: idx + 1,
          id: u.id,
          username: u.username,
          displayName: u.displayName,
          avatarUrl: u.avatarUrl,
          rating: Math.round(u.rating),
          ratingDeviation: Math.round(u.ratingDeviation),
          gamesPlayed: u.gamesPlayed,
          gamesWon: u.gamesWon,
          periodWins: u.gamesWon,
          periodGames: u.gamesPlayed,
          periodDelta: 0,
          score: Math.round(u.rating),
          equippedFrame: u.equippedFrameId ? itemsMap.get(u.equippedFrameId) || null : null,
          equippedEffect: u.equippedEffectId ? itemsMap.get(u.equippedEffectId) || null : null,
          equippedAvatar: u.equippedAvatarId ? itemsMap.get(u.equippedAvatarId) || null : null,
        };
      });
    }
    const interval = period === 'weekly' ? '7 days' : '30 days';
    const { rows } = await this.pool.query(
      `WITH period_games AS (
         SELECT white_id AS uid,
                CASE WHEN result = '1-0' THEN 1 ELSE 0 END AS won,
                CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END AS draw,
                COALESCE(white_rating_after - white_rating_before, 0) AS delta
         FROM games WHERE rated = TRUE AND status = 'completed' AND ended_at >= NOW() - $1::interval AND white_id IS NOT NULL
         UNION ALL
         SELECT black_id AS uid,
                CASE WHEN result = '0-1' THEN 1 ELSE 0 END AS won,
                CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END AS draw,
                COALESCE(black_rating_after - black_rating_before, 0) AS delta
         FROM games WHERE rated = TRUE AND status = 'completed' AND ended_at >= NOW() - $1::interval AND black_id IS NOT NULL
       ), agg AS (
         SELECT uid, COUNT(*)::int AS p_games, SUM(won)::int AS p_wins, SUM(draw)::int AS p_draws, SUM(delta) AS p_delta
         FROM period_games GROUP BY uid
       )
       SELECT u.*, COALESCE(a.p_games,0) AS p_games, COALESCE(a.p_wins,0) AS p_wins, COALESCE(a.p_delta,0) AS p_delta,
              (u.rating * (0.7 + 0.3 * LEAST(1.0, COALESCE(a.p_games,0)/3.0)) + COALESCE(a.p_wins,0)*18 + COALESCE(a.p_draws,0)*6 + COALESCE(a.p_delta,0)*0.8) AS composite
       FROM users u LEFT JOIN agg a ON a.uid = u.id
       WHERE u.is_banned = FALSE AND u.is_bot = FALSE AND u.role <> 'admin'
       ORDER BY composite DESC
       LIMIT $2`,
      [interval, limit]
    );
    return rows.map((r, idx) => {
      const u = mapPgUser(r);
      return {
        rank: idx + 1,
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        rating: Math.round(u.rating),
        ratingDeviation: Math.round(u.ratingDeviation),
        gamesPlayed: u.gamesPlayed,
        gamesWon: u.gamesWon,
        periodWins: Number(r.p_wins || 0),
        periodGames: Number(r.p_games || 0),
        periodDelta: Math.round(Number(r.p_delta || 0)),
        score: Math.round(Number(r.composite || u.rating)),
        equippedFrame: u.equippedFrameId ? itemsMap.get(u.equippedFrameId) || null : null,
        equippedEffect: u.equippedEffectId ? itemsMap.get(u.equippedEffectId) || null : null,
        equippedAvatar: u.equippedAvatarId ? itemsMap.get(u.equippedAvatarId) || null : null,
      };
    });
  }
  async createReport(report) {
    const { rows } = await this.pool.query(
      `INSERT INTO reports (reporter_id, reported_user_id, game_id, category, details)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [report.reporterId || null, report.reportedUserId, report.gameId || null, report.category, report.details || '']
    );
    const r = rows[0];
    return {
      id: r.id,
      reporterId: r.reporter_id,
      reportedUserId: r.reported_user_id,
      gameId: r.game_id,
      category: r.category,
      details: r.details,
      status: r.status,
      adminNotes: r.admin_notes,
      resolvedBy: r.resolved_by,
      createdAt: new Date(r.created_at).toISOString(),
      resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
    };
  }
  async listReports(limit = 100) {
    const { rows } = await this.pool.query(
      `SELECT r.*, ru.username AS reported_username, COALESCE(su.username, 'anti-cheat') AS reporter_username
       FROM reports r
       LEFT JOIN users ru ON ru.id = r.reported_user_id
       LEFT JOIN users su ON su.id = r.reporter_id
       ORDER BY r.created_at DESC LIMIT $1`,
      [limit]
    );
    return rows.map((r) => ({
      id: r.id,
      reporterId: r.reporter_id,
      reportedUserId: r.reported_user_id,
      reportedUsername: r.reported_username || 'unknown',
      reporterUsername: r.reporter_username,
      gameId: r.game_id,
      category: r.category,
      details: r.details,
      status: r.status,
      adminNotes: r.admin_notes,
      resolvedBy: r.resolved_by,
      createdAt: new Date(r.created_at).toISOString(),
      resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
    }));
  }
  async updateReport(id, patch) {
    const { rows } = await this.pool.query(
      `UPDATE reports SET status = COALESCE($2, status), admin_notes = COALESCE($3, admin_notes),
       resolved_by = COALESCE($4, resolved_by), resolved_at = COALESCE($5, resolved_at)
       WHERE id = $1 RETURNING *`,
      [id, patch.status || null, patch.adminNotes || null, patch.resolvedBy || null, patch.resolvedAt || null]
    );
    return rows[0] || null;
  }
  async listUsersAdmin(query = '', limit = 100) {
    const q = `%${query.trim()}%`;
    const { rows } = await this.pool.query(
      `SELECT * FROM users WHERE username ILIKE $1 OR email ILIKE $1 OR display_name ILIKE $1
       ORDER BY created_at DESC LIMIT $2`,
      [q, limit]
    );
    return rows.map(mapPgUser);
  }
  async getAnalyticsAdmin() {
    const [{ rows: uRows }, { rows: gRows }, { rows: txRows }, { rows: rRows }, { rows: seriesRows }] =
      await Promise.all([
        this.pool.query(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '1 day')::int AS dau,
                  COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '7 days')::int AS wau
           FROM users`
        ),
        this.pool.query(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE ended_at >= NOW() - INTERVAL '1 day')::int AS today,
                  COUNT(*) FILTER (WHERE cheat_flagged = TRUE)::int AS flagged
           FROM games`
        ),
        this.pool.query(
          `SELECT COALESCE(SUM(ABS(amount)),0)::int AS spent FROM coin_transactions WHERE amount < 0 AND reason = 'shop_purchase'`
        ),
        this.pool.query(`SELECT COUNT(*)::int AS pending FROM reports WHERE status = 'pending'`),
        this.pool.query(
          `SELECT TO_CHAR(d::date, 'YYYY-MM-DD') AS date, COUNT(g.id)::int AS games
           FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, '1 day') d
           LEFT JOIN games g ON g.ended_at::date = d::date
           GROUP BY d ORDER BY d ASC`
        ),
      ]);
    return {
      totalUsers: uRows[0].total,
      dau: uRows[0].dau,
      wau: uRows[0].wau,
      totalGames: gRows[0].total,
      gamesToday: gRows[0].today,
      coinsSpentInShop: txRows[0].spent,
      pendingReports: rRows[0].pending,
      flaggedGames: gRows[0].flagged,
      last7Days: seriesRows,
    };
  }
  async saveUploadedAsset(asset) {
    const { rows } = await this.pool.query(
      `INSERT INTO uploaded_assets (owner_id, mime_type, width, height, data_base64)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [asset.ownerId || null, asset.mimeType, asset.width || null, asset.height || null, asset.dataBase64]
    );
    const r = rows[0];
    return {
      id: r.id,
      ownerId: r.owner_id,
      mimeType: r.mime_type,
      width: r.width,
      height: r.height,
      dataBase64: r.data_base64,
    };
  }
  async getUploadedAsset(id) {
    const { rows } = await this.pool.query('SELECT * FROM uploaded_assets WHERE id = $1 LIMIT 1', [id]);
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id,
      mimeType: r.mime_type,
      dataBase64: r.data_base64,
    };
  }
  async searchPlayers(query = '', limit = 25) {
    const items = await this.listShopItems(true);
    const itemsMap = new Map(items.map((i) => [i.id, i]));
    const clean = String(query || '').trim();
    const qLike = `%${clean}%`;
    const { rows } = await this.pool.query(
      `WITH ranked AS (
         SELECT id, ROW_NUMBER() OVER (ORDER BY rating DESC, games_won DESC) AS rank
         FROM users WHERE is_banned = FALSE AND is_bot = FALSE AND role <> 'admin'
       )
       SELECT u.*, r.rank
       FROM users u
       LEFT JOIN ranked r ON r.id = u.id
       WHERE ((u.role = 'admin' AND $1 <> '' AND LOWER(u.username) = LOWER($1)) OR (u.role <> 'admin' AND ($1 <> '' OR u.is_banned = FALSE) AND ($1 = '' OR u.username ILIKE $2 OR u.display_name ILIKE $2)))
       ORDER BY
         CASE WHEN LOWER(u.username) = LOWER($1) THEN 0
              WHEN LOWER(u.username) LIKE LOWER($1) || '%' THEN 1
              ELSE 2 END,
         u.rating DESC
       LIMIT $3`,
      [clean, qLike, limit]
    );
    return rows.map((row) => {
      const u = mapPgUser(row);
      return {
        id: u.id,
        rank: Number(row.rank || 0),
        isBanned: Boolean(u.isBanned),
        country: u.country || null,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        rating: Math.round(u.rating),
        gamesPlayed: u.gamesPlayed,
        gamesWon: u.gamesWon,
        gamesDrawn: u.gamesDrawn,
        gamesLost: u.gamesLost,
        offlineGamesPlayed: u.offlineGamesPlayed,
        offlineWins: u.offlineWins,
        lastSeenAt: u.lastSeenAt,
        equippedFrame: u.equippedFrameId ? itemsMap.get(u.equippedFrameId) || null : null,
        equippedEffect: u.equippedEffectId ? itemsMap.get(u.equippedEffectId) || null : null,
        equippedAvatar: u.equippedAvatarId ? itemsMap.get(u.equippedAvatarId) || null : null,
      };
    });
  }
  async getUserRank(userId) {
    const { rows } = await this.pool.query(
      `SELECT rank FROM (
         SELECT id, ROW_NUMBER() OVER (ORDER BY rating DESC, games_won DESC) AS rank
         FROM users WHERE is_banned = FALSE AND is_bot = FALSE AND role <> 'admin'
       ) t WHERE id = $1 LIMIT 1`,
      [userId]
    );
    return rows[0] ? Number(rows[0].rank) : null;
  }
  async getOfflineGamesForUser(userId, limit = 30) {
    const { rows } = await this.pool.query(
      `SELECT * FROM offline_synced_games WHERE user_id = $1 ORDER BY ended_at DESC LIMIT $2`,
      [userId, limit]
    );
    return rows.map((r) => ({
      id: r.id,
      clientGameId: r.client_game_id,
      mode: r.mode,
      whiteName: r.white_name,
      blackName: r.black_name,
      userColor: r.user_color,
      userOutcome: r.user_outcome,
      result: r.result,
      termination: r.termination,
      moveCount: Number(r.move_count || 0),
      pgn: r.pgn,
      fen: r.fen,
      endedAt: new Date(r.ended_at).toISOString(),
      syncedAt: new Date(r.synced_at).toISOString(),
    }));
  }

}

let db = new LocalJsonStore(path.join(__dirname, '.dev-store.json'));
let dbMode = 'local-json';
let mongoAnalysis = null;
let chatStore = new MemoryChatStore();
let chatStoreMode = 'memory';

async function initDatabase() {
  if (!DATABASE_URL) {
    await db.seedIfEmpty();
    console.log('[DB] DATABASE_URL not set -> using persistent local JSON dev store (.dev-store.json).');
    return;
  }
  const useSsl = DATABASE_URL.includes('neon.tech') || DATABASE_URL.includes('sslmode=require') || IS_PROD;
  const pool = new Pool({
    connectionString: DATABASE_URL,
    max: 10, // Keep conservative for Neon pooled connections
    idleTimeoutMillis: 30_000, // Allows Neon compute to scale to zero when idle
    connectionTimeoutMillis: 10_000,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });
  pool.on('error', (err) => console.error('[PG POOL]', err.message));
  const pgStore = new PostgresStore(pool);
  await pgStore.initSchema();
  await pgStore.seedIfEmpty();
  db = pgStore;
  dbMode = 'neon-postgres';
  console.log('[DB] Connected to PostgreSQL (Neon pooler ready).');
}

// ============================================================================
// SECTION 3: SECURITY MIDDLEWARE, RATE LIMITING & BINARY IMAGE VALIDATORS
// ============================================================================
// Future split -> src/middleware/security.js, src/utils/imageValidator.js

const app = express();
app.set('trust proxy', 1);

// Opt-in diagnostics: never log URLs, payloads, user IDs, SQL, or tokens.
// Handler timings include awaited I/O; they are not network round-trip times.
const PERF_LOG = process.env.PERF_LOG === '1';
function logPerf(kind, name, started) {
  if (!PERF_LOG) return;
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  console.log(`[perf] ${kind} ${name} ${ms.toFixed(2)}ms`);
}
if (PERF_LOG) {
  app.use((req, res, next) => {
    const started = process.hrtime.bigint();
    res.on('finish', () => logPerf('http', `${req.method} ${req.route?.path || 'unmatched'} ${res.statusCode}`, started));
    next();
  });
}


app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allow pages.dev SPA to display /api/uploads images
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // Needed for Google Sign-In popup
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (isOriginAllowed(origin)) return callback(null, true);
      return callback(new Error('CORS_NOT_ALLOWED'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Refresh-Mode'],
  })
);

app.use(compression());
app.use(express.json({ limit: '8mb' }));
app.use(cookieParser());

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'RATE_LIMITED', message: 'Too many requests, slow down.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AUTH_RATE_LIMITED', message: 'Too many auth attempts. Wait 15 minutes.' },
});

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'UPLOAD_RATE_LIMITED', message: 'Too many image uploads.' },
});

app.use('/api/', apiLimiter);

// Socket IDs belong to one server process. Keep their rate limits local so a
// remote Redis round-trip never delays a move; reconnects receive a new ID.
async function allowSocketEvent(scopeKey, maxEvents, windowSec) {
  const key = `rl:ws:${scopeKey}`;
  const count = await memoryRedisFallback.incr(key);
  if (count === 1) await memoryRedisFallback.expire(key, windowSec);
  return count <= maxEvents;
}

// Parse PNG / GIF / JPEG / WEBP header bytes directly in pure Node without native deps
function inspectImageBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at offsets 16 and 20
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF: GIF87a / GIF89a
  const hdr6 = buf.subarray(0, 6).toString('ascii');
  if (hdr6 === 'GIF87a' || hdr6 === 'GIF89a') {
    return { mime: 'image/gif', width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // WEBP: RIFF....WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    const chunk = buf.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8X' && buf.length >= 30) {
      const w = 1 + buf.readUIntLE(24, 3);
      const h = 1 + buf.readUIntLE(27, 3);
      return { mime: 'image/webp', width: w, height: h };
    }
    if (chunk === 'VP8L' && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      const w = (bits & 0x3fff) + 1;
      const h = ((bits >> 14) & 0x3fff) + 1;
      return { mime: 'image/webp', width: w, height: h };
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      const w = buf.readUInt16LE(26) & 0x3fff;
      const h = buf.readUInt16LE(28) & 0x3fff;
      return { mime: 'image/webp', width: w, height: h };
    }
    return { mime: 'image/webp', width: null, height: null };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const height = buf.readUInt16BE(offset + 5);
        const width = buf.readUInt16BE(offset + 7);
        return { mime: 'image/jpeg', width, height };
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const len = buf.readUInt16BE(offset + 2);
      if (len < 2) break;
      offset += 2 + len;
    }
    return { mime: 'image/jpeg', width: null, height: null };
  }
  return null;
}

const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

async function uploadImageToHost(buffer, info, ownerId, label) {
  if (IMGBB_API_KEY) {
    try {
      const form = new FormData();
      form.append('image', buffer.toString('base64'));
      form.append('name', label);
      const resp = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(IMGBB_API_KEY)}`, {
        method: 'POST',
        body: form,
      });
      const json = await resp.json();
      if (resp.ok && json?.success && json?.data?.url) {
        return {
          // Use ImgBB's original file URL, not its display/thumbnail variant (important for APNG).
          url: json.data.url || json.data.display_url,
          provider: 'imgbb',
          width: info.width,
          height: info.height,
        };
      }
      console.warn('[IMGBB FALLBACK]', json?.error?.message || `HTTP ${resp.status}`);
    } catch (err) {
      console.warn('[IMGBB FALLBACK]', err.message);
    }
  }
  // Local/dev asset fallback stored cleanly in DB and served via /api/uploads/:id
  const saved = await db.saveUploadedAsset({
    ownerId,
    mimeType: info.mime,
    width: info.width,
    height: info.height,
    dataBase64: buffer.toString('base64'),
  });
  return {
    url: `/api/uploads/${saved.id}`,
    provider: 'local-db',
    width: info.width,
    height: info.height,
  };
}

// ============================================================================
// SECTION 4: AUTH SERVICE & ROUTES (EMAIL/PW, GOOGLE OAUTH, JWT + ROTATION)
// ============================================================================
// Future split -> src/controllers/authController.js, src/middleware/auth.js

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, username: user.username, typ: 'access' },
    JWT_ACCESS_SECRET,
    { expiresIn: ACCESS_TTL_SEC }
  );
}

function signRefreshToken(userId, familyId) {
  return jwt.sign(
    { sub: userId, fid: familyId, jti: crypto.randomUUID(), typ: 'refresh' },
    JWT_REFRESH_SECRET,
    { expiresIn: REFRESH_TTL_SEC }
  );
}

function setRefreshCookie(req, res, token) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || IS_PROD;
  const origin = req.headers.origin || '';
  const isCrossSite = origin && !origin.includes('localhost') && !COOKIE_DOMAIN;
  res.cookie('farzin_rt', token, {
    httpOnly: true,
    secure: Boolean(isHttps || isCrossSite),
    sameSite: isCrossSite ? 'none' : 'lax',
    path: '/api/auth',
    domain: COOKIE_DOMAIN,
    maxAge: REFRESH_TTL_SEC * 1000,
  });
}

function clearRefreshCookie(req, res) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || IS_PROD;
  const origin = req.headers.origin || '';
  const isCrossSite = origin && !origin.includes('localhost') && !COOKIE_DOMAIN;
  res.clearCookie('farzin_rt', {
    httpOnly: true,
    secure: Boolean(isHttps || isCrossSite),
    sameSite: isCrossSite ? 'none' : 'lax',
    path: '/api/auth',
    domain: COOKIE_DOMAIN,
  });
}

// Monthly ranks are derived from completed rated games, in UTC calendar months.
// Cached briefly per process and fetched in batches so lists avoid N+1 queries.
// Liga konfiguratsiyasi keshi (admin saqlaganda yangilanadi).
let leagueTiersCache = null;
async function ensureLeagueTiers() {
  if (!leagueTiersCache) {
    try { leagueTiersCache = await db.getLeagueTiers(); } catch { leagueTiersCache = DEFAULT_LEAGUE_TIERS; }
  }
  return leagueTiersCache;
}

const monthlyRankCache = new Map();
async function getMonthlyRanks(ids) {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
  const unique = [...new Set(ids.filter(Boolean))];
  const missing = unique.filter((id) => { const c = monthlyRankCache.get(id); return !c || c.expires <= Date.now() || c.season !== start; });
  if (missing.length) {
    const points = await db.getMonthlyPoints(missing, start, end);
    for (const id of missing) {
      const score = points[id] || 0;
      const lgTiers = await ensureLeagueTiers();
      let tier = lgTiers[0].key;
      for (const t of lgTiers) if (score >= t.points) tier = t.key;
      if (monthlyRankCache.size >= 5000) monthlyRankCache.delete(monthlyRankCache.keys().next().value);
      monthlyRankCache.set(id, { season: start, expires: Date.now() + 60000, rank: { tier, points: score, season: start, endsAt: end } });
    }
  }
  return Object.fromEntries(unique.map((id) => [id, monthlyRankCache.get(id)?.rank]));
}

async function buildAuthUserPayload(user) {
  const monthlyRank = (await getMonthlyRanks([user.id]))[user.id];
  const [items, ownedIds] = await Promise.all([
    db.listShopItems(true),
    db.getUserInventoryIds(user.id),
  ]);
  const map = new Map(items.map((i) => [i.id, i]));
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    bot: Boolean(user.bot),
    displayName: user.displayName,
    bio: user.bio || '',
    avatarUrl: user.avatarUrl,
    country: user.country || null,
    monthlyRank,
    role: user.role,
    coins: user.coins,
    rating: Math.round(user.rating),
    ratingDeviation: Math.round(user.ratingDeviation),
    gamesPlayed: user.gamesPlayed,
    gamesWon: user.gamesWon,
    gamesDrawn: user.gamesDrawn,
    gamesLost: user.gamesLost,
    offlineGamesPlayed: user.offlineGamesPlayed || 0,
    offlineWins: user.offlineWins || 0,
    offlineDraws: user.offlineDraws || 0,
    offlineLosses: user.offlineLosses || 0,
    preferredLang: user.preferredLang,
    equippedFrameId: user.equippedFrameId || null,
    equippedEffectId: user.equippedEffectId || null,
    equippedAvatarId: user.equippedAvatarId || null,
    equippedBackgroundId: user.equippedBackgroundId || null,
    equippedFrame: user.equippedFrameId ? map.get(user.equippedFrameId) || null : null,
    equippedEffect: user.equippedEffectId ? map.get(user.equippedEffectId) || null : null,
    equippedAvatar: user.equippedAvatarId ? map.get(user.equippedAvatarId) || null : null,
    equippedBackground: user.equippedBackgroundId ? map.get(user.equippedBackgroundId) || null : null,
    ownedItemIds: ownedIds,
    ownedItems: ownedIds.map((id) => map.get(id)).filter(Boolean),
    canClaimDailyBonus:
      !user.lastDailyBonusAt ||
      Date.now() - new Date(user.lastDailyBonusAt).getTime() >= 20 * 60 * 60 * 1000,
    createdAt: user.createdAt,
  };
}

async function issueSession(req, res, user, existingFamilyId = null) {
  const familyId = existingFamilyId || crypto.randomUUID();
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user.id, familyId);
  await db.saveRefreshToken({
    userId: user.id,
    tokenHash: sha256(refreshToken),
    familyId,
    expiresAt: new Date(Date.now() + REFRESH_TTL_SEC * 1000).toISOString(),
    ipAddress: req.ip,
    userAgent: (req.headers['user-agent'] || '').slice(0, 200),
  });
  setRefreshCookie(req, res, refreshToken);
  const payload = await buildAuthUserPayload(user);
  // Note: refreshToken is also returned in JSON ONLY when client indicates cross-TLD hybrid fallback
  // (e.g. Safari ITP blocking third-party cookies across *.pages.dev and API host).
  return {
    accessToken,
    refreshToken,
    user: payload,
  };
}

async function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'UNAUTHORIZED' });
  try {
    const decoded = jwt.verify(token, JWT_ACCESS_SECRET);
    if (decoded.typ !== 'access') return res.status(401).json({ error: 'INVALID_TOKEN_TYPE' });
    const user = await db.findUserById(decoded.sub);
    if (!user) return res.status(401).json({ error: 'USER_NOT_FOUND' });
    if (user.isBanned) return res.status(403).json({ error: 'ACCOUNT_BANNED', reason: user.banReason || '' });
    req.user = user;
    if (Date.now() - new Date(user.lastSeenAt).getTime() >= 5 * 60 * 1000) db.updateUser(user.id, { lastSeenAt: new Date().toISOString() }).catch(() => {});
    next();
  } catch {
    return res.status(401).json({ error: 'TOKEN_EXPIRED_OR_INVALID' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'ADMIN_REQUIRED' });
  }
  next();
}

const countrySchema = z.string().length(2).refine((value) => countries.isValid(value.toUpperCase())).transform((value) => value.toUpperCase());
const registerSchema = z.object({
  username: z.string().trim().min(4).max(20).regex(/^[a-zA-Z0-9_]+$/),
  email: z.string().trim().email().max(255).transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(2).max(40).optional(),
  preferredLang: z.enum(['uz', 'ru', 'en']).optional(),
  country: countrySchema,
});

function getUserUniqueConflict(err) {
  if (err?.code !== '23505') return null;
  const constraint = `${err.constraint || ''} ${err.detail || ''}`.toLowerCase();
  if (constraint.includes('email')) return 'EMAIL_EXISTS';
  if (constraint.includes('username')) return 'USERNAME_EXISTS';
  return null;
}

// Availability is advisory; the unique constraint remains authoritative at registration/update.
const usernameCheckLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'RATE_LIMITED' } });
app.get('/api/auth/username-available', usernameCheckLimiter, async (req, res) => {
  const username = typeof req.query.username === 'string' ? req.query.username : '';
  if (!/^[a-zA-Z0-9_]{4,20}$/.test(username)) return res.status(400).json({ error: 'VALIDATION_ERROR' });
  try { res.set('Cache-Control', 'no-store').json({ available: !(await db.findUserByUsername(username)) }); }
  catch { res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});

app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
    }
    const { username, email, password, displayName, preferredLang, country } = parsed.data;
    if (await db.findUserByEmail(email)) {
      return res.status(409).json({ error: 'EMAIL_EXISTS' });
    }
    if (await db.findUserByUsername(username)) {
      return res.status(409).json({ error: 'USERNAME_EXISTS' });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await db.createUser({
      username,
      email,
      passwordHash,
      country,
      displayName: displayName || username,
      coins: 100,
      preferredLang: preferredLang || 'uz',
    });
    const session = await issueSession(req, res, user);
    return res.status(201).json(session);
  } catch (err) {
    const conflict = getUserUniqueConflict(err);
    if (conflict) return res.status(409).json({ error: conflict });
    console.error('[AUTH REGISTER]', err);
    return res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

const loginSchema = z.object({
  identifier: z.string().trim().min(2).max(255), // email or username
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'VALIDATION_ERROR' });
    }
    const { identifier, password } = parsed.data;
    const user = identifier.includes('@')
      ? await db.findUserByEmail(identifier)
      : await db.findUserByUsername(identifier);
    if (!user || user.bot || !user.passwordHash) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }
    if (user.isBanned) {
      return res.status(403).json({ error: 'ACCOUNT_BANNED', reason: user.banReason || '' });
    }
    await db.updateUser(user.id, { lastSeenAt: new Date().toISOString() });
    const session = await issueSession(req, res, user);
    return res.json(session);
  } catch (err) {
    console.error('[AUTH LOGIN]', err);
    return res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

// Short-lived QR login requests are process-local: use a single server instance.
// The approval secret travels only in the URL fragment; the polling secret never
// leaves the requesting device. No session is issued until explicit approval.
const qrLoginRequests = new Map();
const QR_TTL_MS = 2 * 60 * 1000;
function pruneQrLogins() {
  const now = Date.now();
  for (const [id, request] of qrLoginRequests) if (request.expiresAt <= now) qrLoginRequests.delete(id);
}
app.post('/api/auth/qr/start', authLimiter, (req, res) => {
  pruneQrLogins();
  if (qrLoginRequests.size >= 500) return res.status(503).json({ error: 'QR_BUSY' });
  const id = crypto.randomBytes(16).toString('hex');
  const approval = crypto.randomBytes(32).toString('hex');
  const poll = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + QR_TTL_MS;
  qrLoginRequests.set(id, { approvalHash: sha256(approval), pollHash: sha256(poll), expiresAt, userId: null });
  res.set('Cache-Control', 'no-store').json({ id, approval, poll, expiresAt });
});
app.post('/api/auth/qr/approve', authLimiter, requireAuth, (req, res) => {
  pruneQrLogins();
  const { id, approval } = req.body || {};
  const request = typeof id === 'string' ? qrLoginRequests.get(id) : null;
  if (!request || typeof approval !== 'string' || sha256(approval) !== request.approvalHash || request.userId) {
    return res.status(400).json({ error: 'QR_INVALID_OR_EXPIRED' });
  }
  request.userId = req.user.id;
  request.passwordStamp = sha256(req.user.passwordHash || '');
  res.set('Cache-Control', 'no-store').json({ ok: true });
});
app.post('/api/auth/qr/poll', async (req, res) => {
  pruneQrLogins();
  const { id, poll } = req.body || {};
  const request = typeof id === 'string' ? qrLoginRequests.get(id) : null;
  res.set('Cache-Control', 'no-store');
  if (!request || typeof poll !== 'string' || sha256(poll) !== request.pollHash) {
    return res.status(400).json({ error: 'QR_INVALID_OR_EXPIRED' });
  }
  if (!request.userId) return res.json({ status: 'pending' });
  // Consume synchronously before any await: concurrent polls cannot both issue sessions.
  qrLoginRequests.delete(id);
  try {
    const user = await db.findUserById(request.userId);
    if (!user || user.isBanned || sha256(user.passwordHash || '') !== request.passwordStamp) return res.status(403).json({ error: 'USER_UNAVAILABLE' });
    res.json({ status: 'approved', ...(await issueSession(req, res, user)) });
  } catch (err) {
    console.error('[QR LOGIN]', err.message);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/auth/change-password', authLimiter, requireAuth, async (req, res) => {
  try {
    const parsed = z.object({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(8).max(128) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'VALIDATION_ERROR' });
    if (!req.user.passwordHash) return res.status(400).json({ error: 'PASSWORD_NOT_SET' });
    if (!(await bcrypt.compare(parsed.data.currentPassword, req.user.passwordHash))) return res.status(400).json({ error: 'INVALID_CURRENT_PASSWORD' });
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    const user = await db.updateUser(req.user.id, { passwordHash });
    await db.revokeUserRefreshTokens(user.id);
    res.json(await issueSession(req, res, user));
  } catch (err) {
    console.error('[CHANGE PASSWORD]', err.message);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/auth/google', authLimiter, async (req, res) => {
  try {
    const { credential, preferredLang, country } = req.body || {};
    if (!credential || typeof credential !== 'string') {
      return res.status(400).json({ error: 'MISSING_GOOGLE_CREDENTIAL' });
    }
    if (!googleClient || !GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        error: 'GOOGLE_OAUTH_NOT_CONFIGURED',
        message: 'Set GOOGLE_CLIENT_ID on server to verify Google ID tokens.',
      });
    }
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email || !payload.email_verified) {
      return res.status(401).json({ error: 'GOOGLE_EMAIL_UNVERIFIED' });
    }
    let user = await db.findUserByGoogleSub(payload.sub);
    if (!user) {
      const byEmail = await db.findUserByEmail(payload.email);
      if (byEmail) {
        user = await db.updateUser(byEmail.id, {
          googleSub: payload.sub,
          avatarUrl: byEmail.avatarUrl || payload.picture || null,
        });
      } else {
        const parsedCountry = countrySchema.safeParse(country);
        if (!parsedCountry.success) return res.status(400).json({ error: 'COUNTRY_REQUIRED' });
        const baseName = (payload.email.split('@')[0] || 'player')
          .replace(/[^a-zA-Z0-9_]/g, '_')
          .slice(0, 14);
        let candidate = baseName.length >= 4 ? baseName : `user_${baseName}`;
        let tries = 0;
        while (await db.findUserByUsername(candidate)) {
          tries += 1;
          candidate = `${baseName.slice(0, 13)}_${Math.floor(100 + Math.random() * 900)}`;
          if (tries > 10) break;
        }
        user = await db.createUser({
          username: candidate,
          email: payload.email,
          googleSub: payload.sub,
          country: parsedCountry.data,
          displayName: (payload.name || candidate).slice(0, 40),
          avatarUrl: payload.picture || null,
          coins: 100,
          preferredLang: ['uz', 'ru', 'en'].includes(preferredLang) ? preferredLang : 'uz',
        });
      }
    }
    if (user.isBanned) {
      return res.status(403).json({ error: 'ACCOUNT_BANNED', reason: user.banReason || '' });
    }
    const session = await issueSession(req, res, user);
    return res.json(session);
  } catch (err) {
    console.error('[AUTH GOOGLE]', err.message);
    return res.status(401).json({ error: 'GOOGLE_TOKEN_INVALID' });
  }
});

app.post('/api/auth/refresh', authLimiter, async (req, res) => {
  try {
    const rawToken = req.cookies?.farzin_rt || req.body?.refreshToken;
    if (!rawToken || typeof rawToken !== 'string') {
      return res.status(401).json({ error: 'NO_REFRESH_TOKEN' });
    }
    let decoded;
    try {
      decoded = jwt.verify(rawToken, JWT_REFRESH_SECRET);
    } catch {
      clearRefreshCookie(req, res);
      return res.status(401).json({ error: 'INVALID_REFRESH_TOKEN' });
    }
    const tokenHash = sha256(rawToken);
    const stored = await db.findRefreshToken(tokenHash);
    if (!stored) {
      clearRefreshCookie(req, res);
      return res.status(401).json({ error: 'REFRESH_TOKEN_UNKNOWN' });
    }
    // Reuse detection: if an already-rotated or revoked refresh token is presented, revoke whole family
    if (stored.revokedAt || stored.replacedByHash) {
      await db.revokeTokenFamily(stored.familyId);
      clearRefreshCookie(req, res);
      return res.status(401).json({ error: 'REFRESH_TOKEN_REUSE_DETECTED' });
    }
    if (new Date(stored.expiresAt).getTime() <= Date.now()) {
      await db.revokeTokenFamily(stored.familyId);
      clearRefreshCookie(req, res);
      return res.status(401).json({ error: 'REFRESH_TOKEN_EXPIRED' });
    }
    const user = await db.findUserById(decoded.sub);
    if (!user || user.isBanned) {
      await db.revokeTokenFamily(stored.familyId);
      clearRefreshCookie(req, res);
      return res.status(401).json({ error: 'USER_UNAVAILABLE' });
    }
    const session = await issueSession(req, res, user, stored.familyId);
    await db.rotateRefreshToken(tokenHash, sha256(session.refreshToken));
    return res.json(session);
  } catch (err) {
    console.error('[AUTH REFRESH]', err);
    return res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const rawToken = req.cookies?.farzin_rt || req.body?.refreshToken;
    if (rawToken && typeof rawToken === 'string') {
      const stored = await db.findRefreshToken(sha256(rawToken));
      if (stored) await db.revokeTokenFamily(stored.familyId);
    }
  } catch {
    // best-effort revoke
  }
  clearRefreshCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  const payload = await buildAuthUserPayload(req.user);
  res.json({ user: payload });
});

// ============================================================================
// SECTION 5: GLICKO-2 RATING ENGINE & HEURISTIC ANTI-CHEAT TELEMETRY
// ============================================================================
// Future split -> src/services/glicko2.js, src/services/antiCheat.js

const GLICKO_SCALE = 173.7178;
const GLICKO_TAU = 0.5;

function glickoG(phi) {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function glickoE(mu, muJ, phiJ) {
  return 1 / (1 + Math.exp(-glickoG(phiJ) * (mu - muJ)));
}

function computeGlicko2Single(player, opponent, score) {
  const mu = (player.rating - 1500) / GLICKO_SCALE;
  const phi = player.ratingDeviation / GLICKO_SCALE;
  const sigma = player.volatility || 0.06;

  const muJ = (opponent.rating - 1500) / GLICKO_SCALE;
  const phiJ = opponent.ratingDeviation / GLICKO_SCALE;

  const gJ = glickoG(phiJ);
  const eJ = glickoE(mu, muJ, phiJ);
  const v = 1 / (gJ * gJ * eJ * (1 - eJ));
  const delta = v * gJ * (score - eJ);

  const a = Math.log(sigma * sigma);
  const f = (x) => {
    const ex = Math.exp(x);
    const num1 = ex * (delta * delta - phi * phi - v - ex);
    const den1 = 2 * Math.pow(phi * phi + v + ex, 2);
    return num1 / den1 - (x - a) / (GLICKO_TAU * GLICKO_TAU);
  };

  let A = a;
  let B;
  if (delta * delta > phi * phi + v) {
    B = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    while (f(a - k * GLICKO_TAU) < 0 && k < 50) k += 1;
    B = a - k * GLICKO_TAU;
  }

  let fA = f(A);
  let fB = f(B);
  const eps = 1e-6;
  let guard = 0;
  while (Math.abs(B - A) > eps && guard++ < 40) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA = fA / 2;
    }
    B = C;
    fB = fC;
  }

  const newSigma = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + newSigma * newSigma);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * gJ * (score - eJ);

  return {
    rating: Math.max(100, Math.min(3400, newMu * GLICKO_SCALE + 1500)),
    ratingDeviation: Math.max(35, Math.min(350, newPhi * GLICKO_SCALE)),
    volatility: newSigma,
  };
}

// Fast server-side heuristic material+mobility evaluator used for move telemetry
const PIECE_VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

function quickStaticEval(chess, perspective) {
  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const val = PIECE_VAL[sq.type] || 0;
      const centerBonus = (r >= 2 && r <= 5 && c >= 2 && c <= 5) ? 12 : 0;
      score += sq.color === perspective ? val + centerBonus : -(val + centerBonus);
    }
  }
  return score;
}

function evaluateMoveTelemetry(preFen, playedUci) {
  try {
    const chess = new Chess(preFen);
    const turn = chess.turn();
    const legal = chess.moves({ verbose: true });
    if (legal.length <= 2) return { legalCount: legal.length, matchedTopHeuristic: false };

    let bestScore = -Infinity;
    let bestUci = '';
    const sample = legal.slice(0, 38); // bounded for O(1) server CPU safety
    for (const mv of sample) {
      chess.move(mv);
      let s;
      if (chess.isCheckmate()) {
        s = 99999;
      } else {
        s = quickStaticEval(chess, turn) + (chess.isCheck() ? 35 : 0) + (mv.captured ? 25 : 0);
      }
      chess.undo();
      if (s > bestScore) {
        bestScore = s;
        bestUci = `${mv.from}${mv.to}${mv.promotion || ''}`;
      }
    }
    return {
      legalCount: legal.length,
      matchedTopHeuristic: bestUci === playedUci,
    };
  } catch {
    return { legalCount: 0, matchedTopHeuristic: false };
  }
}

function analyzeSideAntiCheat(moves, color) {
  const sideMoves = moves.filter((m) => m.color === color && m.ply > 6);
  if (sideMoves.length < 10) return { score: 0, flagged: false, details: '' };

  const times = sideMoves.map((m) => Math.max(50, Math.min(60000, m.thinkMs || 1500)));
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const variance = times.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / times.length;
  const stdDev = Math.sqrt(variance);

  const complexFast = sideMoves.filter((m) => (m.legalCount || 0) >= 24 && (m.thinkMs || 0) < 950).length;
  const topMatchRate = sideMoves.filter((m) => m.matchedTopHeuristic).length / sideMoves.length;

  let score = 0;
  if (stdDev < 240 && mean < 1800) score += 35; // Metronomic bot-like pacing
  if (complexFast / sideMoves.length > 0.45) score += 30;
  if (topMatchRate > 0.72) score += 35;
  score = Math.min(100, Math.round(score));

  return {
    score,
    flagged: score >= 72,
    details: `n=${sideMoves.length}, mean=${Math.round(mean)}ms, std=${Math.round(stdDev)}ms, fastComplex=${complexFast}, topHeuristic=${Math.round(topMatchRate * 100)}%`,
  };
}

// ============================================================================
// SECTION 6: ECONOMY, SHOP, AVATAR UPLOAD (IMGBB PROXY) & USER PROFILE ROUTES
// ============================================================================
// Future split -> src/controllers/shopController.js, src/controllers/userController.js

app.get('/api/health', async (_req, res) => {
  res.json({
    ok: true,
    db: dbMode,
    redis: redisMode,
    activeGames: liveGames.size,
    onlineSockets: io.engine.clientsCount,
    uptimeSec: Math.round(process.uptime()),
  });
});

app.get('/api/uploads/:id', async (req, res) => {
  try {
    const asset = await db.getUploadedAsset(req.params.id);
    if (!asset) return res.status(404).end();
    const buf = Buffer.from(asset.dataBase64, 'base64');
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.status(404).end();
  }
});

app.get('/api/shop', async (req, res) => {
  try {
    const type = req.query.type;
    const all = await db.listShopItems(false);
    const items = ['frame', 'effect', 'avatar', 'background'].includes(type) ? all.filter((i) => i.type === type) : all;
    res.json({ items });
  } catch (err) {
    console.error('[SHOP LIST]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/shop/buy/:itemId', requireAuth, async (req, res) => {
  try {
    const item = await db.findShopItemById(req.params.itemId);
    if (!item || !item.isActive) {
      return res.status(404).json({ error: 'ITEM_NOT_FOUND' });
    }
    const updatedUser = await db.purchaseItem(req.user.id, item);
    // Auto-equip newly purchased item for crisp mobile UX
    const equipPatch =
      item.type === 'frame'
        ? { equippedFrameId: item.id }
        : item.type === 'background'
          ? { equippedBackgroundId: item.id }
        : item.type === 'avatar'
          ? { equippedAvatarId: item.id }
          : { equippedEffectId: item.id };
    const finalUser = await db.updateUser(updatedUser.id, equipPatch);
    res.json({ user: await buildAuthUserPayload(finalUser), purchasedItem: item });
  } catch (err) {
    if (err.message === 'ALREADY_OWNED') return res.status(409).json({ error: 'ALREADY_OWNED' });
    if (err.message === 'INSUFFICIENT_COINS') return res.status(400).json({ error: 'INSUFFICIENT_COINS' });
    console.error('[SHOP BUY]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/users/me/equip', requireAuth, async (req, res) => {
  try {
    const { type, itemId } = req.body || {};
    if (!['frame', 'effect', 'avatar', 'background'].includes(type)) {
      return res.status(400).json({ error: 'INVALID_TYPE' });
    }
    if (itemId !== null && itemId !== undefined) {
      const owned = await db.getUserInventoryIds(req.user.id);
      if (!owned.includes(itemId)) {
        return res.status(403).json({ error: 'ITEM_NOT_OWNED' });
      }
      const item = await db.findShopItemById(itemId);
      if (!item || item.type !== type) {
        return res.status(400).json({ error: 'ITEM_TYPE_MISMATCH' });
      }
    }
    const patch =
      type === 'frame'
        ? { equippedFrameId: itemId || null }
        : type === 'background'
          ? { equippedBackgroundId: itemId || null }
        : type === 'avatar'
          ? { equippedAvatarId: itemId || null }
          : { equippedEffectId: itemId || null };
    const updated = await db.updateUser(req.user.id, patch);
    res.json({ user: await buildAuthUserPayload(updated) });
  } catch (err) {
    console.error('[EQUIP]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/users/me/daily-bonus', requireAuth, async (req, res) => {
  try {
    const last = req.user.lastDailyBonusAt ? new Date(req.user.lastDailyBonusAt).getTime() : 0;
    if (Date.now() - last < 20 * 60 * 60 * 1000) {
      return res.status(429).json({ error: 'DAILY_BONUS_ALREADY_CLAIMED' });
    }
    const updated = await db.recordCoinTx(req.user.id, 25, 'daily_bonus', {});
    const finalUser = await db.updateUser(updated.id, { lastDailyBonusAt: new Date().toISOString() });
    res.json({ awarded: 25, user: await buildAuthUserPayload(finalUser) });
  } catch (err) {
    console.error('[DAILY BONUS]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.patch('/api/users/me', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      username: z.string().trim().min(4).max(20).regex(/^[a-zA-Z0-9_]+$/).optional(),
      email: z.string().trim().email().max(255).transform((value) => value.toLowerCase()).optional(),
      bio: z.string().trim().max(500).optional(),
      country: countrySchema.optional(),
      displayName: z.string().trim().min(2).max(40).optional(),
      preferredLang: z.enum(['uz', 'ru', 'en']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });

    if (parsed.data.username) {
      const existing = await db.findUserByUsername(parsed.data.username);
      if (existing && existing.id !== req.user.id) {
        return res.status(409).json({ error: 'USERNAME_EXISTS' });
      }
    }
    if (parsed.data.email) {
      const existing = await db.findUserByEmail(parsed.data.email);
      if (existing && existing.id !== req.user.id) {
        return res.status(409).json({ error: 'EMAIL_EXISTS' });
      }
    }

    const updated = await db.updateUser(req.user.id, parsed.data);
    res.json({ user: await buildAuthUserPayload(updated) });
  } catch (err) {
    const conflict = getUserUniqueConflict(err);
    if (conflict) return res.status(409).json({ error: conflict });
    console.error('[PROFILE PATCH]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/users/me/avatar', requireAuth, uploadLimiter, uploadMemory.single('avatar'), async (req, res) => {
  try {
    let buffer = req.file?.buffer;
    if (!buffer && typeof req.body?.imageData === 'string') {
      const match = req.body.imageData.match(/^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/);
      if (match) buffer = Buffer.from(match[1], 'base64');
    }
    if (!buffer || buffer.length === 0) {
      return res.status(400).json({ error: 'MISSING_IMAGE' });
    }
    if (buffer.length > 4 * 1024 * 1024) {
      return res.status(400).json({ error: 'IMAGE_TOO_LARGE', maxBytes: 4 * 1024 * 1024 });
    }
    const info = inspectImageBuffer(buffer);
    if (!info) {
      return res.status(400).json({ error: 'UNSUPPORTED_IMAGE_FORMAT' });
    }
    if (info.width && info.height && (info.width > 1024 || info.height > 1024)) {
      return res.status(400).json({ error: 'AVATAR_DIMENSIONS_TOO_LARGE', maxWidth: 1024, maxHeight: 1024 });
    }
    const uploaded = avatarStorage
      ? await avatarStorage.uploadAvatar(buffer)
      : await uploadImageToHost(buffer, info, req.user.id, `avatar-${req.user.username}`);
    const updated = await db.updateUser(req.user.id, { avatarUrl: uploaded.url, equippedAvatarId: null });
    res.json({ avatarUrl: uploaded.url, provider: uploaded.provider, user: await buildAuthUserPayload(updated) });
  } catch (err) {
    console.error('[AVATAR UPLOAD]', err);
    res.status(500).json({ error: 'AVATAR_UPLOAD_FAILED', message: err.message });
  }
});

function buildPlayerPortfolioAnalytics(user, onlineGames, offlineGames) {
  const chronological = onlineGames
    .slice()
    .filter((g) => g.status === 'completed')
    .sort((a, b) => new Date(a.endedAt) - new Date(b.endedAt));

  const ratingHistory = [];
  for (const g of chronological) {
    const isWhite = g.whiteId === user.id;
    const ratingAfter = isWhite ? g.whiteRatingAfter : g.blackRatingAfter;
    const ratingBefore = isWhite ? g.whiteRatingBefore : g.blackRatingBefore;
    if (ratingAfter != null) {
      const opponentRatingBefore = isWhite ? g.blackRatingBefore : g.whiteRatingBefore;
      ratingHistory.push({
        gameId: g.id,
        date: g.endedAt,
        rating: Math.round(ratingAfter),
        delta: ratingBefore != null ? Math.round(ratingAfter - ratingBefore) : 0,
        result: g.result,
        opponent: isWhite ? g.blackName : g.whiteName,
        opponentRating: opponentRatingBefore != null ? Math.round(opponentRatingBefore) : null,
        myRatingBefore: ratingBefore != null ? Math.round(ratingBefore) : Math.round(ratingAfter),
        timeControl: g.timeControl,
      });
    }
  }
  if (ratingHistory.length === 0) {
    ratingHistory.push({
      gameId: 'baseline',
      date: user.createdAt,
      rating: Math.round(user.rating),
      delta: 0,
      result: '*',
      opponent: 'Baseline',
      timeControl: '5+0',
    });
  } else if (ratingHistory.length === 1) {
    const first = ratingHistory[0];
    ratingHistory.unshift({
      gameId: 'start',
      date: user.createdAt,
      rating: Math.max(100, first.rating - first.delta),
      delta: 0,
      result: '*',
      opponent: 'Start',
      timeControl: first.timeControl,
    });
  }

  const modeStats = {
    bullet: { games: 0, wins: 0, draws: 0, losses: 0 },
    blitz: { games: 0, wins: 0, draws: 0, losses: 0 },
    rapid: { games: 0, wins: 0, draws: 0, losses: 0 },
    asWhite: { games: 0, wins: 0, draws: 0, losses: 0 },
    asBlack: { games: 0, wins: 0, draws: 0, losses: 0 },
  };

  for (const g of chronological) {
    const isWhite = g.whiteId === user.id;
    const outcome =
      g.result === '1/2-1/2'
        ? 'draw'
        : (isWhite && g.result === '1-0') || (!isWhite && g.result === '0-1')
        ? 'win'
        : 'loss';
    const tcKey = g.timeControl === '1+0' ? 'bullet' : g.timeControl === '3+2' || g.timeControl === '5+0' ? 'blitz' : 'rapid';
    modeStats[tcKey].games += 1;
    modeStats[tcKey][outcome === 'win' ? 'wins' : outcome === 'draw' ? 'draws' : 'losses'] += 1;

    const colorBucket = isWhite ? modeStats.asWhite : modeStats.asBlack;
    colorBucket.games += 1;
    colorBucket[outcome === 'win' ? 'wins' : outcome === 'draw' ? 'draws' : 'losses'] += 1;
  }

  return {
    ratingHistory,
    modeBreakdown: {
      ...modeStats,
      offlineBot: {
        games: offlineGames.filter((g) => g.mode === 'bot').length,
        wins: offlineGames.filter((g) => g.mode === 'bot' && g.userOutcome === 'win').length,
      },
      offlineLocal: {
        games: offlineGames.filter((g) => g.mode !== 'bot').length,
        wins: offlineGames.filter((g) => g.mode !== 'bot' && g.userOutcome === 'win').length,
      },
    },
  };
}

app.get('/api/users/me/games', requireAuth, async (req, res) => {
  try {
    const [games, offlineGames] = await Promise.all([
      db.getGamesForUser(req.user.id, 40),
      db.getOfflineGamesForUser(req.user.id, 40),
    ]);
    const analytics = buildPlayerPortfolioAnalytics(req.user, games, offlineGames);
    res.json({ games, offlineGames, ...analytics });
  } catch (err) {
    console.error('[USER GAMES]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.get('/api/players', async (req, res) => {
  try {
    const q = String(req.query.q || '').slice(0, 64);
    const limit = Math.min(40, Math.max(1, Number(req.query.limit || 25)));
    const players = await db.searchPlayers(q, limit);
    const ranks = await getMonthlyRanks(players.map((player) => player.id));
    await refreshBotPresence();
    const bots = new Set((await listFarzinBots()).map(u=>u.id));
    res.json({ players: players.map((player) => ({ ...player, bot: bots.has(player.id), online:isUserOnline(player.id), monthlyRank: ranks[player.id] })) });
  } catch (err) {
    console.error('[PLAYER SEARCH]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.get('/api/leagues', async (_req, res) => {
  try { res.json({ tiers: await ensureLeagueTiers() }); }
  catch { res.json({ tiers: DEFAULT_LEAGUE_TIERS }); }
});

app.patch('/api/admin/leagues', requireAuth, requireAdmin, async (req, res) => {
  const tiers = req.body?.tiers;
  const bad = () => res.status(400).json({ error: 'VALIDATION_ERROR' });
  if (!Array.isArray(tiers) || tiers.length < 2 || tiers.length > 8) return bad();
  const clean = [];
  const seenKeys = new Set();
  let prevPoints = -1;
  for (const t of tiers) {
    const key = String(t?.key || '').trim().toLowerCase();
    const points = Number(t?.points);
    const names = {
      uz: String(t?.names?.uz || '').trim(),
      ru: String(t?.names?.ru || '').trim(),
      en: String(t?.names?.en || '').trim(),
    };
    if (!/^[a-z][a-z0-9_-]{1,29}$/.test(key) || seenKeys.has(key)) return bad();
    if (!Number.isInteger(points) || points < 0 || points > 100000 || points <= prevPoints) return bad();
    if (clean.length === 0 && points !== 0) return bad();
    if (!names.uz || !names.ru || !names.en || names.uz.length > 40 || names.ru.length > 40 || names.en.length > 40) return bad();
    seenKeys.add(key);
    prevPoints = points;
    clean.push({ key, points, names });
  }
  try {
    await db.saveLeagueTiers(clean);
    leagueTiersCache = clean;
    monthlyRankCache.clear();
    res.json({ ok: true, tiers: clean });
  } catch (err) {
    console.error('[ADMIN LEAGUES]', err.message);
    res.status(500).json({ error: 'SAVE_FAILED' });
  }
});

app.get('/api/users/me/monthly-rank', requireAuth, async (req, res) => {
  try { res.json({ monthlyRank: (await getMonthlyRanks([req.user.id]))[req.user.id] }); }
  catch (err) { console.error('[MONTHLY RANK]', err); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});

app.get('/api/friends', requireAuth, async (req, res) => {
  try {
    await refreshBotPresence();
    const [relations, items] = await Promise.all([db.listFriendsWithUsers(req.user.id), db.listShopItems(true)]);
    const map = new Map(items.map((item) => [item.id, item]));
    const ranks = await getMonthlyRanks(relations.map((f) => f.other.id));
    const entries = relations.map((f) => {
      const other = f.other;
      return { id: f.id, status: f.status, incoming: f.addresseeId === req.user.id, createdAt: f.createdAt,
        user: { id: other.id, username: other.username, displayName: other.displayName, avatarUrl: other.avatarUrl, country: other.country, rating: Math.round(other.rating), isBanned: Boolean(other.isBanned), monthlyRank: ranks[other.id], equippedFrame: map.get(other.equippedFrameId) || null, equippedEffect: map.get(other.equippedEffectId) || null, equippedAvatar: map.get(other.equippedAvatarId) || null } };
    });
    res.json({ friends: entries });
  } catch (err) { console.error('[FRIENDS]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});
app.post('/api/friends/request', requireAuth, authLimiter, async (req, res) => {
  try {
    const name = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 20) : '';
    const other = name ? await db.findUserByUsername(name) : null;
    if (!other || other.isBanned) return res.status(404).json({ error: 'PLAYER_NOT_FOUND' });
    if (other.id === req.user.id) return res.status(400).json({ error: 'CANNOT_ADD_SELF' });
    const friendship = await db.createFriendship(req.user.id, other.id);
    if (!friendship) return res.status(409).json({ error: 'FRIEND_REQUEST_EXISTS' });
    io.to(`user:${other.id}`).emit('friends:changed');
    res.status(201).json({ ok: true });
  } catch (err) { console.error('[FRIEND REQUEST]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});
app.post('/api/friends/:id/accept', requireAuth, async (req, res) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'INVALID_ID' });
    const friendship = await db.acceptFriendship(req.params.id, req.user.id);
    if (!friendship) return res.status(404).json({ error: 'FRIEND_REQUEST_NOT_FOUND' });
    io.to(`user:${friendship.requesterId}`).emit('friends:changed');
    res.json({ ok: true });
  } catch (err) { console.error('[FRIEND ACCEPT]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});
app.delete('/api/friends/:id', requireAuth, async (req, res) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'INVALID_ID' });
    const relation = (await db.listFriendships(req.user.id)).find((f) => f.id === req.params.id);
    if (!relation || !await db.deleteFriendship(req.params.id, req.user.id)) return res.status(404).json({ error: 'FRIEND_REQUEST_NOT_FOUND' });
    io.to(`user:${relation.requesterId === req.user.id ? relation.addresseeId : relation.requesterId}`).emit('friends:changed');
    res.json({ ok: true });
  } catch (err) { console.error('[FRIEND DELETE]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});

// Presence: batch online lookup for any visible user list (friends, chat, profiles).
app.get('/api/presence', requireAuth, async (req, res) => {
  try {
    await refreshBotPresence();
    const ids = String(req.query.ids || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 100);
    res.json({ online: Object.fromEntries(ids.map((id) => [id, isUserOnline(id)])) });
  } catch (err) { console.error('[PRESENCE]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});

// Friend chat: conversation list (last message + unread counts).
app.get('/api/chats', requireAuth, async (req, res) => {
  try {
    const relations = await db.listFriendsWithUsers(req.user.id);
    const friends = relations.filter((f) => f.status === 'accepted');
    const items = await db.listShopItems(true);
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const { lastByConv, unreadByConv } = await chatStore.listConversations(req.user.id, friends.map((f) => f.other.id));
    const conversations = friends.map((f) => {
      const other = f.other;
      const convId = conversationIdFor(req.user.id, other.id);
      const last = lastByConv.get(convId) || null;
      return {
        user: {
          id: other.id, username: other.username, displayName: other.displayName,
          avatarUrl: other.avatarUrl || null, rating: Math.round(other.rating),
          isBanned: Boolean(other.isBanned),
          equippedFrame: other.equippedFrameId ? itemMap.get(other.equippedFrameId) || null : null,
          equippedEffect: other.equippedEffectId ? itemMap.get(other.equippedEffectId) || null : null,
          equippedAvatar: other.equippedAvatarId ? itemMap.get(other.equippedAvatarId) || null : null,
        },
        online: isUserOnline(other.id),
        unread: unreadByConv.get(convId) || 0,
        lastMessage: last ? { text: last.text, ts: last.ts, from: last.from } : null,
      };
    });
    conversations.sort((a, b) => (b.lastMessage?.ts || 0) - (a.lastMessage?.ts || 0));
    res.json({ conversations });
  } catch (err) { console.error('[CHATS LIST]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});

async function loadChatPeer(userId, otherId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(otherId || ''))) return null;
  const relations = await db.listFriendsWithUsers(userId);
  const relation = relations.find((f) => f.status === 'accepted' && f.other.id === otherId);
  return relation ? relation.other : null;
}

// Messages: only one conversation window is fetched at a time (cursor paging),
// so the client never downloads every chat history up front.
app.get('/api/chats/:userId/messages', requireAuth, async (req, res) => {
  try {
    const peer = await loadChatPeer(req.user.id, req.params.userId);
    if (!peer) return res.status(404).json({ error: 'CONVERSATION_NOT_FOUND' });
    const before = req.query.before != null && Number.isFinite(Number(req.query.before)) ? Number(req.query.before) : null;
    const limit = Math.min(60, Math.max(5, Number(req.query.limit) || 30));
    const messages = await chatStore.getMessages(conversationIdFor(req.user.id, peer.id), before, limit);
    res.json({ messages: messages.map(m => ({ ...m, id: `${m.conversation}:${m.seq}` })), peer: { id: peer.id, username: peer.username, displayName: peer.displayName, avatarUrl: peer.avatarUrl || null } });
  } catch (err) { console.error('[CHAT MESSAGES]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});

app.post('/api/chats/:userId/read', requireAuth, async (req, res) => {
  try {
    const peer = await loadChatPeer(req.user.id, req.params.userId);
    if (!peer) return res.status(404).json({ error: 'CONVERSATION_NOT_FOUND' });
    const through = Date.now();
    const count = await chatStore.markRead(req.user.id, peer.id, through);
    io.to(`user:${peer.id}`).emit('chat:read', { by: req.user.id, through });
    io.to(`user:${req.user.id}`).emit('chat:updated');
    res.json({ ok: true, count });
  } catch (err) { console.error('[CHAT READ]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});

app.post('/api/chats/:userId/messages', requireAuth, async (req, res) => {
  try {
    const peer = await loadChatPeer(req.user.id, req.params.userId);
    if (!peer) return res.status(404).json({ error: 'CONVERSATION_NOT_FOUND' });
    const clean = String(req.body?.text || '').trim().replace(/[<>]/g, '').slice(0, 500);
    if (!clean) return res.status(400).json({ error: 'INVALID_MESSAGE' });
    const row = await chatStore.saveMessage({
      conversation: conversationIdFor(req.user.id, peer.id),
      from: req.user.id,
      to: peer.id,
      text: clean,
      ts: Date.now(),
    });
    const payload = { id: `${row.conversation}:${row.seq}`, from: row.from, to: row.to, text: row.text, ts: row.ts };
    io.to(`user:${peer.id}`).emit('chat:message', payload);
    io.to(`user:${req.user.id}`).emit('chat:message', payload);
    res.status(201).json({ message: payload });
  } catch (err) { console.error('[CHAT POST]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
});

app.get('/api/players/:username', async (req, res) => {
  try {
    const user = await db.findUserByUsername(req.params.username);
    if (!user) return res.status(404).json({ error: 'PLAYER_NOT_FOUND' });
    await refreshBotPresence();
    const [items, games, offlineGames, rank, monthlyRanks, friendships] = await Promise.all([
      db.listShopItems(true),
      db.getGamesForUser(user.id, 30),
      db.getOfflineGamesForUser(user.id, 30),
      db.getUserRank(user.id),
      getMonthlyRanks([user.id]),
      db.listFriendsWithUsers(user.id),
    ]);
    const map = new Map(items.map((i) => [i.id, i]));
    // Pending relationships are private; administrators are not public discovery results.
    const visibleFriends = friendships.filter(f => f.status === 'accepted' && f.other.role !== 'admin');
    const friends = visibleFriends.slice(0, 100).map(({ other }) => ({ id: other.id, username: other.username, displayName: other.displayName, avatarUrl: other.avatarUrl || null, rating: Math.round(other.rating), equippedFrame: map.get(other.equippedFrameId) || null, equippedAvatar: map.get(other.equippedAvatarId) || null, equippedEffect: map.get(other.equippedEffectId) || null }));
    const analytics = buildPlayerPortfolioAnalytics(user, games, offlineGames);
    res.json({
      player: {
        id: user.id,
        rank,
        monthlyRank: monthlyRanks[user.id],
        isBanned: Boolean(user.isBanned),
        bot: Boolean(user.bot),
        online: isUserOnline(user.id),
        botEnabled: Boolean(user.botEnabled&&!user.isBanned),
        country: user.country || null,
        username: user.username,
        displayName: user.displayName,
        bio: user.bio || '',
        avatarUrl: user.avatarUrl,
        rating: Math.round(user.rating),
        ratingDeviation: Math.round(user.ratingDeviation),
        gamesPlayed: user.gamesPlayed,
        gamesWon: user.gamesWon,
        gamesDrawn: user.gamesDrawn,
        gamesLost: user.gamesLost,
        offlineGamesPlayed: user.offlineGamesPlayed || 0,
        offlineWins: user.offlineWins || 0,
        offlineDraws: user.offlineDraws || 0,
        offlineLosses: user.offlineLosses || 0,
        equippedFrame: user.equippedFrameId ? map.get(user.equippedFrameId) || null : null,
        equippedEffect: user.equippedEffectId ? map.get(user.equippedEffectId) || null : null,
        equippedAvatar: user.equippedAvatarId ? map.get(user.equippedAvatarId) || null : null,
        equippedBackground: user.equippedBackgroundId ? map.get(user.equippedBackgroundId) || null : null,
        lastSeenAt: user.lastSeenAt,
        createdAt: user.createdAt,
      },
      games,
      offlineGames,
      friends,
      friendCount: visibleFriends.length,
      ...analytics,
    });
  } catch (err) {
    console.error('[PLAYER PROFILE]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

async function replayPlayerMetadata(game) {
  const [white, black, items] = await Promise.all([
    game.whiteId ? db.findUserById(game.whiteId) : null,
    game.blackId ? db.findUserById(game.blackId) : null,
    db.listShopItems(true),
  ]);
  const itemMap = new Map(items.map(item => [item.id, item]));
  const player = (user, displayName) => user ? {
    userId: user.id, username: user.username, displayName, avatarUrl: user.avatarUrl || null,
    equippedFrame: itemMap.get(user.equippedFrameId) || null,
    equippedAvatar: itemMap.get(user.equippedAvatarId) || null,
    equippedEffect: itemMap.get(user.equippedEffectId) || null,
  } : { userId: null, username: '', displayName, avatarUrl: null, equippedFrame: null, equippedAvatar: null, equippedEffect: null };
  return { whitePlayer: player(white, game.whiteName), blackPlayer: player(black, game.blackName) };
}

app.get('/api/games/history/:id', async (req, res) => {
  try {
    const game = await db.getGameById(req.params.id);
    if (!game) return res.status(404).json({ error: 'GAME_NOT_FOUND' });
    res.json({ game: { ...game, ...await replayPlayerMetadata(game) } });
  } catch {
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

// Read-only archived games only; clients cannot submit/poison cached evaluations.
app.get('/api/games/history/:id/analysis', async (req, res) => {
  try {
    const id = req.params.id;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return res.status(400).json({ error: 'INVALID_GAME_ID' });
    const game = await db.getGameById(id);
    if (!game || game.status !== 'completed' || !game.pgn || (mongoAnalysis && Date.now() - new Date(game.endedAt).getTime() >= RETENTION_MS)) return res.status(404).json({ error: 'GAME_NOT_FOUND' });
    let cached = mongoAnalysis ? await mongoAnalysis.get(id) : await db.getGameAnalysis(id);
    // Migrate legacy cached analyses on access without deleting the source.
    if (!cached && mongoAnalysis) {
      const legacy = await db.getGameAnalysis(id);
      if (legacy && await mongoAnalysis.save(id, legacy, game.endedAt)) cached = legacy;
    }
    if (cached?.engine === ENGINE_VERSION) return res.json({ status: 'ready', analysis: cached });
    if ((analysisFailures.get(id) || 0) > Date.now()) return res.status(503).json({ error: 'ANALYSIS_UNAVAILABLE' });
    if (!queueGameAnalysis(id, game.pgn, game.endedAt)) return res.status(503).json({ error: 'ANALYSIS_BUSY' });
    return res.status(202).json({ status: 'pending' });
  } catch (err) {
    console.error('[GAME ANALYSIS]', err.message);
    return res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

const reportLimiter = rateLimit({ windowMs: 60000, max: 8, keyGenerator: req => req.user.id, standardHeaders: true, legacyHeaders: false });
app.post('/api/reports', requireAuth, reportLimiter, async (req, res) => {
  try {
    const schema = z.object({
      reportedUserId: z.string().uuid(),
      gameId: z.string().uuid().optional().nullable(),
      category: z.enum(['cheating', 'harassment', 'stalling', 'other']),
      details: z.string().trim().min(4).max(800),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'VALIDATION_ERROR' });
    if (parsed.data.reportedUserId === req.user.id) return res.status(400).json({ error: 'CANNOT_REPORT_SELF' });
    if (!await db.findUserById(parsed.data.reportedUserId)) return res.status(404).json({ error: 'PLAYER_NOT_FOUND' });
    if (parsed.data.gameId) {
      const game = liveGames.get(parsed.data.gameId) || await db.getGameById(parsed.data.gameId);
      if (!game) return res.status(404).json({ error: 'GAME_NOT_FOUND' });
      const whiteId = game.white?.userId || game.whiteId, blackId = game.black?.userId || game.blackId;
      if (![whiteId, blackId].includes(req.user.id) || ![whiteId, blackId].includes(parsed.data.reportedUserId)) return res.status(403).json({ error: 'NOT_GAME_PARTICIPANT' });
    }
    const report = await db.createReport({
      reporterId: req.user.id,
      reportedUserId: parsed.data.reportedUserId,
      gameId: parsed.data.gameId || null,
      category: parsed.data.category,
      details: parsed.data.details,
    });
    res.status(201).json({ report });
  } catch (err) {
    console.error('[CREATE REPORT]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

// ============================================================================
// SECTION 7: LEADERBOARDS (WEEKLY / MONTHLY / ALL-TIME) & ADMIN PANEL
// ============================================================================
// Future split -> src/controllers/leaderboardController.js, src/controllers/adminController.js

const leaderboardCache = new Map();
app.get('/api/leaderboard', async (req, res) => {
  try {
    const period = ['weekly', 'monthly', 'alltime'].includes(req.query.period)
      ? req.query.period
      : 'alltime';
    let cached = leaderboardCache.get(period);
    if (!cached || cached.expires <= Date.now()) {
      const entries = await db.getLeaderboard(period, 50);
      const changes = await db.getLastRatingChanges(entries.map(entry => entry.id));
      cached = { entries: entries.map(entry => ({ ...entry, lastRatingDelta: changes[entry.id] ?? null })), expires: Date.now() + 30000 };
      leaderboardCache.set(period, cached);
    }
    const entries = cached.entries;
    const ranks = await getMonthlyRanks(entries.map((entry) => entry.id));
    res.json({ period, entries: entries.map((entry) => ({ ...entry, monthlyRank: ranks[entry.id] })) });
  } catch (err) {
    console.error('[LEADERBOARD]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.get('/api/admin/analytics', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const stats = await db.getAnalyticsAdmin();
    res.json({
      ...stats,
      activeLiveGames: liveGames.size,
      onlineConnections: io.engine.clientsCount,
    });
  } catch (err) {
    console.error('[ADMIN ANALYTICS]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.get('/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const [users, shopItems] = await Promise.all([
      db.listUsersAdmin(String(req.query.q || ''), 100),
      db.listShopItems(true),
    ]);
    const shopItemsById = new Map(shopItems.map((item) => [item.id, item]));
    res.json({
      users: users.map((u) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl || null,
        equippedFrame: u.equippedFrameId ? shopItemsById.get(u.equippedFrameId) || null : null,
        equippedEffect: u.equippedEffectId ? shopItemsById.get(u.equippedEffectId) || null : null,
        equippedAvatar: u.equippedAvatarId ? shopItemsById.get(u.equippedAvatarId) || null : null,
        role: u.role,
        isBanned: u.isBanned,
        banReason: u.banReason || null,
        coins: u.coins,
        rating: Math.round(u.rating),
        gamesPlayed: u.gamesPlayed,
        gamesWon: u.gamesWon,
        lastSeenAt: u.lastSeenAt,
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    console.error('[ADMIN USERS]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const schema = z.object({
      role: z.enum(['user', 'admin']).optional(),
      isBanned: z.boolean().optional(),
      banReason: z.string().max(240).optional().nullable(),
      coinsDelta: z.number().int().min(1).max(2147483647).optional(),
      rating: z.number().min(400).max(3400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'VALIDATION_ERROR' });

    const target = await db.findUserById(req.params.id);
    if (!target) return res.status(404).json({ error: 'USER_NOT_FOUND' });

    const patch = {};
    if (parsed.data.role !== undefined) patch.role = parsed.data.role;
    if (parsed.data.isBanned !== undefined) patch.isBanned = parsed.data.isBanned;
    if (parsed.data.banReason !== undefined) patch.banReason = parsed.data.banReason;
    if (parsed.data.rating !== undefined) {
      patch.rating = parsed.data.rating;
      patch.ratingDeviation = 120;
    }
    if (parsed.data.coinsDelta && Object.keys(patch).length) return res.status(400).json({ error: 'COIN_GRANT_SEPARATE' });
    let updated = Object.keys(patch).length ? await db.updateUser(target.id, patch) : target;
    if (parsed.data.coinsDelta) {
      updated = await db.grantAdminCoins(target.id, parsed.data.coinsDelta, req.user.id);
    }
    leaderboardCache.clear();
    res.json({ user: await buildAuthUserPayload(updated) });
  } catch (err) {
    if (err.message === 'COIN_LIMIT') return res.status(400).json({ error: 'COIN_LIMIT' });
    console.error('[ADMIN USER PATCH]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

const unavailableUserIds = new Set();
app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  let lockedId = null, deleted = false;
  try {
    const id = req.params.id;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return res.status(400).json({ error: 'INVALID_ID' });
    if (id === req.user.id) return res.status(400).json({ error: 'CANNOT_DELETE_SELF' });
    if (unavailableUserIds.has(id) || checkersService.hasActiveUser(id) || [...liveGames.values()].some((g) => (g.status === 'active' || !g.persistedCompletion) && (g.white.userId === id || g.black.userId === id))) return res.status(409).json({ error: 'PLAYER_BUSY' });
    unavailableUserIds.add(id); lockedId = id;
    if (!(await db.deleteUser(id))) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    deleted = true;
    monthlyRankCache.delete(id);
    leaderboardCache.clear();
    io.in(`user:${id}`).disconnectSockets(true);
    res.json({ ok: true });
  } catch (err) { console.error('[ADMIN USER DELETE]', err); res.status(500).json({ error: 'INTERNAL_ERROR' }); }
  finally { if (lockedId && !deleted) unavailableUserIds.delete(lockedId); }
});

app.get('/api/admin/shop', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const items = await db.listShopItems(true);
    res.json({ items });
  } catch (err) {
    console.error('[ADMIN SHOP LIST]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/admin/shop/upload', requireAuth, requireAdmin, uploadMemory.single('frame'), async (req, res) => {
  try {
    let buffer = req.file?.buffer;
    if (!buffer && typeof req.body?.imageData === 'string') {
      const m = req.body.imageData.match(/^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/);
      if (m) buffer = Buffer.from(m[1], 'base64');
    }
    if (!buffer) return res.status(400).json({ error: 'MISSING_IMAGE' });
    const info = inspectImageBuffer(buffer);
    if (!info) return res.status(400).json({ error: 'UNSUPPORTED_IMAGE_FORMAT' });
    const uploaded = await uploadImageToHost(buffer, info, req.user.id, `frame-${Date.now()}`);
    res.status(201).json(uploaded);
  } catch (err) {
    console.error('[ADMIN FRAME UPLOAD]', err);
    res.status(500).json({ error: 'UPLOAD_FAILED', message: err.message });
  }
});

app.post('/api/admin/shop/upload-avatar', requireAuth, requireAdmin, uploadMemory.single('avatar'), async (req, res) => {
  try {
    let buffer = req.file?.buffer;
    if (!buffer && typeof req.body?.imageData === 'string') {
      const match = req.body.imageData.match(/^data:image\/gif;base64,(.+)$/i);
      if (match) buffer = Buffer.from(match[1], 'base64');
    }
    if (!buffer || buffer.length === 0) return res.status(400).json({ error: 'MISSING_IMAGE' });
    const info = inspectImageBuffer(buffer);
    if (!info || info.mime !== 'image/gif') {
      return res.status(400).json({ error: 'AVATAR_GIF_REQUIRED' });
    }
    if (countGifFrames(buffer) < 2) {
      return res.status(400).json({ error: 'AVATAR_GIF_NOT_ANIMATED' });
    }
    const uploaded = await uploadImageToHost(buffer, info, req.user.id, `shop-avatar-${Date.now()}`);
    res.status(201).json(uploaded);
  } catch (err) {
    console.error('[ADMIN SHOP AVATAR UPLOAD]', err);
    res.status(500).json({ error: 'UPLOAD_FAILED', message: err.message });
  }
});

const shopItemSchema = z.object({
  slug: z.string().trim().min(3).max(64).regex(/^[a-z0-9-]+$/).optional(),
  type: z.enum(['frame', 'effect', 'avatar', 'background']),
  nameUz: z.string().trim().min(2).max(80),
  nameRu: z.string().trim().min(2).max(80),
  nameEn: z.string().trim().min(2).max(80),
  descriptionUz: z.string().max(300).optional(),
  descriptionRu: z.string().max(300).optional(),
  descriptionEn: z.string().max(300).optional(),
  priceCoins: z.number().int().min(0).max(1000000),
  imageUrl: z.string().max(500).nullable().optional(),
  frameShape: z.enum(['rectangular', 'chamfered', 'ornate', 'pixel']).nullable().optional(),
  cssClass: z.string().max(64).nullable().optional(),
  cssConfig: z.record(z.any()).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

app.post('/api/admin/shop/items', requireAuth, requireAdmin, async (req, res) => {
  try {
    const parsed = shopItemSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
    const d = parsed.data;
    if ((d.type === 'avatar' || d.type === 'background') && !d.imageUrl) {
      return res.status(400).json({ error: 'SHOP_AVATAR_IMAGE_REQUIRED' });
    }
    const slug = d.slug || `${d.type}-${Date.now()}`;
    const item = await db.createShopItem({
      slug,
      type: d.type,
      nameUz: d.nameUz,
      nameRu: d.nameRu,
      nameEn: d.nameEn,
      descriptionUz: d.descriptionUz || '',
      descriptionRu: d.descriptionRu || '',
      descriptionEn: d.descriptionEn || '',
      priceCoins: d.priceCoins,
      imageUrl:
        d.type === 'frame'
          ? d.imageUrl || '/frames/registan-gold.png'
          : d.type === 'avatar' || d.type === 'background'
            ? d.imageUrl || null
            : null,
      frameShape: d.type === 'frame' ? d.frameShape || 'rectangular' : null,
      cssClass: d.cssClass || (d.type === 'effect' ? 'fx-custom' : d.type === 'avatar' ? 'avatar-custom' : 'frame-custom'),
      cssConfig: d.cssConfig || {},
      isActive: d.isActive ?? true,
      sortOrder: d.sortOrder ?? 99,
    });
    res.status(201).json({ item });
  } catch (err) {
    console.error('[ADMIN SHOP CREATE]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.patch('/api/admin/shop/items/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const parsed = shopItemSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'VALIDATION_ERROR' });
    const updated = await db.updateShopItem(req.params.id, parsed.data);
    if (!updated) return res.status(404).json({ error: 'ITEM_NOT_FOUND' });
    res.json({ item: updated });
  } catch (err) {
    console.error('[ADMIN SHOP PATCH]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.delete('/api/admin/shop/items/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const ok = await db.deleteShopItem(req.params.id);
    if (!ok) return res.status(404).json({ error: 'ITEM_NOT_FOUND' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN SHOP DELETE]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.get('/api/admin/reports', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const reports = await db.listReports(100);
    res.json({ reports });
  } catch (err) {
    console.error('[ADMIN REPORTS]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.patch('/api/admin/reports/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const schema = z.object({
      status: z.enum(['pending', 'reviewed', 'dismissed', 'actioned']),
      adminNotes: z.string().max(600).optional(),
      action: z.enum(['none', 'ban_user', 'reset_rating']).optional(),
      reportedUserId: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'VALIDATION_ERROR' });
    const updated = await db.updateReport(req.params.id, {
      status: parsed.data.status,
      adminNotes: parsed.data.adminNotes,
      resolvedBy: req.user.id,
      resolvedAt: new Date().toISOString(),
    });
    if (!updated) return res.status(404).json({ error: 'REPORT_NOT_FOUND' });

    if (parsed.data.reportedUserId && parsed.data.action === 'ban_user') {
      await db.updateUser(parsed.data.reportedUserId, {
        isBanned: true,
        banReason: parsed.data.adminNotes || 'Fair play violation',
      });
    } else if (parsed.data.reportedUserId && parsed.data.action === 'reset_rating') {
      await db.updateUser(parsed.data.reportedUserId, {
        rating: 1200,
        ratingDeviation: 350,
      });
    }
    res.json({ report: updated });
  } catch (err) {
    console.error('[ADMIN REPORT PATCH]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

app.use((err, _req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code || 'UPLOAD_ERROR', message: err.message });
  }
  if (err?.message === 'CORS_NOT_ALLOWED') {
    return res.status(403).json({ error: 'CORS_NOT_ALLOWED' });
  }
  next(err);
});

// ============================================================================
// SECTION 8: AUTHORITATIVE REAL-TIME CHESS ENGINE & SOCKET.IO GATEWAY
// ============================================================================
// Future split -> src/realtime/matchmaker.js, src/realtime/gameGateway.js

const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin(origin, cb) {
      if (isOriginAllowed(origin)) return cb(null, true);
      return cb(new Error('CORS_NOT_ALLOWED'));
    },
    credentials: true,
  },
  pingInterval: 15_000,
  pingTimeout: 25_000,
});

const checkersService = require('./checkersService').installCheckers({ app, io, requireAuth, getDb: () => db });

// Live games & open challenges & matchmaking queues
const liveGames = new Map(); // gameId -> LiveGame
const adminBotSearches = new Map(); // abortable practice-engine searches, never checkpointed
app.get('/api/admin/bot/games', requireAuth, requireAdmin, (req, res) => {
  res.json({ games: [...liveGames.values()].filter(g => g.status === 'active' && [g.white.userId, g.black.userId].includes(req.user.id)).map(g => serializeLiveGame(g, req.user.id)) });
});
app.post('/api/admin/bot/games/:id', requireAuth, requireAdmin, async (req, res) => {
  const g = liveGames.get(req.params.id);
  if (!g || g.status !== 'active') return res.status(404).json({ error: 'GAME_NOT_ACTIVE' });
  const side = g.white.userId === req.user.id ? 'w' : g.black.userId === req.user.id ? 'b' : null;
  if (!side) return res.status(403).json({ error: 'NOT_GAME_PARTICIPANT' });
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ error: 'VALIDATION_ERROR' });
  if (!req.body.enabled) {
    if (g.botControl) g.botControl[side] = false;
    if (g.botOfferBy === side) g.botOfferBy = null;
    adminBotSearches.get(g.id)?.abort();
  } else if (!g.botControl?.[side]) {
    activatePracticeBot(g, side);
  }
  broadcastGameState(g);
  await mirrorLiveGameToRedis(g);
  res.json({ game: serializeLiveGame(g, req.user.id) });
});

function activatePracticeBot(g, side) {
  g.botControl ||= { w: false, b: false }; g.botControl[side] = true;
  g.botUsed ||= { w: false, b: false }; g.botUsed[side] = true;
  g.botOfferBy = null; g.botPractice = true; g.rated = false;
  g.chess.header('Event', g.white.bot || g.black.bot ? 'FARZIN Bot practice - unrated, no rewards' : 'FARZIN Test game - unrated, no rewards'); g.pgn = g.chess.pgn();
}
const enabledBotIds = new Set();
async function refreshBotPresence() {
  const bots=await listFarzinBots();
  enabledBotIds.clear();
  for(const bot of bots) if(bot.botEnabled&&!bot.isBanned) enabledBotIds.add(bot.id);
}

async function listFarzinBots() {
  if (db.pool) return (await db.pool.query('SELECT * FROM users WHERE is_bot = TRUE ORDER BY bot_level, username')).rows.map(mapPgUser);
  return db.data.users.filter(u => u.bot).sort((a,b) => a.botLevel-b.botLevel);
}
let botSeedJob = null;
function seedFarzinBots() {
  // API requests and startup can overlap. Serialize provisioning within a process;
  // Postgres uniqueness + ON CONFLICT also protects concurrent server processes.
  if (botSeedJob) return botSeedJob;
  botSeedJob = (async () => {
    for (const [base, displayName, level, elo] of [['farzin_bot_easy','FARZIN Bot · Easy',1,null], ['farzin_bot_strong','FARZIN Bot · Strong',3,null], ['farzin_bot_1000','FARZIN Bot · ≈1000',2,1000], ['farzin_bot_2000','FARZIN Bot · ≈2000',3,2000], ['farzin_bot_3000','FARZIN Bot · ≈3000',3,3000]]) {
      let provisioned = false;
      for (let suffix = 0; suffix < 100; suffix++) {
        const username = suffix ? `${base}_${suffix}` : base;
        let user = await db.findUserByUsername(username);
        if (user?.bot) { provisioned = true; break; } // Preserve admin's enabled/disabled choice.
        if (user) continue; // Never convert an existing human account.
        if (db.pool) {
          // Insert machine metadata in the SAME statement as the account. A crash
          // can no longer leave an unflagged user that future bootstraps skip.
          await db.pool.query(`INSERT INTO users
            (username, username_lower, email, display_name, coins, is_bot, bot_enabled, bot_level, bot_elo)
            VALUES ($1::text, LOWER($1::text), $2, $3, 0, TRUE, TRUE, $4, $5)
            ON CONFLICT DO NOTHING`, [username, `${username}@bots.invalid`, displayName, level, elo]);
          user = await db.findUserByUsername(username);
          if (!user?.bot) continue;
        } else {
          try {
            user = await db.createUser({username,email:`${username}@bots.invalid`,displayName,coins:0,bot:true,botEnabled:true,botLevel:level,botElo:elo});
          } catch (err) {
            if (err.code === '23505') continue;
            throw err;
          }
        }
        provisioned = true; break;
      }
      if (!provisioned) throw new Error(`Unable to provision ${base} without taking over another account`);
    }
  })().finally(() => { botSeedJob = null; });
  return botSeedJob.then(async () => {
    const bots = await listFarzinBots();
    enabledBotIds.clear();
    for (const bot of bots) if (bot.botEnabled && !bot.isBanned) enabledBotIds.add(bot.id);
  });
}
const botSummary = u => ({id:u.id,username:u.username,displayName:u.displayName,bot:true,enabled:Boolean(u.botEnabled && !u.isBanned),level:u.botLevel,elo:u.botElo||null,online:Boolean(u.botEnabled&&!u.isBanned),equippedFrameId:u.equippedFrameId||null,equippedAvatarId:u.equippedAvatarId||null,equippedEffectId:u.equippedEffectId||null,equippedBackgroundId:u.equippedBackgroundId||null,bio:u.bio||''});
app.get('/api/bots', async (_req,res) => {
  try { await seedFarzinBots(); res.json({bots:(await listFarzinBots()).filter(u=>u.botEnabled&&!u.isBanned).map(botSummary)}); }
  catch {res.status(500).json({error:'BOTS_UNAVAILABLE'});}
});
app.get('/api/admin/bots', requireAuth, requireAdmin, async (_req,res) => {
  try {await seedFarzinBots();res.json({bots:(await listFarzinBots()).map(botSummary)});}catch{res.status(500).json({error:'BOTS_UNAVAILABLE'});}
});
app.post('/api/admin/bots/:id', requireAuth, requireAdmin, async (req,res) => {
  try {
    const user = await db.findUserById(req.params.id);
    if(!user?.bot) return res.status(404).json({error:'BOT_NOT_FOUND'});
    if(typeof req.body?.enabled !== 'boolean') return res.status(400).json({error:'VALIDATION_ERROR'});
    const updated=await db.updateUser(user.id,{botEnabled:req.body.enabled});
    if(updated.botEnabled&&!updated.isBanned) enabledBotIds.add(updated.id);else enabledBotIds.delete(updated.id);
    io.emit('presence:update',{userId:updated.id,online:Boolean(updated.botEnabled&&!updated.isBanned)});
    res.json({bot:botSummary(updated)});
  }catch{res.status(500).json({error:'BOT_UPDATE_FAILED'});}
});
// Bot identity credentials and flags are never editable through this endpoint.
app.patch('/api/admin/bots/:id', requireAuth, requireAdmin, async (req,res) => {
  try {
    const bot=await db.findUserById(req.params.id);
    if(!bot?.bot) return res.status(404).json({error:'BOT_NOT_FOUND'});
    const parsed=z.object({
      displayName:z.string().trim().min(2).max(40).optional(),
      bio:z.string().trim().max(500).optional(),
      equippedFrameId:z.string().uuid().nullable().optional(),
      equippedAvatarId:z.string().uuid().nullable().optional(),
      equippedEffectId:z.string().uuid().nullable().optional(),
      equippedBackgroundId:z.string().uuid().nullable().optional(),
      strength:z.enum(['easy','strong','1000','2000','3000']).optional(),
    }).strict().safeParse(req.body);
    if(!parsed.success) return res.status(400).json({error:'VALIDATION_ERROR'});
    const {strength,...patch}=parsed.data;
    for(const [field,type] of [['equippedFrameId','frame'],['equippedAvatarId','avatar'],['equippedEffectId','effect'],['equippedBackgroundId','background']]) {
      if(patch[field]) {
        const item=await db.findShopItemById(patch[field]);
        if(!item||item.type!==type) return res.status(400).json({error:'ITEM_TYPE_MISMATCH'});
      }
    }
    if(strength) {
      patch.botElo=['1000','2000','3000'].includes(strength)?Number(strength):null;
      patch.botLevel=strength==='easy'?1:strength==='1000'?2:3;
    }
    const updated=await db.updateUser(bot.id,patch);
    res.json({bot:botSummary(updated)});
  }catch {res.status(500).json({error:'BOT_UPDATE_FAILED'});}
});
// Cosmetics are managed by admins without issuing login credentials for machines.
app.post('/api/admin/bots/:id/frame', requireAuth, requireAdmin, async (req,res) => {
  try {
    const bot=await db.findUserById(req.params.id);
    if(!bot?.bot) return res.status(404).json({error:'BOT_NOT_FOUND'});
    const frameId=req.body?.frameId;
    if(frameId!==null && typeof frameId!=='string') return res.status(400).json({error:'VALIDATION_ERROR'});
    if(frameId!==null) {
      const item=await db.findShopItemById(frameId);
      if(!item || item.type!=='frame') return res.status(400).json({error:'INVALID_FRAME'});
    }
    const updated=await db.updateUser(bot.id,{equippedFrameId:frameId});
    res.json({bot:botSummary(updated)});
  } catch {res.status(500).json({error:'BOT_UPDATE_FAILED'});}
});
app.post('/api/bots/:id/play', requireAuth, async (req,res) => {
  try {
    if(req.user.bot) return res.status(403).json({error:'BOT_ACCOUNT'});
    const bot = await db.findUserById(req.params.id);
    if(!bot?.bot || !bot.botEnabled || bot.isBanned) return res.status(404).json({error:'BOT_NOT_AVAILABLE'});
    // A retry/reload should reopen this human's existing match, not report busy.
    const existing=[...liveGames.values()].find(g=>g.status==='active'&&g.mode==='bot'&&
      [g.white.userId,g.black.userId].includes(req.user.id)&&[g.white.userId,g.black.userId].includes(bot.id));
    if(existing) return res.json({game:serializeLiveGame(existing)});

    if(checkersService.hasActiveUser(req.user.id) || [...liveGames.values()].some(g=>g.status==='active'&&[g.white.userId,g.black.userId].includes(req.user.id))) return res.status(409).json({error:'PLAYER_BUSY'});
    const white = await buildSocketPlayerInfo(req.user.id, '', '');
    const black = await buildSocketPlayerInfo(bot.id, '', '');
    // Recheck after database awaits: simultaneous HTTP clicks cannot create two games.
    if(checkersService.hasActiveUser(req.user.id) || [...liveGames.values()].some(g=>g.status==='active'&&[g.white.userId,g.black.userId].includes(req.user.id))) return res.status(409).json({error:'PLAYER_BUSY'});
    const game = await createAndStartLiveGame({whitePlayer:white,blackPlayer:black,mode:'bot',timeControl:'5+0',rated:false});
    if(!game) return res.status(409).json({error:'PLAYER_BUSY'});
    res.status(201).json({game:serializeLiveGame(game)});
  }catch{res.status(500).json({error:'BOT_GAME_FAILED'});}
});
const managedBotTimer = setInterval(() => {
  // Round-robin by last search time prevents a busy identity starving later games.
  for(const g of [...liveGames.values()].sort((a,b)=>(a.botLastSearchAt||0)-(b.botLastSearchAt||0))) {
    if(g.status!=='active') continue;
    for(const [side,player] of [['w',g.white],['b',g.black]]) if(player.bot) g[side==='w'?'whiteDisconnectedAt':'blackDisconnectedAt']=null;
    const player=g.turn==='w'?g.white:g.black;
    if(!player.bot || adminBotSearches.has(g.id) || adminBotSearches.size>=2) continue;
    const controller=new AbortController(), fen=g.fen, side=g.turn;
    g.botLastSearchAt=Date.now();
    adminBotSearches.set(g.id,controller);
    const timeout=setTimeout(()=>controller.abort(),7000);
    const actor={id:'managed-bot:'+g.id,data:{userId:player.userId},join(){},emit(){}};
    void bestMoveForPractice(fen,{signal:controller.signal,level:player.botLevel,elo:player.botElo}).then(async move=>{
      if(!move || controller.signal.aborted || g.status!=='active' || g.fen!==fen || g.turn!==side) return;
      await executeLiveMove(actor,{gameId:g.id,...move,expectedFen:fen},()=>{});
    }).catch(err=>console.warn('[FARZIN BOT]',err.message)).finally(()=>{
      clearTimeout(timeout);if(adminBotSearches.get(g.id)===controller)adminBotSearches.delete(g.id);
    });
  }
},500);managedBotTimer.unref();

const challengeRooms = new Map(); // code -> ChallengeRoom
const matchmakingQueues = new Map(); // timeControl -> Array<QueueEntry>
const GAME_RECONNECT_GRACE_MS = 5 * 60 * 1000;

// One bounded, single-threaded Stockfish child per server process.
// Finished-game analysis must not wait for unrelated live games.
const analysisQueue = new Map();
const analysisFailures = new Map();
let analysisJob = null;
let analysisTimer = null;
let analysisStopping = false;
function queueGameAnalysis(id, pgn, endedAt) {
  if (analysisQueue.has(id) || analysisJob?.id === id) return true;
  if (analysisQueue.size >= 30 || typeof pgn !== 'string' || pgn.length > 100000) return false;
  analysisQueue.set(id, { pgn, endedAt });
  scheduleGameAnalysis();
  return true;
}
function scheduleGameAnalysis() {
  if (analysisStopping || analysisTimer || analysisJob || !analysisQueue.size) return;
  analysisTimer = setTimeout(async () => {
    analysisTimer = null;
    const [id, { pgn, endedAt }] = analysisQueue.entries().next().value;
    analysisQueue.delete(id);
    const controller = new AbortController();
    const job = { id, pgn, endedAt, controller, paused: false };
    analysisJob = job;
    const timeout = setTimeout(() => controller.abort(), 60000);
    try {
      const result = await analyzePgn(pgn, { signal: controller.signal });
      if (!controller.signal.aborted) {
        if (mongoAnalysis) await mongoAnalysis.save(id, result, endedAt);
        else await db.saveGameAnalysis(id, result);
      }
    } catch (err) {
      if (!job.paused) {
        console.warn('[GAME ANALYSIS]', err.message);
        // Bounded failure cache prevents polling clients from restarting failed jobs.
        if (analysisFailures.size >= 100) analysisFailures.delete(analysisFailures.keys().next().value);
        analysisFailures.set(id, Date.now() + 60000);
      }
    } finally {
      clearTimeout(timeout);
      if (job.paused) analysisQueue.set(id, { pgn, endedAt });
      analysisJob = null;
      scheduleGameAnalysis();
    }
  }, 100);
  analysisTimer.unref();
}


function getLiveGamePlayerSide(game, socket) {
  if (game.whiteSocketId === socket.id) return 'w';
  if (game.blackSocketId === socket.id) return 'b';
  if (game.white.userId && game.white.userId === socket.data.userId) return 'w';
  if (game.black.userId && game.black.userId === socket.data.userId) return 'b';
  if (game.white.isGuest && game.white.guestId && game.white.guestId === socket.data.guestId) return 'w';
  if (game.black.isGuest && game.black.guestId && game.black.guestId === socket.data.guestId) return 'b';
  return null;
}

function resolveAndBindLiveGamePlayerSide(game, socket) {
  const side = getLiveGamePlayerSide(game, socket);
  if (!side) return null;

  const socketIdKey = side === 'w' ? 'whiteSocketId' : 'blackSocketId';
  const disconnectKey = side === 'w' ? 'whiteDisconnectedAt' : 'blackDisconnectedAt';
  const previousSocketId = game[socketIdKey];
  const wasDisconnected = Boolean(game[disconnectKey]);

  if (previousSocketId && previousSocketId !== socket.id) {
    io.sockets.sockets.get(previousSocketId)?.leave(`game:${game.id}`);
  }
  if (game.status === 'active' && wasDisconnected && game.turn === side && game.moves.length >= 1) {
    game.lastMoveAt = Date.now();
  }
  game[socketIdKey] = socket.id;
  game[disconnectKey] = null;
  game.spectators.delete(socket.id);
  socket.join(`game:${game.id}`);

  if (game.status === 'active' && (wasDisconnected || previousSocketId !== socket.id)) {
    io.to(`game:${game.id}`).emit('game:opponent_status', {
      side,
      connected: true,
      graceSec: Math.ceil(GAME_RECONNECT_GRACE_MS / 1000),
    });
  }
  return side;
}

function pauseLiveGameClockForDisconnect(game, side, now) {
  if (game.status !== 'active' || game.moves.length < 1 || game.turn !== side) return;
  const elapsed = Math.max(0, now - game.lastMoveAt);
  if (side === 'w') game.whiteMs = Math.max(0, game.whiteMs - elapsed);
  else game.blackMs = Math.max(0, game.blackMs - elapsed);
  game.lastMoveAt = now;
}

async function buildSocketPlayerInfo(userId, guestName, guestId) {
  if (!userId) {
    return {
      userId: null,
      guestId: String(guestId || ''),
      username: guestName || `guest_${Math.floor(1000 + Math.random() * 8999)}`,
      displayName: guestName || 'Guest Player',
      avatarUrl: null,
      rating: 1200,
      ratingDeviation: 350,
      volatility: 0.06,
      equippedFrame: null,
      equippedEffect: null,
      equippedAvatar: null,
      isGuest: true,
    };
  }
  const u = await db.findUserById(userId);
  if (!u) return buildSocketPlayerInfo(null, guestName, guestId);
  const items = await db.listShopItems(true);
  const map = new Map(items.map((i) => [i.id, i]));
  return {
    userId: u.id,
    isAdmin: u.role === 'admin',
    bot: Boolean(u.bot),
    botLevel: u.botLevel || 3,
    botElo: u.botElo || null,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    rating: Math.round(u.rating),
    ratingDeviation: u.ratingDeviation,
    volatility: u.volatility,
    equippedFrame: u.equippedFrameId ? map.get(u.equippedFrameId) || null : null,
    equippedEffect: u.equippedEffectId ? map.get(u.equippedEffectId) || null : null,
    equippedAvatar: u.equippedAvatarId ? map.get(u.equippedAvatarId) || null : null,
    isGuest: false,
  };
}

function serializeSocketPlayerInfo(player) {
  const { guestId: _guestId, isAdmin: _isAdmin, ...publicPlayer } = player;
  return publicPlayer;
}

function serializeLiveGame(g, adminUserId = null, viewerSide = null) {
  const now = Date.now();
  let whiteMs = g.whiteMs;
  let blackMs = g.blackMs;
  const activeTurnDisconnected = g.turn === 'w' ? g.whiteDisconnectedAt : g.blackDisconnectedAt;
  if (g.status === 'active' && g.moves.length >= 1 && !activeTurnDisconnected) {
    const elapsed = Math.max(0, now - g.lastMoveAt);
    if (g.turn === 'w') whiteMs = Math.max(0, whiteMs - elapsed);
    else blackMs = Math.max(0, blackMs - elapsed);
  }
  // Fog of War: har o'yinchiga faqat ko'rinadigan donalar yuboriladi.
  const viewFen = (g.variant === 'fogOfWar' && viewerSide) ? arenaEngine.fogifyFen(g.fen, viewerSide) : g.fen;
  return {
    id: g.id,
    mode: g.mode,
    variant: g.variant || 'standard',
    arena: arenaEngine.publicState(g.arena || {}),
    fighters: g.fighters || { w: 'voidMage', b: 'flameTyrant' },
    timeControl: g.timeControl,
    rated: g.rated,
    // Account bots are public; admin-account test automation is private to its owner.
    botControl: {
      w: Boolean(g.botControl?.w && (g.white.bot || g.white.userId === adminUserId)),
      b: Boolean(g.botControl?.b && (g.black.bot || g.black.userId === adminUserId)),
    },
    botOfferBy: null,
    botPractice: Boolean(g.botPractice),
    status: g.status,
    result: g.result,
    termination: g.termination,
    ratingChanges: g.ratingChanges || null,
    fen: viewFen,
    initialFen: g.initialFen || g.fen,
    pgn: g.pgn,
    turn: g.turn,
    moves: g.moves.map((m) => ({
      san: m.san,
      from: m.from,
      to: m.to,
      promotion: m.promotion,
      captured: m.captured || null,
      color: m.color,
      thinkMs: m.thinkMs,
      fenAfter: m.fenAfter,
    })),
    white: serializeSocketPlayerInfo(g.white),
    black: serializeSocketPlayerInfo(g.black),
    whiteMs,
    blackMs,
    drawOfferBy: g.drawOfferBy,
    rematchOfferBy: g.rematchOfferBy,
    spectatorCount: g.spectators.size,
    whiteDisconnected: Boolean(g.whiteDisconnectedAt),
    blackDisconnected: Boolean(g.blackDisconnectedAt),
    chat: g.chat.slice(-60),
    createdAt: g.createdAt,
    endedAt: g.endedAt,
    firstMoveRemainingMs: g.status === 'active' && g.moves.length === 0 ? Math.max(0, 60000 - (now - new Date(g.createdAt).getTime())) : null,
  };
}

// Har bir soketga o'z ko'rinishi (fog) bilan holat yuborish.
function broadcastGameState(g) {
  const room = io.sockets.adapter.rooms.get(`game:${g.id}`);
  if (!room || room.size === 0) {
    // Xona bo'sh (masalan, o'yin hali ulangan emas) — to'liq holatni xonaga yuboramiz.
    io.to(`game:${g.id}`).emit('game:state', { game: serializeLiveGame(g) });
    return;
  }
  for (const sid of room) {
    const sock = io.sockets.sockets.get(sid);
    if (!sock) continue;
    const side = getLiveGamePlayerSide(g, sock);
    sock.emit('game:state', { game: serializeLiveGame(g, null, side), playerSide: side });
  }
}

async function mirrorLiveGameToRedis(g) {
  try {
    const snapshot = serializeLiveGame(g);
    if (REDIS_RECOVERY && redisMode === 'redis') {
      // Capture the whole checkpoint before yielding; order writes in one Redis
      // transaction so concurrent socket events cannot mix two game versions.
      const transaction = redisClient.multi().set(`game:${g.id}`, JSON.stringify(snapshot), 'EX', 7200);
      if (g.status !== 'active') {
        if (g.persistedCompletion) transaction.del(`game:recovery:${g.id}`);
      } else {
        const { chess, spectators, whiteSocketId, blackSocketId, ...state } = g;
        // Variant o'yinlari uchun arena holati va pozitsiya hisoblagichlari ham checkpointda saqlanadi:
        // PGN dan tiklab bo'lmaydi (drop/portallar va h.k.), faqat FEN + arena holati yetarli.
        const checkpoint = JSON.stringify({ ...state, whiteMs: snapshot.whiteMs,
          blackMs: snapshot.blackMs, savedAt: Date.now(), version: 1,
          variant: g.variant || 'standard', arena: g.arena || null,
          posCounts: g._posCounts || null });
        transaction.set(`game:recovery:${g.id}`, checkpoint, 'EX', 7200);
      }
      const results = await transaction.exec();
      const failed = results?.find(([err]) => err);
      if (failed) throw failed[0];
    } else {
      await redisClient.set(`game:${g.id}`, JSON.stringify(snapshot), 'EX', 7200);
    }
  } catch (err) {
    if (REDIS_RECOVERY) console.warn('[REDIS CHECKPOINT]', err.message);
  }
}

// Best-effort restoration after a sequential single-instance restart. This is not
// distributed coordination: never run multiple game writers with this option.
const recoveryLoads = new Map();
async function recoverLiveGame(id, socket) {
  if (!REDIS_RECOVERY || redisMode !== 'redis' || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  if (liveGames.has(id)) return liveGames.get(id);
  if (recoveryLoads.has(id)) {
    const loaded = await recoveryLoads.get(id);
    if (loaded) return loaded;
  }
  const pending = (async () => {
    try {
      const raw = await redisClient.get(`game:recovery:${id}`);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      if (saved.version !== 1 || saved.id !== id || saved.status !== 'active' || !saved.white || !saved.black || !Array.isArray(saved.moves)) return null;
      // Only a participant can reactivate a checkpoint and start its grace clock.
      if (!getLiveGamePlayerSide(saved, socket)) return null;
      // A stale checkpoint must never replay a game already finalized in SQL.
      if (await db.getGameById(id)) return null;
      const chess = new Chess();
      const variantId = saved.variant || 'standard';
      if (variantId === 'standard') {
        if (saved.pgn) chess.loadPgn(saved.pgn);
        if (chess.fen() !== saved.fen) throw new Error('Checkpoint FEN does not match PGN');
      } else {
        // Variant: PGN dan tiklab bo'lmaydi — FEN + arena holatini yuklaymiz.
        try { chess.load(saved.fen); } catch { chess.load(new Chess().fen()); }
      }
      const now = Date.now();
      const game = { ...saved, chess, spectators: new Set(), whiteSocketId: null, blackSocketId: null,
        whiteDisconnectedAt: now, blackDisconnectedAt: now, lastMoveAt: now,
        arena: saved.arena || null, _posCounts: saved.posCounts || {},
        variant: variantId };
      liveGames.set(id, game);
      console.log(`[REDIS] Recovered active game ${id} after restart`);
      return game;
    } catch (err) {
      console.warn('[REDIS RECOVERY]', err.message);
      return null;
    }
  })();
  recoveryLoads.set(id, pending);
  try { return await pending; } finally { recoveryLoads.delete(id); }
}

function listLiveGamesSummary() {
  const list = [];
  for (const g of liveGames.values()) {
    if (g.status !== 'active' || g.white.isAdmin || g.black.isAdmin) continue;
    list.push({
      id: g.id,
      variant: g.variant || 'standard',
      timeControl: g.timeControl,
      rated: g.rated,
      moveCount: g.moves.length,
      spectatorCount: g.spectators.size,
      fen: g.fen,
      white: {
        username: g.white.username,
        displayName: g.white.displayName,
        rating: g.white.rating,
        avatarUrl: g.white.avatarUrl,
        equippedFrame: g.white.equippedFrame,
        equippedEffect: g.white.equippedEffect,
        equippedAvatar: g.white.equippedAvatar,
      },
      black: {
        username: g.black.username,
        displayName: g.black.displayName,
        rating: g.black.rating,
        avatarUrl: g.black.avatarUrl,
        equippedFrame: g.black.equippedFrame,
        equippedEffect: g.black.equippedEffect,
        equippedAvatar: g.black.equippedAvatar,
      },
    });
  }
  return list.slice(0, 30);
}

app.get('/api/games/live', (_req, res) => {
  res.json({ games: listLiveGamesSummary() });
});

app.get('/api/games/live/:id', (req, res) => {
  const g = liveGames.get(req.params.id);
  if (!g) return res.status(404).json({ error: 'LIVE_GAME_NOT_FOUND' });
  res.json({ game: serializeLiveGame(g) });
});

async function createAndStartLiveGame({ whitePlayer, blackPlayer, mode, timeControl, rated, variant = 'standard', fighters = null, drafts = null }) {
  if ([whitePlayer.userId, blackPlayer.userId].some((id) => id && unavailableUserIds.has(id))) return null;
  const resolvedTc = resolveTimeControl(timeControl) || resolveTimeControl('5+0');
  const tc = resolvedTc;
  // Bot o'yinlari faqat klassik rejimda (botlar variant qoidalarini bilmaydi).
  const hasBot = Boolean(whitePlayer.bot || blackPlayer.bot);
  const gameVariant = !hasBot && arenaEngine.isVariant(variant) ? variant : 'standard';
  const id = crypto.randomUUID();
  const init = arenaEngine.createInitialState(gameVariant, { seed: id, drafts: drafts || undefined });
  const chess = new Chess(init.fen);
  const cleanFighter = (v, dflt) => (typeof v === 'string' && /^[a-zA-Z][a-zA-Z0-9]{2,31}$/.test(v) ? v : dflt);
  const game = {
    id,
    mode,
    variant: gameVariant,
    arena: init.state,
    fighters: {
      w: cleanFighter(fighters && fighters.w, 'voidMage'),
      b: cleanFighter(fighters && fighters.b, 'flameTyrant'),
    },
    _posCounts: { [arenaEngine.positionKey(init.fen)]: 1 },
    timeControl: tc.key,
    // Reyting faqat klassik shaxmatda; Fun Arena doim casual.
    rated: Boolean(rated && gameVariant === 'standard' && !whitePlayer.isGuest && !blackPlayer.isGuest),
    status: 'active',
    result: '*',
    termination: 'normal',
    chess,
    fen: init.fen,
    initialFen: init.fen,
    pgn: '',
    turn: init.fen.split(' ')[1] === 'b' ? 'b' : 'w',
    moves: [],
    white: whitePlayer,
    black: blackPlayer,
    whiteSocketId: null,
    blackSocketId: null,
    whiteDisconnectedAt: null,
    blackDisconnectedAt: null,
    whiteMs: tc.baseMs,
    blackMs: tc.baseMs,
    incMs: tc.incMs,
    lastMoveAt: Date.now(),
    drawOfferBy: null,
    rematchOfferBy: null,
    spectators: new Set(),
    chat: [],
    createdAt: new Date().toISOString(),
    endedAt: null,
  };
  if (whitePlayer.bot) activatePracticeBot(game, 'w');
  if (blackPlayer.bot) activatePracticeBot(game, 'b');
  liveGames.set(id, game);
  await mirrorLiveGameToRedis(game);
  io.emit('lobby:live_games', listLiveGamesSummary());
  return game;
}

async function finalizeLiveGame(g, result, termination) {
  if (g.status !== 'active') return;
  g.status = g.moves.length < 2 && (termination === 'abandoned' || termination === 'no_first_move') ? 'aborted' : 'completed';
  adminBotSearches.get(g.id)?.abort();
  g.result = g.status === 'aborted' ? '*' : result;
  g.termination = termination;
  g.endedAt = new Date().toISOString();

  // Compute Glicko-2 updates + coin rewards on completed rated games
  let whiteRatingBefore = g.white.rating;
  let blackRatingBefore = g.black.rating;
  let whiteRatingAfter = whiteRatingBefore;
  let blackRatingAfter = blackRatingBefore;
  let coinRewards = { white: 0, black: 0 };

  if (g.status === 'completed' && !g.white.isGuest && !g.black.isGuest) {
    const wUser = await db.findUserById(g.white.userId);
    const bUser = await db.findUserById(g.black.userId);
    if (wUser && bUser) {
      whiteRatingBefore = wUser.rating;
      blackRatingBefore = bUser.rating;

      const wScore = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
      const bScore = 1 - wScore;

      if (g.rated) {
        const wNext = computeGlicko2Single(wUser, bUser, wScore);
        const bNext = computeGlicko2Single(bUser, wUser, bScore);
        whiteRatingAfter = wNext.rating;
        blackRatingAfter = bNext.rating;

        await db.updateUser(wUser.id, {
          rating: wNext.rating,
          ratingDeviation: wNext.ratingDeviation,
          volatility: wNext.volatility,
          gamesPlayed: wUser.gamesPlayed + 1,
          gamesWon: wUser.gamesWon + (wScore === 1 ? 1 : 0),
          gamesDrawn: wUser.gamesDrawn + (wScore === 0.5 ? 1 : 0),
          gamesLost: wUser.gamesLost + (wScore === 0 ? 1 : 0),
        });
        await db.updateUser(bUser.id, {
          rating: bNext.rating,
          ratingDeviation: bNext.ratingDeviation,
          volatility: bNext.volatility,
          gamesPlayed: bUser.gamesPlayed + 1,
          gamesWon: bUser.gamesWon + (bScore === 1 ? 1 : 0),
          gamesDrawn: bUser.gamesDrawn + (bScore === 0.5 ? 1 : 0),
          gamesLost: bUser.gamesLost + (bScore === 0 ? 1 : 0),
        });
        g.ratingChanges = {
          white: { before: Math.round(whiteRatingBefore), after: Math.round(whiteRatingAfter) },
          black: { before: Math.round(blackRatingBefore), after: Math.round(blackRatingAfter) },
        };
      }

      // Coin economy (only if at least 6 half-moves played so instant quits don't farm)
      if (g.moves.length >= 6 && !g.botPractice) {
        const wCoins = wScore === 1 ? 15 : wScore === 0.5 ? 6 : 3;
        const bCoins = bScore === 1 ? 15 : bScore === 0.5 ? 6 : 3;
        coinRewards = { white: wCoins, black: bCoins };
        await db.recordCoinTx(
          wUser.id,
          wCoins,
          wScore === 1 ? 'match_win' : wScore === 0.5 ? 'match_draw' : 'match_participation',
          { gameId: g.id }
        );
        await db.recordCoinTx(
          bUser.id,
          bCoins,
          bScore === 1 ? 'match_win' : bScore === 0.5 ? 'match_draw' : 'match_participation',
          { gameId: g.id }
        );
      }
    }
  }

  // Anti-cheat analysis on completed games (faqat klassik shaxmatda — variant SANlari boshqa tabiatli)
  const isStandardGame = (g.variant || 'standard') === 'standard';
  const wCheat = !isStandardGame || g.botUsed?.w ? { score: 0, flagged: false, details: isStandardGame ? 'Disclosed practice bot' : 'Variant game' } : analyzeSideAntiCheat(g.moves, 'w');
  const bCheat = !isStandardGame || g.botUsed?.b ? { score: 0, flagged: false, details: isStandardGame ? 'Disclosed practice bot' : 'Variant game' } : analyzeSideAntiCheat(g.moves, 'b');
  const maxCheatScore = Math.max(wCheat.score, bCheat.score);
  const cheatFlagged = wCheat.flagged || bCheat.flagged;

  await db.saveCompletedGame({
    id: g.id,
    whiteId: g.white.userId,
    blackId: g.black.userId,
    whiteName: g.white.displayName,
    blackName: g.black.displayName,
    mode: g.mode,
    variant: g.variant || 'standard',
    timeControl: g.timeControl,
    rated: g.rated,
    status: g.status,
    result: g.result,
    termination: g.termination,
    fen: g.fen,
    pgn: g.pgn,
    moves: g.moves.map(({ san, from, to, color, thinkMs }) => ({ san, from, to, color, thinkMs })),
    whiteRatingBefore: Math.round(whiteRatingBefore),
    blackRatingBefore: Math.round(blackRatingBefore),
    whiteRatingAfter: Math.round(whiteRatingAfter),
    blackRatingAfter: Math.round(blackRatingAfter),
    cheatScore: maxCheatScore,
    cheatFlagged,
    createdAt: g.createdAt,
    endedAt: g.endedAt,
  });
  monthlyRankCache.delete(g.white.userId);
  monthlyRankCache.delete(g.black.userId);
  leaderboardCache.clear();
  // Only remove the restart checkpoint once the completed game is durable.
  g.persistedCompletion = true;

  if (cheatFlagged) {
    const suspectId = wCheat.flagged ? g.white.userId : g.black.userId;
    const suspectDetails = wCheat.flagged ? wCheat.details : bCheat.details;
    if (suspectId) {
      await db.createReport({
        reporterId: null,
        reportedUserId: suspectId,
        gameId: g.id,
        category: 'cheating',
        details: `Auto-flagged engine/bot telemetry (score=${maxCheatScore}): ${suspectDetails}`,
      });
    }
  }

  const snapshot = serializeLiveGame(g);
  io.to(`game:${g.id}`).emit('game:over', {
    game: snapshot,
    ratingDelta: g.ratingChanges ? {
      white: g.ratingChanges.white.after - g.ratingChanges.white.before,
      black: g.ratingChanges.black.after - g.ratingChanges.black.before,
    } : null,
    coinRewards,
  });
  io.emit('lobby:live_games', listLiveGamesSummary());
  if (g.status === 'completed' && g.pgn && (g.variant || 'standard') === 'standard') queueGameAnalysis(g.id, g.pgn, g.endedAt);
  await mirrorLiveGameToRedis(g);

  // Retain completed snapshot in memory briefly for post-game rematch offers, then clean up
  setTimeout(() => {
    const cur = liveGames.get(g.id);
    if (cur && cur.status !== 'active') liveGames.delete(g.id);
  }, 10 * 60 * 1000);
}

// Socket authentication middleware (allows authenticated users + seamless guest spectators/friend-play)
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    const guestId = String(socket.handshake.auth?.guestId || crypto.randomUUID()).slice(0, 48);
    const guestName = String(socket.handshake.auth?.guestName || 'Guest').slice(0, 24);
    socket.data.guestId = guestId;
    socket.data.guestName = guestName;

    if (token) {
      const decoded = jwt.verify(token, JWT_ACCESS_SECRET);
      if (decoded.typ === 'access') {
        const user = await db.findUserById(decoded.sub);
        if (user && !user.isBanned && !user.bot) {
          socket.data.userId = user.id;
          socket.data.username = user.username;
          return next();
        }
      }
    }
    socket.data.userId = null;
    socket.data.username = null;
    return next();
  } catch {
    socket.data.userId = null;
    socket.data.username = null;
    return next();
  }
});

function getSocketIdentityKey(socket) {
  return socket.data.userId ? `u:${socket.data.userId}` : `g:${socket.data.guestId}`;
}

// Live presence: userId -> open socket count (per process). Friends are
// notified on the 0<->1 transition so clients can render online dots.
const onlineUserSockets = new Map();

function isUserOnline(userId) {
  return enabledBotIds.has(String(userId)) || (onlineUserSockets.get(String(userId)) || 0) > 0;
}

async function notifyFriendsPresence(userId, online) {
  try {
    const relations = await db.listFriendships(String(userId));
    for (const rel of relations) {
      if (rel.status !== 'accepted') continue;
      const friendId = rel.requesterId === userId ? rel.addresseeId : rel.requesterId;
      io.to(`user:${friendId}`).emit('presence:update', { userId, online });
    }
  } catch {
    // presence notifications are best-effort
  }
}

function retainUserSocket(userId) {
  const key = String(userId);
  const prev = onlineUserSockets.get(key) || 0;
  onlineUserSockets.set(key, prev + 1);
  if (prev === 0) void notifyFriendsPresence(key, true);
}

function releaseUserSocket(userId) {
  const key = String(userId);
  const prev = onlineUserSockets.get(key) || 0;
  if (prev <= 1) {
    onlineUserSockets.delete(key);
    if (prev === 1) void notifyFriendsPresence(key, false);
  } else {
    onlineUserSockets.set(key, prev - 1);
  }
}

function removeSocketFromQueues(socketId) {
  for (const [tc, queue] of matchmakingQueues.entries()) {
    const filtered = queue.filter((e) => e.socketId !== socketId);
    matchmakingQueues.set(tc, filtered);
  }
}

async function executeLiveMove(socket, data = {}, ack) {
  // Client `{ gameId, move: { from, to, ... } }` yuborishi mumkin — ichki obyektni ochamiz.
  const nested = data && typeof data === 'object' ? data.move : null;
  const d = nested && typeof nested === 'object' ? { ...nested, gameId: data.gameId ?? nested.gameId } : data;
  const { gameId, from, to, promotion, expectedFen, drop, duckTo } = d || {};
    const reply = (payload) => { if (typeof ack === 'function') ack(payload); };
    const rejectMove = (reason, game, playerSide) => {
      const payload = { reason, game: game ? serializeLiveGame(game, null, playerSide) : undefined, playerSide };
      if (typeof ack === 'function') reply({ ok: false, ...payload });
      else socket.emit('game:invalid_move', payload);
    };
    if (!(await allowSocketEvent(`mv:${socket.id}`, 12, 5))) {
      return rejectMove('RATE_LIMITED', null, null);
    }
    const g = liveGames.get(String(gameId || ''));
    if (!g || g.status !== 'active') return rejectMove('GAME_NOT_ACTIVE', g, null);

    if (expectedFen && g.fen !== expectedFen) return rejectMove('BOT_POSITION_CHANGED', g, null);
    const playerSide = resolveAndBindLiveGamePlayerSide(g, socket);

    if (!playerSide || playerSide !== g.turn) {
      return rejectMove('NOT_YOUR_TURN', g, playerSide);
    }

    const now = Date.now();
    if (g.moves.length === 0 && now - new Date(g.createdAt).getTime() >= 60000) {
      await finalizeLiveGame(g, '*', 'no_first_move');
      return rejectMove('GAME_NOT_ACTIVE', g, playerSide);
    }
    const thinkMs = g.moves.length >= 1 ? Math.max(0, now - g.lastMoveAt) : 0;

    // Soatni yurishdan oldin tekshiramiz, lekin noqonuniy yurishda yechmaymiz:
    // lastMoveAt o'zgarmagan — ikki marta ayirish bo'lmasin.
    if (g.moves.length >= 1 && duckTo === undefined) {
      const remaining = playerSide === 'w' ? g.whiteMs : g.blackMs;
      if (remaining <= thinkMs) {
        if (playerSide === 'w') g.whiteMs = 0;
        else g.blackMs = 0;
        await finalizeLiveGame(g, playerSide === 'w' ? '0-1' : '1-0', 'timeout');
        return rejectMove('TIMEOUT', g, playerSide);
      }
    }

    // Qoidalar dvigateli: standart yurish, drop, 960-kastling, o'rdak qo'yish.
    const res = arenaEngine.applyMove(g, { from, to, promotion, drop, duckTo }, playerSide);
    if (!res.ok) return rejectMove(res.reason || 'ILLEGAL_MOVE', g, playerSide);

    // O'rdak qo'yish yurish emas: soat va moves o'zgarmaydi.
    if (res.isDuckPlacement) {
      g.fen = res.fen;
      g.turn = res.turn;
      g.chess = res.chess;
      g.lastMoveAt = now;
      broadcastGameState(g);
      reply({ ok: true });
      await mirrorLiveGameToRedis(g);
      return;
    }

    if (g.moves.length >= 1) {
      if (playerSide === 'w') g.whiteMs = Math.max(0, g.whiteMs - thinkMs) + g.incMs;
      else g.blackMs = Math.max(0, g.blackMs - thinkMs) + g.incMs;
    }

    const isStandardGame = (g.variant || 'standard') === 'standard';
    let telemetry = { legalCount: 20, matchedTopHeuristic: false };
    if (isStandardGame && g.moves.length >= 6) {
      const uci = `${res.move.from}${res.move.to}${res.move.promotion || ''}`;
      try { telemetry = evaluateMoveTelemetry(g.fen, uci); } catch { telemetry = { legalCount: 20, matchedTopHeuristic: false }; }
    }

    g.fen = res.fen;
    g.turn = res.turn;
    g.chess = res.chess || g.chess;
    g.lastMoveAt = now;
    g.drawOfferBy = null;
    g.moves.push({
      ply: g.moves.length + 1,
      san: res.move.san,
      from: res.move.from,
      to: res.move.to,
      promotion: res.move.promotion || null,
      color: res.move.color,
      thinkMs,
      legalCount: telemetry.legalCount,
      matchedTopHeuristic: telemetry.matchedTopHeuristic,
      fenAfter: res.move.fenAfter,
    });
    g.pgn = isStandardGame ? g.chess.pgn() : arenaEngine.buildPgn(g.moves);

    // Animatsiya hodisasi: ikkala o'yinchi bir xil kinematikani ko'radi.
    const fxId = res.fx.promotion ? 'promote' : res.fx.castle ? 'castle' : res.fx.check ? 'check' : res.fx.capture ? 'capture' : 'move';
    io.to(`game:${g.id}`).emit('fx:event', {
      id: fxId, by: playerSide, fighters: g.fighters, variant: g.variant || 'standard',
      from: res.move.from, to: res.move.to,
    });

    broadcastGameState(g);
    reply({ ok: true });

    if (res.termination) {
      await finalizeLiveGame(g, res.termination.result, res.termination.termination);
    } else {
      await mirrorLiveGameToRedis(g);
    }
  }

io.on('connection', (socket) => {
  if (socket.data.userId) {
    socket.join(`user:${socket.data.userId}`);
    retainUserSocket(socket.data.userId);
    socket.data.presenceUserId = String(socket.data.userId);
  }
  // Wrap registered event handlers rather than Socket.IO middleware so asynchronous
  // DB/Redis waits are included. The ack and payload are passed through unchanged.
  if (PERF_LOG) {
    const originalOn = socket.on;
    socket.on = function (event, handler) {
      if (typeof handler !== 'function') return originalOn.call(this, event, handler);
      return originalOn.call(this, event, function (...args) {
        const started = process.hrtime.bigint();
        try {
          const result = handler.apply(this, args);
          if (result && typeof result.then === 'function') {
            return result.finally(() => logPerf('socket', event, started));
          }
          logPerf('socket', event, started);
          return result;
        } catch (err) {
          logPerf('socket', event, started);
          throw err;
        }
      });
    };
  }
  // Never await Redis before attaching socket listeners, or early emits from clients can drop.
  Promise.resolve(redisClient.sadd('presence:online', getSocketIdentityKey(socket))).catch(() => {});

  socket.emit('lobby:live_games', listLiveGamesSummary());

  // Re-authenticate socket seamlessly after token refresh
  socket.on('auth:refresh_socket', async ({ token }) => {
    try {
      if (!token) return;
      const decoded = jwt.verify(token, JWT_ACCESS_SECRET);
      const user = await db.findUserById(decoded.sub);
      if (user && !user.isBanned && !user.bot) {
        const previousIdentityKey = getSocketIdentityKey(socket);
        if (socket.data.userId && socket.data.userId !== user.id) socket.leave(`user:${socket.data.userId}`);
        if (socket.data.presenceUserId && socket.data.presenceUserId !== String(user.id)) {
          releaseUserSocket(socket.data.presenceUserId);
          socket.data.presenceUserId = null;
        }
        socket.data.userId = user.id;
        socket.join(`user:${user.id}`);
        if (!socket.data.presenceUserId) {
          socket.data.presenceUserId = String(user.id);
          retainUserSocket(user.id);
        }
        socket.data.username = user.username;
        const nextIdentityKey = getSocketIdentityKey(socket);
        if (previousIdentityKey !== nextIdentityKey) {
          Promise.resolve(redisClient.srem('presence:online', previousIdentityKey)).catch(() => {});
          Promise.resolve(redisClient.sadd('presence:online', nextIdentityKey)).catch(() => {});
        }
        socket.emit('auth:socket_ok', { userId: user.id });
      }
    } catch {
      // ignore invalid
    }
  });

  // Matchmaking Queue
  socket.on('matchmaking:join', async ({ timeControl = '5+0', rated = true } = {}) => {
    if (!(await allowSocketEvent(`mm:${socket.id}`, 8, 20))) {
      return socket.emit('error:toast', { code: 'RATE_LIMITED' });
    }
    const resolvedTc = resolveTimeControl(timeControl);
    timeControl = resolvedTc ? resolvedTc.key : '5+0';
    if (rated && !socket.data.userId) {
      return socket.emit('error:toast', { code: 'LOGIN_REQUIRED_FOR_RATED' });
    }
    removeSocketFromQueues(socket.id);

    const player = await buildSocketPlayerInfo(socket.data.userId, socket.data.guestName, socket.data.guestId);
    const queue = matchmakingQueues.get(timeControl) || [];
    queue.push({
      socketId: socket.id,
      identityKey: getSocketIdentityKey(socket),
      player,
      rated: Boolean(rated && socket.data.userId),
      joinedAt: Date.now(),
    });
    matchmakingQueues.set(timeControl, queue);
    Promise.resolve(redisClient.zadd(`matchmaking:queue:${timeControl}`, player.rating, socket.id)).catch(() => {});
    socket.emit('matchmaking:waiting', { timeControl, queueSize: queue.length });
  });

  socket.on('matchmaking:leave', async () => {
    removeSocketFromQueues(socket.id);
    for (const tc of Object.keys(TIME_CONTROLS)) {
      Promise.resolve(redisClient.zrem(`matchmaking:queue:${tc}`, socket.id)).catch(() => {});
    }
    socket.emit('matchmaking:left');
  });

  // Live friend challenges are targeted; the six-digit room code alone is not
  // sufficient for another account to accept an invite.
  const sendTargetedChallenge = (friendsOnly) => async ({ userId, timeControl = '5+0' } = {}, ack) => {
    const reply = (data) => { if (typeof ack === 'function') ack(data); };
    try {
      if (!(await allowSocketEvent(`ch:${socket.id}`, 10, 60))) return reply({ ok: false, reason: 'RATE_LIMITED' });
      if (!socket.data.userId || typeof userId !== 'string' || !/^[0-9a-f-]{36}$/i.test(userId) || userId === socket.data.userId) return reply({ ok: false, reason: 'INVALID_USER' });
      const [relation, sender, target] = await Promise.all([db.findFriendship(socket.data.userId, userId), db.findUserById(socket.data.userId), db.findUserById(userId)]);
      if (!sender || !target || sender.isBanned || target.isBanned) return reply({ ok: false, reason: 'PLAYER_UNAVAILABLE' });
      if (target.bot) {
        if (!target.botEnabled) return reply({ok:false,reason:'PLAYER_UNAVAILABLE'});
        const creator=await buildSocketPlayerInfo(sender.id,'','');
        const opponent=await buildSocketPlayerInfo(target.id,'','');
        if (checkersService.hasActiveUser(sender.id) || [...liveGames.values()].some(g=>g.status==='active'&&[g.white.userId,g.black.userId].includes(sender.id))) return reply({ok:false,reason:'PLAYER_BUSY'});
        const game=await createAndStartLiveGame({whitePlayer:creator,blackPlayer:opponent,mode:'bot',timeControl,rated:false});
        if(!game) return reply({ok:false,reason:'PLAYER_BUSY'});
        socket.emit('match:found',{gameId:game.id,game:serializeLiveGame(game),playerSide:'w'});
        return reply({ok:true,gameId:game.id});
      }
      if (friendsOnly && (!relation || relation.status !== 'accepted')) return reply({ ok: false, reason: 'FRIENDS_ONLY' });
      if ([...liveGames.values()].some((g) => g.status === 'active' && [g.white.userId, g.black.userId].some((id) => id && (id === userId || id === sender.id)))) return reply({ ok: false, reason: 'PLAYER_BUSY' });
      if (!io.sockets.adapter.rooms.get(`user:${userId}`)?.size) return reply({ ok: false, reason: 'PLAYER_OFFLINE' });
      const code = crypto.randomBytes(3).toString('hex').toUpperCase();
      const creator = await buildSocketPlayerInfo(sender.id, sender.username, '');
      const tc = TIME_CONTROLS[timeControl] ? timeControl : '5+0';
      const createdAt = Date.now();
      challengeRooms.set(code, { code, creatorSocketId: socket.id, creatorIdentityKey: getSocketIdentityKey(socket), creator, timeControl: tc, color: 'random', rated: false, targetUserId: userId, friendsOnly, createdAt });
      const expiry = setTimeout(() => { const room = challengeRooms.get(code); if (room && room.createdAt === createdAt) { challengeRooms.delete(code); io.to(`user:${userId}`).emit('challenge:expired', { code }); } }, 120000);
      expiry.unref();
      io.to(`user:${userId}`).emit('challenge:incoming', { code, from: { username: sender.username, displayName: sender.displayName }, timeControl: tc, expiresAt: createdAt + 120000 });
      reply({ ok: true });
    } catch (err) { console.error('[FRIEND CHALLENGE]', err.message); reply({ ok: false, reason: 'INTERNAL_ERROR' }); }
  };
  socket.on('challenge:friend', sendTargetedChallenge(true));
  socket.on('challenge:player', sendTargetedChallenge(false));
  socket.on('challenge:decline', ({ code } = {}) => {
    const room = challengeRooms.get(String(code || '').toUpperCase());
    if (!room || !room.targetUserId || room.targetUserId !== socket.data.userId) return;
    challengeRooms.delete(room.code);
    io.to(room.creatorSocketId).emit('challenge:declined');
    io.to(`user:${room.targetUserId}`).emit('challenge:expired', { code: room.code });
  });

  // Taklif xonasi: share-link orqali o'yin yaratish (variant, vaqt, rang, reyting, jangchi, draft).
  const cleanFighterId = (v) => (typeof v === 'string' && /^[a-zA-Z][a-zA-Z0-9]{2,31}$/.test(v) ? v : null);
  const cleanDraftId = (v) => (typeof v === 'string' && arenaEngine.DRAFT_TEMPLATES.some((t) => t.id === v) ? v : null);
  const publicChallengeRoom = (room) => ({
    code: room.code,
    variant: room.variant || 'standard',
    timeControl: room.timeControl,
    color: room.color || 'random',
    rated: Boolean(room.rated),
    hostName: room.creator ? room.creator.displayName : '',
    hostUsername: room.creator ? room.creator.username : '',
    hostRating: room.creator ? Math.round(room.creator.rating || 0) : 0,
    fighterW: room.fighter || null,
    draftW: room.draft || null,
    expiresAt: room.createdAt + (room.targetUserId ? 120000 : 600000),
  });

  socket.on('challenge:create', async ({ timeControl = '5+0', color = 'random', rated = false, variant = 'standard', fighter = null, draft = null } = {}) => {
    if (!(await allowSocketEvent(`ch:${socket.id}`, 10, 60))) {
      return socket.emit('error:toast', { code: 'RATE_LIMITED' });
    }
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    const creator = await buildSocketPlayerInfo(socket.data.userId, socket.data.guestName, socket.data.guestId);
    const resolvedTc = resolveTimeControl(timeControl) || resolveTimeControl('5+0');
    const cleanVariant = arenaEngine.isVariant(variant) ? variant : 'standard';
    challengeRooms.set(code, {
      code,
      creatorSocketId: socket.id,
      creatorIdentityKey: getSocketIdentityKey(socket),
      creator,
      timeControl: resolvedTc.key,
      color: ['white', 'black', 'random'].includes(color) ? color : 'random',
      // Reyting faqat klassikda — Fun Arena doim casual.
      rated: Boolean(rated && socket.data.userId && cleanVariant === 'standard'),
      variant: cleanVariant,
      fighter: cleanFighterId(fighter),
      draft: cleanDraftId(draft),
      createdAt: Date.now(),
    });
    socket.join(`challenge:${code}`);
    // Link-taklif 10 daqiqa yashaydi (kodli do'st taklifi 2 daqiqa — yuqoridagi targeted yo'l).
    const expiry = setTimeout(() => { const room = challengeRooms.get(code); if (room) { challengeRooms.delete(code); io.to(`challenge:${code}`).emit('challenge:expired', { code }); } }, 600000);
    expiry.unref();
    socket.emit('challenge:created', { code, timeControl: resolvedTc.key, color, rated: Boolean(rated && cleanVariant === 'standard'), variant: cleanVariant });
  });

  // Mehmon sozlamalarni qabul qilishdan oldin ko'radi va jonli yangilanishlarni oladi.
  socket.on('challenge:preview', ({ code } = {}, ack) => {
    const reply = (data) => { if (typeof ack === 'function') ack(data); };
    const room = challengeRooms.get(String(code || '').trim().toUpperCase());
    if (!room) return reply({ ok: false, reason: 'CHALLENGE_NOT_FOUND' });
    if (room.targetUserId && room.targetUserId !== socket.data.userId) return reply({ ok: false, reason: 'CHALLENGE_NOT_FOUND' });
    socket.join(`challenge:${room.code}`);
    const payload = { ok: true, room: publicChallengeRoom(room) };
    reply(payload);
    if (typeof ack !== 'function') socket.emit('challenge:preview', payload);
  });

  // Host mehmon kelguncha sozlamalarni jonli o'zgartira oladi.
  socket.on('challenge:update', ({ code, timeControl, color, rated, variant, fighter, draft } = {}, ack) => {
    const reply = (data) => { if (typeof ack === 'function') ack(data); };
    const room = challengeRooms.get(String(code || '').trim().toUpperCase());
    if (!room || room.creatorIdentityKey !== getSocketIdentityKey(socket)) return reply({ ok: false, reason: 'CHALLENGE_NOT_FOUND' });
    if (timeControl !== undefined) { const rt = resolveTimeControl(timeControl); if (rt) room.timeControl = rt.key; }
    if (color !== undefined && ['white', 'black', 'random'].includes(color)) room.color = color;
    if (variant !== undefined && arenaEngine.isVariant(variant)) room.variant = variant;
    if (fighter !== undefined) room.fighter = cleanFighterId(fighter);
    if (draft !== undefined) room.draft = cleanDraftId(draft);
    room.rated = Boolean(rated && socket.data.userId && (room.variant || 'standard') === 'standard');
    io.to(`challenge:${room.code}`).emit('challenge:updated', { room: publicChallengeRoom(room) });
    reply({ ok: true, room: publicChallengeRoom(room) });
  });

  socket.on('challenge:cancel', ({ code } = {}) => {
    const room = challengeRooms.get(String(code || '').trim().toUpperCase());
    if (!room || room.creatorIdentityKey !== getSocketIdentityKey(socket)) return;
    challengeRooms.delete(room.code);
    io.to(`challenge:${room.code}`).emit('challenge:expired', { code: room.code });
  });

  socket.on('challenge:accept', async ({ code, fighter = null, draft = null } = {}) => {
    const cleanCode = String(code || '').trim().toUpperCase();
    const room = challengeRooms.get(cleanCode);
    if (!room || (room.targetUserId && (room.targetUserId !== socket.data.userId || Date.now() - room.createdAt >= 120000))) return socket.emit('error:toast', { code: 'CHALLENGE_NOT_FOUND' });
    if (!room.targetUserId && Date.now() - room.createdAt >= 600000) { challengeRooms.delete(cleanCode); return socket.emit('error:toast', { code: 'CHALLENGE_NOT_FOUND' }); }
    if (room.creatorIdentityKey === getSocketIdentityKey(socket)) {
      return socket.emit('error:toast', { code: 'CANNOT_PLAY_SELF' });
    }
    const creatorSock = io.sockets.sockets.get(room.creatorSocketId);
    if (!creatorSock) {
      challengeRooms.delete(cleanCode);
      return socket.emit('error:toast', { code: 'CHALLENGE_CREATOR_OFFLINE' });
    }
    // Mehmonning jangchisi/qo'shimcha tanlovi xonaga yoziladi (hostga ham ko'rinadi).
    room.acceptorFighter = cleanFighterId(fighter);
    room.acceptorDraft = cleanDraftId(draft);
    // Taklifni avval band qilamiz — ikki qurilma bir vaqtda qabul qila olmasin.
    challengeRooms.delete(cleanCode);
    if (room.targetUserId) {
      io.to(`user:${room.targetUserId}`).emit('challenge:expired', { code: cleanCode });
      const [relation, sender, target] = await Promise.all([
        db.findFriendship(room.creator.userId, room.targetUserId),
        db.findUserById(room.creator.userId), db.findUserById(room.targetUserId),
      ]);
      if ((room.friendsOnly && (!relation || relation.status !== 'accepted')) || !sender || !target || sender.isBanned || target.isBanned ||
          [...liveGames.values()].some((g) => g.status === 'active' && [g.white.userId, g.black.userId].some((id) => id && (id === sender.id || id === target.id)))) {
        return socket.emit('error:toast', { code: 'CHALLENGE_NOT_AVAILABLE' });
      }
    }

    const acceptor = await buildSocketPlayerInfo(socket.data.userId, socket.data.guestName, socket.data.guestId);
    let creatorIsWhite = room.color === 'white' ? true : room.color === 'black' ? false : Math.random() < 0.5;
    const whitePlayer = creatorIsWhite ? room.creator : acceptor;
    const blackPlayer = creatorIsWhite ? acceptor : room.creator;

    const game = await createAndStartLiveGame({
      whitePlayer,
      blackPlayer,
      mode: 'challenge',
      timeControl: room.timeControl,
      rated: room.rated && !whitePlayer.isGuest && !blackPlayer.isGuest,
      variant: room.variant || 'standard',
      fighters: creatorIsWhite
        ? { w: room.fighter, b: room.acceptorFighter }
        : { w: room.acceptorFighter, b: room.fighter },
      drafts: creatorIsWhite
        ? { w: room.draft || 'balanced', b: room.acceptorDraft || 'balanced' }
        : { w: room.acceptorDraft || 'balanced', b: room.draft || 'balanced' },
    });

    if (!game) return socket.emit('error:toast', { code: 'PLAYER_UNAVAILABLE' });
    game.whiteSocketId = creatorIsWhite ? creatorSock.id : socket.id;
    game.blackSocketId = creatorIsWhite ? socket.id : creatorSock.id;

    creatorSock.join(`game:${game.id}`);
    socket.join(`game:${game.id}`);
    creatorSock.emit('match:found', {
      gameId: game.id,
      game: serializeLiveGame(game, null, creatorIsWhite ? 'w' : 'b'),
      playerSide: creatorIsWhite ? 'w' : 'b',
    });
    socket.emit('match:found', {
      gameId: game.id,
      game: serializeLiveGame(game, null, creatorIsWhite ? 'b' : 'w'),
      playerSide: creatorIsWhite ? 'b' : 'w',
    });
  });

  // Find and restore a player's active game after a reload or a new socket connection.
  socket.on('game:resume', async ({ gameId } = {}) => {
    const preferred = gameId ? liveGames.get(String(gameId)) || await recoverLiveGame(String(gameId), socket) : null;
    let game =
      preferred?.status === 'active' && getLiveGamePlayerSide(preferred, socket) ? preferred : null;

    if (!game) {
      game = [...liveGames.values()]
        .filter((candidate) => candidate.status === 'active' && getLiveGamePlayerSide(candidate, socket))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] || null;
    }

    if (!game) {
      socket.emit('game:resume_none');
      return;
    }
    const side = resolveAndBindLiveGamePlayerSide(game, socket);
    socket.emit('game:resume_found', {
      game: serializeLiveGame(game, null, side),
      playerSide: side,
    });
  });

  // Join / Reconnect / Spectate a Live Game. Rejoining restores the authoritative board,
  // clocks, chat, offers and disconnection status from the server snapshot.
  socket.on('game:join', async ({ gameId } = {}) => {
    const cleanGameId = String(gameId || '');
    const g = liveGames.get(cleanGameId) || await recoverLiveGame(cleanGameId, socket);
    if (!g) {
      const archived = await db.getGameById(cleanGameId);
      if (archived) {
        return socket.emit('game:state', { game: { ...archived, archived: true }, playerSide: null });
      }
      return socket.emit('error:toast', { code: 'GAME_NOT_FOUND' });
    }

    socket.join(`game:${g.id}`);
    const playerSide = resolveAndBindLiveGamePlayerSide(g, socket);
    if (!playerSide && socket.id !== g.whiteSocketId && socket.id !== g.blackSocketId) {
      g.spectators.add(socket.id);
    }

    await mirrorLiveGameToRedis(g);
    socket.emit('game:state', { game: serializeLiveGame(g, null, playerSide), playerSide });
    io.to(`game:${g.id}`).emit('game:spectators', { count: g.spectators.size });
  });

  // Shared authoritative move path for human and disclosed practice bot moves.
  const executeMove = (data, ack) => executeLiveMove(socket, data, ack);
  socket.on('game:move', executeMove);
  // Qobiliyatlar (Mana, Kartalar, Vaqt orqaga): serverda tekshiriladi, klientga ishonilmaydi.
  socket.on('game:ability', async ({ gameId, ability, from, to, square } = {}, ack) => {
    const reply = (payload) => { if (typeof ack === 'function') ack(payload); };
    const g = liveGames.get(String(gameId || ''));
    if (!g || g.status !== 'active') return reply({ ok: false, reason: 'GAME_NOT_ACTIVE' });
    const side = resolveAndBindLiveGamePlayerSide(g, socket);
    if (!side || side !== g.turn) return reply({ ok: false, reason: 'NOT_YOUR_TURN' });
    const now = Date.now();
    const thinkMs = g.moves.length >= 1 ? Math.max(0, now - g.lastMoveAt) : 0;
    const res = arenaEngine.applyAbility(g, { ability, from, to, square }, side);
    if (!res.ok) return reply({ ok: false, reason: res.reason || 'ABILITY_REJECTED' });
    g.fen = res.fen;
    g.turn = res.turn;
    g.chess = res.chess || g.chess;
    if (res.rewindPops) {
      // Vaqt orqaga: oxirgi plylar moves ro'yxatidan kesiladi, PGN qayta quriladi.
      g.moves.length = Math.max(0, g.moves.length - res.rewindPops);
      g.pgn = arenaEngine.buildPgn(g.moves);
      g._posCounts = {};
      for (const mv of g.moves) { const k = arenaEngine.positionKey(mv.fenAfter); g._posCounts[k] = (g._posCounts[k] || 0) + 1; }
    } else if (res.moveSan) {
      // Navbatni oluvchi qobiliyat yurish sifatida yoziladi (soat ham yechiladi).
      if (g.moves.length >= 1) {
        if (side === 'w') g.whiteMs = Math.max(0, g.whiteMs - thinkMs) + g.incMs;
        else g.blackMs = Math.max(0, g.blackMs - thinkMs) + g.incMs;
      }
      g.moves.push({
        ply: g.moves.length + 1, san: res.moveSan, from: from || square || null, to: to || square || null,
        promotion: null, color: side, thinkMs, legalCount: 20, matchedTopHeuristic: false, fenAfter: res.fen,
      });
      g.pgn = arenaEngine.buildPgn(g.moves);
    }
    g.lastMoveAt = now;
    io.to(`game:${g.id}`).emit('fx:event', { id: 'ability', ability, by: side, fighters: g.fighters, variant: g.variant || 'standard' });
    broadcastGameState(g);
    reply({ ok: true });
    if (res.termination) await finalizeLiveGame(g, res.termination.result, res.termination.termination);
    else await mirrorLiveGameToRedis(g);
  });


  socket.on('game:bot_respond', async ({ gameId, accept } = {}, ack) => {
    const reply = payload => { if (typeof ack === 'function') ack(payload); };
    const g = liveGames.get(String(gameId || ''));
    if (!g || g.status !== 'active') return reply({ ok: false, reason: 'GAME_NOT_ACTIVE' });
    const side = getLiveGamePlayerSide(g, socket);
    const offeredBy = g.botOfferBy;
    if (!side || !offeredBy || side === offeredBy || typeof accept !== 'boolean') return reply({ ok: false, reason: 'INVALID_BOT_OFFER' });
    const owner = await db.findUserById(g[offeredBy === 'w' ? 'white' : 'black'].userId).catch(() => null);
    if (g.status !== 'active' || g.botOfferBy !== offeredBy || owner?.role !== 'admin' || owner.isBanned) return reply({ ok: false, reason: 'INVALID_BOT_OFFER' });
    g.botOfferBy = null;
    if (accept) {
      g.botControl ||= { w: false, b: false };
      g.botControl[offeredBy] = true;
      g.botUsed ||= { w: false, b: false };
      g.botUsed[offeredBy] = true;
      g.botPractice = true;
      g.rated = false;
      g.chess.header('Event', 'Disclosed Stockfish practice - unrated, no rewards');
      g.pgn = g.chess.pgn();
    }
    broadcastGameState(g);
    await mirrorLiveGameToRedis(g);
    reply({ ok: true });
  });

  socket.on('game:admin_bot_step', async ({ gameId } = {}, ack) => {
    const reply = payload => { if (typeof ack === 'function') ack(payload); };
    if (!await allowSocketEvent(`bot:${socket.id}`, 8, 10)) return reply({ ok: false, reason: 'RATE_LIMITED' });
    const g = liveGames.get(String(gameId || ''));
    const side = g && getLiveGamePlayerSide(g, socket);
    if (!g || (g.variant || 'standard') !== 'standard') return reply({ ok: false, reason: 'BOT_NOT_AVAILABLE_FOR_VARIANT' });
    if (!g || g.status !== 'active' || !side || !g.botControl?.[side] || g.turn !== side) return reply({ ok: false, reason: 'BOT_NOT_ACTIVE' });
    const user = socket.data.userId && await db.findUserById(socket.data.userId).catch(() => null);
    if (!user || user.role !== 'admin' || user.isBanned || g.rated) return reply({ ok: false, reason: 'FORBIDDEN' });
    if (adminBotSearches.has(g.id) || adminBotSearches.size >= 2) return reply({ ok: false, reason: 'BOT_BUSY' });
    const controller = new AbortController(), fen = g.fen;
    adminBotSearches.set(g.id, controller);
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const move = await bestMoveForPractice(fen, { signal: controller.signal });
      const currentUser = await db.findUserById(user.id);
      if (!socket.connected || currentUser?.role !== 'admin' || currentUser.isBanned || controller.signal.aborted || g.status !== 'active' || g.fen !== fen || !g.botControl?.[side]) return reply({ ok: false, reason: 'BOT_POSITION_CHANGED' });
      if (!move) return reply({ ok: false, reason: 'GAME_NOT_ACTIVE' });
      await executeMove({ gameId: g.id, ...move, expectedFen: fen }, ack);
    } catch (err) { reply({ ok: false, reason: 'BOT_ENGINE_UNAVAILABLE' }); }
    finally { clearTimeout(timeout); if (adminBotSearches.get(g.id) === controller) adminBotSearches.delete(g.id); }
  });

  socket.on('game:resign', async ({ gameId } = {}, ack) => {
    const g = liveGames.get(String(gameId || ''));
    const side = g && g.status === 'active' ? resolveAndBindLiveGamePlayerSide(g, socket) : null;
    if (!side) { if (typeof ack === 'function') ack({ ok: false }); return; }
    await finalizeLiveGame(g, side === 'w' ? '0-1' : '1-0', 'resignation');
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('game:draw_offer', async ({ gameId } = {}, ack) => {
    const g = liveGames.get(String(gameId || ''));
    const side = g && g.status === 'active' ? resolveAndBindLiveGamePlayerSide(g, socket) : null;
    if (!side) { if (typeof ack === 'function') ack({ ok: false }); return; }
    g.drawOfferBy = side;
    void mirrorLiveGameToRedis(g);
    broadcastGameState(g);
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('game:draw_respond', async ({ gameId, accept } = {}, ack) => {
    const g = liveGames.get(String(gameId || ''));
    const side = g && g.status === 'active' ? resolveAndBindLiveGamePlayerSide(g, socket) : null;
    if (!side || !g.drawOfferBy || side === g.drawOfferBy) {
      if (typeof ack === 'function') ack({ ok: false });
      return;
    }
    if (accept) {
      await finalizeLiveGame(g, '1/2-1/2', 'agreement');
    } else {
      g.drawOfferBy = null;
      void mirrorLiveGameToRedis(g);
      broadcastGameState(g);
    }
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('game:rematch', async ({ gameId } = {}) => {
    const g = liveGames.get(String(gameId || ''));
    if (!g || g.status === 'active') return;
    const side = resolveAndBindLiveGamePlayerSide(g, socket);
    if (!side) return;
    if (g.rematchOfferBy && g.rematchOfferBy !== side) {
      // Swap colors on rematch
      const nextGame = await createAndStartLiveGame({
        whitePlayer: g.black,
        blackPlayer: g.white,
        mode: g.mode,
        timeControl: g.timeControl,
        rated: g.rated,
        variant: g.variant || 'standard',
        fighters: g.fighters ? { w: g.fighters.b, b: g.fighters.w } : null,
        drafts: g.arena && g.arena.drafts ? { w: g.arena.drafts.b, b: g.arena.drafts.w } : null,
      });
      if (!nextGame) return socket.emit('error:toast', { code: 'PLAYER_UNAVAILABLE' });
      nextGame.whiteSocketId = g.blackSocketId;
      nextGame.blackSocketId = g.whiteSocketId;
      const wSock = io.sockets.sockets.get(nextGame.whiteSocketId);
      const bSock = io.sockets.sockets.get(nextGame.blackSocketId);
      wSock?.join(`game:${nextGame.id}`);
      bSock?.join(`game:${nextGame.id}`);
      wSock?.emit('game:rematch_started', { gameId: nextGame.id, game: serializeLiveGame(nextGame, null, 'w'), playerSide: 'w' });
      bSock?.emit('game:rematch_started', { gameId: nextGame.id, game: serializeLiveGame(nextGame, null, 'b'), playerSide: 'b' });
      const payload = serializeLiveGame(nextGame);
      for (const specId of g.spectators) {
        io.sockets.sockets.get(specId)?.emit('game:rematch_started', {
          gameId: nextGame.id,
          game: payload,
          playerSide: null,
        });
      }
    } else {
      g.rematchOfferBy = side;
      broadcastGameState(g);
    }
  });

  // In-Game Chat (only players & spectators, sanitized, rate-limited)
  socket.on('game:chat', async ({ gameId, text, clientId } = {}, ack) => {
    const rejectChat = (reason) => {
      if (typeof ack === 'function') ack({ ok: false, reason });
      else socket.emit('error:toast', { code: reason });
    };
    if (!(await allowSocketEvent(`chat:${socket.id}`, 8, 10))) return rejectChat('CHAT_RATE_LIMITED');
    const g = liveGames.get(String(gameId || ''));
    if (!g || !socket.rooms.has(`game:${g.id}`)) return rejectChat('GAME_NOT_FOUND');
    const clean = String(text || '').trim().replace(/[<>]/g, '').slice(0, 240);
    if (!clean) return rejectChat('INVALID_MESSAGE');
    const senderSide = resolveAndBindLiveGamePlayerSide(g, socket) || 'spectator';
    const senderName =
      senderSide === 'w'
        ? g.white.displayName
        : senderSide === 'b'
        ? g.black.displayName
        : socket.data.username || socket.data.guestName || 'Spectator';
    const msg = {
      id: crypto.randomUUID(),
      senderSide,
      senderName,
      text: clean,
      ts: Date.now(),
      ...(typeof clientId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(clientId) ? { clientId } : {}),
    };
    g.chat.push(msg);
    if (g.chat.length > 100) g.chat.shift();
    void mirrorLiveGameToRedis(g);
    io.to(`game:${g.id}`).emit('game:chat_message', msg);
    if (typeof ack === 'function') ack({ ok: true });
  });

  // Friend direct messages: persist to the chat store, then push in realtime
  // to both participants (Telegram-style delivery).
  socket.on('chat:send', async ({ toUserId, text, clientId } = {}, ack) => {
    const reject = (reason) => {
      if (typeof ack === 'function') ack({ ok: false, reason });
      else socket.emit('error:toast', { code: reason });
    };
    if (!socket.data.userId) return reject('LOGIN_REQUIRED');
    if (!(await allowSocketEvent(`dm:${socket.id}`, 20, 10))) return reject('CHAT_RATE_LIMITED');
    const clean = String(text || '').trim().replace(/[<>]/g, '').slice(0, 500);
    if (!clean) return reject('INVALID_MESSAGE');
    try {
      const peer = await loadChatPeer(socket.data.userId, toUserId);
      if (!peer) return reject('CONVERSATION_NOT_FOUND');
      const row = await chatStore.saveMessage({
        conversation: conversationIdFor(socket.data.userId, peer.id),
        from: socket.data.userId,
        to: peer.id,
        text: clean,
        ts: Date.now(),
        ...(typeof clientId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(clientId) ? { clientId } : {}),
      });
      const payload = { id: `${row.conversation}:${row.seq}`, from: row.from, to: row.to, text: row.text, ts: row.ts, clientId: row.clientId };
      io.to(`user:${peer.id}`).emit('chat:message', payload);
      io.to(`user:${socket.data.userId}`).emit('chat:message', payload);
      if (typeof ack === 'function') ack({ ok: true, message: payload });
    } catch (err) {
      console.error('[CHAT SEND]', err.message);
      reject('SEND_FAILED');
    }
  });

  socket.on('chat:typing', async ({ toUserId } = {}, ack) => {
    if (!socket.data.userId || !toUserId) {
      if (typeof ack === 'function') ack({ ok: false });
      return;
    }
    if (!(await allowSocketEvent(`dmt:${socket.id}`, 30, 10))) {
      if (typeof ack === 'function') ack({ ok: false, reason: 'RATE_LIMITED' });
      return;
    }
    io.to(`user:${toUserId}`).emit('chat:typing', { from: socket.data.userId });
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('disconnect', async () => {
    for (const scope of ['mm', 'ch', 'mv', 'chat']) {
      memoryRedisFallback.del(`rl:ws:${scope}:${socket.id}`);
    }
    removeSocketFromQueues(socket.id);
    if (socket.data.presenceUserId) {
      releaseUserSocket(socket.data.presenceUserId);
      socket.data.presenceUserId = null;
    }
    Promise.resolve(redisClient.srem('presence:online', getSocketIdentityKey(socket))).catch(() => {});
    for (const [code, room] of challengeRooms) {
      if (room.creatorSocketId === socket.id) {
        challengeRooms.delete(code);
        if (room.targetUserId) io.to(`user:${room.targetUserId}`).emit('challenge:expired', { code });
      } else if (room.targetUserId && room.targetUserId === socket.data.userId && !io.sockets.adapter.rooms.get(`user:${room.targetUserId}`)?.size) {
        challengeRooms.delete(code);
        io.to(room.creatorSocketId).emit('challenge:unavailable');
      }
    }

    const now = Date.now();
    for (const g of liveGames.values()) {
      const spectatorRemoved = g.spectators.delete(socket.id);
      if (g.status !== 'active') continue;

      let disconnectedSide = null;
      if (g.whiteSocketId === socket.id && !g.whiteDisconnectedAt) {
        pauseLiveGameClockForDisconnect(g, 'w', now);
        g.whiteDisconnectedAt = now;
        disconnectedSide = 'w';
      } else if (g.blackSocketId === socket.id && !g.blackDisconnectedAt) {
        pauseLiveGameClockForDisconnect(g, 'b', now);
        g.blackDisconnectedAt = now;
        disconnectedSide = 'b';
      }

      if (disconnectedSide) {
        io.to(`game:${g.id}`).emit('game:opponent_status', {
          side: disconnectedSide,
          connected: false,
          graceSec: Math.ceil(GAME_RECONNECT_GRACE_MS / 1000),
        });
        broadcastGameState(g);
        await mirrorLiveGameToRedis(g);
      } else if (spectatorRemoved) {
        io.to(`game:${g.id}`).emit('game:spectators', { count: g.spectators.size });
      }
    }
  });
});

// Matchmaking Pairing Loop (runs every 800ms)
const matchmakingTimer = setInterval(async () => {
  const now = Date.now();
  for (const [tc, queue] of matchmakingQueues.entries()) {
    if (queue.length < 2) continue;
    const matchedIndices = new Set();
    for (let i = 0; i < queue.length; i++) {
      if (matchedIndices.has(i)) continue;
      const a = queue[i];
      const waitSecA = (now - a.joinedAt) / 1000;
      const maxDiffA = 150 + waitSecA * 20;

      for (let j = i + 1; j < queue.length; j++) {
        if (matchedIndices.has(j)) continue;
        const b = queue[j];
        if (a.identityKey === b.identityKey) continue;
        if (a.rated !== b.rated) continue;

        const waitSecB = (now - b.joinedAt) / 1000;
        const allowedDiff = Math.max(maxDiffA, 150 + waitSecB * 20);
        if (Math.abs(a.player.rating - b.player.rating) <= allowedDiff) {
          matchedIndices.add(i);
          matchedIndices.add(j);

          const sockA = io.sockets.sockets.get(a.socketId);
          const sockB = io.sockets.sockets.get(b.socketId);
          if (!sockA || !sockB) continue;

          const aIsWhite = Math.random() < 0.5;
          const game = await createAndStartLiveGame({
            whitePlayer: aIsWhite ? a.player : b.player,
            blackPlayer: aIsWhite ? b.player : a.player,
            mode: 'online',
            timeControl: tc,
            rated: a.rated && b.rated,
          });
          if (!game) { sockA.emit('error:toast', { code: 'PLAYER_UNAVAILABLE' }); sockB.emit('error:toast', { code: 'PLAYER_UNAVAILABLE' }); continue; }
          game.whiteSocketId = aIsWhite ? sockA.id : sockB.id;
          game.blackSocketId = aIsWhite ? sockB.id : sockA.id;
          sockA.join(`game:${game.id}`);
          sockB.join(`game:${game.id}`);
          const payload = serializeLiveGame(game);
          sockA.emit('match:found', {
            gameId: game.id,
            game: payload,
            playerSide: aIsWhite ? 'w' : 'b',
          });
          sockB.emit('match:found', {
            gameId: game.id,
            game: payload,
            playerSide: aIsWhite ? 'b' : 'w',
          });
          break;
        }
      }
    }
    if (matchedIndices.size > 0) {
      matchmakingQueues.set(
        tc,
        queue.filter((_, idx) => !matchedIndices.has(idx))
      );
    }
  }
}, 800);

// Clock Timeout & Mobile Disconnect Abandonment Sweeper (every 500ms)
const clockSweeperTimer = setInterval(async () => {
  const now = Date.now();
  for (const g of liveGames.values()) {
    if (g.status !== 'active') continue;

    // Only the very first move has a 60 second deadline; an unstarted game is
    // aborted without rating or rewards, even if the white player disconnected.
    if (g.moves.length === 0 && now - new Date(g.createdAt).getTime() >= 60000) {
      await finalizeLiveGame(g, '*', 'no_first_move');
      continue;
    }

    // A generous reconnect grace period prevents brief network/app interruptions from ending a game.
    if (g.whiteDisconnectedAt && now - g.whiteDisconnectedAt > GAME_RECONNECT_GRACE_MS) {
      await finalizeLiveGame(g, '0-1', 'abandoned');
      continue;
    }
    if (g.blackDisconnectedAt && now - g.blackDisconnectedAt > GAME_RECONNECT_GRACE_MS) {
      await finalizeLiveGame(g, '1-0', 'abandoned');
      continue;
    }

    // The active player's clock is paused while that player is disconnected.
    const activeTurnDisconnected = g.turn === 'w' ? g.whiteDisconnectedAt : g.blackDisconnectedAt;
    if (g.moves.length >= 1 && !activeTurnDisconnected) {
      const elapsed = now - g.lastMoveAt;
      if (g.turn === 'w' && g.whiteMs - elapsed <= 0) {
        g.whiteMs = 0;
        await finalizeLiveGame(g, '0-1', 'timeout');
      } else if (g.turn === 'b' && g.blackMs - elapsed <= 0) {
        g.blackMs = 0;
        await finalizeLiveGame(g, '1-0', 'timeout');
      }
    }
  }
}, 500);

// ============================================================================
// SECTION 9: BOOTSTRAP & GRACEFUL SHUTDOWN
// ============================================================================

async function start() {
  await initDatabase();
  await seedFarzinBots();
  if (process.env.MONGODB_URI) {
    try {
      mongoAnalysis = await connectMongoAnalysis(process.env.MONGODB_URI, process.env.MONGODB_DB);
      console.log('[MONGO] Analysis store connected');
    } catch (err) {
      console.warn('[MONGO] Analysis store unavailable:', err.message);
    }
    try {
      chatStore = await connectMongoChat(process.env.MONGODB_URI, process.env.MONGODB_DB);
      chatStoreMode = 'mongodb';
      console.log('[MONGO] Chat store connected');
    } catch (err) {
      chatStore = new MemoryChatStore();
      chatStoreMode = 'memory';
      console.warn('[MONGO] Chat store unavailable, using memory:', err.message);
    }
  } else {
    await chatStore.init();
  }
  await initRedis();
  const host = process.env.HOST || '0.0.0.0';
  server.listen(PORT, host, () => {
    console.log(`[FARZIN SERVER] Listening on http://${host}:${PORT} (db=${dbMode}, redis=${redisMode})`);
  });
}

function shutdown(sig) {
  checkersService.close();
  clearInterval(managedBotTimer);
  for (const controller of adminBotSearches.values()) controller.abort();
  console.log(`[FARZIN SERVER] Received ${sig}, shutting down cleanly...`);
  clearInterval(matchmakingTimer);
  clearInterval(clockSweeperTimer);
  analysisStopping = true;
  if (analysisTimer) clearTimeout(analysisTimer);
  if (analysisJob) { analysisJob.paused = true; analysisJob.controller.abort(); }
  io.close();
  server.close(async () => {
    await mongoAnalysis?.close().catch((err) => console.warn('[MONGO CLOSE]', err.message));
    await chatStore?.close().catch((err) => console.warn('[CHAT CLOSE]', err.message));
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch((err) => {
  console.error('[FATAL STARTUP]', err);
  process.exit(1);
});
