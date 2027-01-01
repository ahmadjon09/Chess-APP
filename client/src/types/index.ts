export interface MonthlyRank { tier: 'bronze' | 'silver' | 'gold' | 'ruby' | 'diamond'; points: number; season: string; endsAt: string }
export type Language = 'uz' | 'ru' | 'en';
export type PieceThemeId = 'neo' | 'samarkand' | 'staunton' | 'bauhaus' | 'cyber' | 'wood' | 'chessnut' | 'fantasy' | 'spatial' | 'celtic' | 'rhosgfx';
export type BoardThemeId = 'walnut' | 'emerald' | 'obsidian' | 'registan' | 'oak' | 'rosewood' | 'maple' | 'ocean' | 'sand' | 'artisan';
export type TimeControlKey = '1+0' | '3+2' | '5+0' | '10+0' | '15+10';

export interface ShopItem {
  id: string;
  slug: string;
  type: 'frame' | 'effect' | 'avatar' | 'background';
  nameUz: string;
  nameRu: string;
  nameEn: string;
  descriptionUz: string;
  descriptionRu: string;
  descriptionEn: string;
  priceCoins: number;
  imageUrl: string | null;
  frameShape: 'rectangular' | 'chamfered' | 'ornate' | 'pixel' | null;
  cssClass: string | null;
  cssConfig: {
    gradient?: string;
    glow?: string;
    animation?: 'shimmer' | 'pulse' | 'rainbow' | 'none';
    borderColor?: string;
    accentColor?: string;
  };
  isActive: boolean;
  sortOrder: number;
}

export interface UserProfile {
  bot?: boolean;
  monthlyRank?: MonthlyRank;
  country?: string | null;
  id: string;
  username: string;
  email: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  coins: number;
  rating: number;
  ratingDeviation: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesDrawn: number;
  gamesLost: number;
  offlineGamesPlayed: number;
  offlineWins: number;
  offlineDraws: number;
  offlineLosses: number;
  preferredLang: Language;
  equippedFrameId: string | null;
  equippedEffectId: string | null;
  equippedAvatarId: string | null;
  equippedBackgroundId: string | null;
  equippedFrame: ShopItem | null;
  equippedEffect: ShopItem | null;
  equippedAvatar: ShopItem | null;
  equippedBackground: ShopItem | null;
  ownedItemIds: string[];
  ownedItems: ShopItem[];
  canClaimDailyBonus?: boolean;
  createdAt: string;
}

export interface PlayerSearchResult {
  bot?: boolean;
  monthlyRank?: MonthlyRank;
  country?: string | null;
  id: string;
  isBanned?: boolean;
  rank: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  rating: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesDrawn: number;
  gamesLost: number;
  offlineGamesPlayed: number;
  offlineWins: number;
  lastSeenAt?: string;
  equippedFrame: ShopItem | null;
  equippedEffect: ShopItem | null;
  equippedAvatar?: ShopItem | null;
}

export interface RatingHistoryPoint {
  gameId: string;
  date: string;
  rating: number;
  delta: number;
  result: string;
  opponent: string;
  opponentRating?: number | null;
  myRatingBefore?: number;
  timeControl: string;
}

export interface ModeBucketStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface ModeBreakdown {
  bullet: ModeBucketStats;
  blitz: ModeBucketStats;
  rapid: ModeBucketStats;
  asWhite: ModeBucketStats;
  asBlack: ModeBucketStats;
  offlineBot: { games: number; wins: number };
  offlineLocal: { games: number; wins: number };
}


export interface PlayerPortfolioResponse {
  player: {
    online?: boolean;
    botEnabled?: boolean;
    bot?: boolean;
    monthlyRank?: MonthlyRank;
    country?: string | null;
    id: string;
    isBanned?: boolean;
    rank: number | null;
    username: string;
    displayName: string;
    bio: string;
    avatarUrl: string | null;
    rating: number;
    ratingDeviation: number;
    gamesPlayed: number;
    gamesWon: number;
    gamesDrawn: number;
    gamesLost: number;
    offlineGamesPlayed: number;
    offlineWins: number;
    offlineDraws: number;
    offlineLosses: number;
    equippedFrame: ShopItem | null;
    equippedEffect: ShopItem | null;
    equippedAvatar?: ShopItem | null;
    equippedBackground?: ShopItem | null;
    lastSeenAt?: string;
    createdAt: string;
  };
  friends?: Array<{ id: string; username: string; displayName: string; avatarUrl: string | null; rating: number; equippedFrame: ShopItem | null; equippedEffect: ShopItem | null; equippedAvatar?: ShopItem | null }>;
  friendCount?: number;
  games: any[];
  ratingHistory: RatingHistoryPoint[];
  modeBreakdown: ModeBreakdown;
}

export interface GamePlayerMeta {
  bot?: boolean;
  botLevel?: number;
  botElo?: number | null;
  userId: string | null;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  rating: number;
  equippedFrame: ShopItem | null;
  equippedEffect: ShopItem | null;
  equippedAvatar?: ShopItem | null;
  isGuest?: boolean;
}

export interface MoveRecord {
  san: string;
  from: string;
  to: string;
  promotion?: string | null;
  captured?: string | null;
  color: 'w' | 'b';
  thinkMs?: number;
  fenAfter?: string;
}

export interface ChatMessage {
  id: string;
  clientId?: string;
  senderSide: 'w' | 'b' | 'spectator';
  senderName: string;
  text: string;
  ts: number;
}

export type GameRatingChanges = { white: { before: number; after: number }; black: { before: number; after: number } };

export interface ArenaShield { sq: string; color: 'w' | 'b' }
export interface ArenaState {
  pockets?: { w: string[]; b: string[] };
  checks?: { w: number; b: number };
  energy?: { w: number; b: number };
  shields?: ArenaShield[];
  frozen?: Record<string, number>;
  portals?: string[];
  meteor?: string | null;
  lava?: string[];
  duck?: string | null;
  phase?: string;
  pendingBy?: 'w' | 'b' | null;
  bossHp?: number;
  bossMaxHp?: number;
  hands?: { w: string[]; b: string[] };
  rewound?: { w: boolean; b: boolean };
  drafts?: { w: string; b: string };
  castle?: Record<string, boolean>;
  deadKings?: Record<string, boolean>;
  [key: string]: unknown;
}

export interface LiveGameState {
  botControl?: { w: boolean; b: boolean };
  botOfferBy?: 'w' | 'b' | null;
  botPractice?: boolean;
  ratingChanges?: GameRatingChanges | null;
  firstMoveRemainingMs?: number | null;
  id: string;
  mode: 'online' | 'challenge' | 'bot';
  variant?: string;
  arena?: ArenaState;
  fighters?: { w: string; b: string };
  initialFen?: string;
  timeControl: string;
  rated: boolean;
  status: 'active' | 'completed' | 'aborted';
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  termination: string;
  fen: string;
  pgn: string;
  turn: 'w' | 'b';
  moves: MoveRecord[];
  white: GamePlayerMeta;
  black: GamePlayerMeta;
  whiteMs: number;
  blackMs: number;
  drawOfferBy: 'w' | 'b' | null;
  rematchOfferBy: 'w' | 'b' | null;
  spectatorCount: number;
  whiteDisconnected?: boolean;
  blackDisconnected?: boolean;
  chat: ChatMessage[];
  archived?: boolean;
}

export interface LiveGameSummary {
  id: string;
  timeControl: string;
  rated: boolean;
  moveCount: number;
  spectatorCount: number;
  fen: string;
  white: Omit<GamePlayerMeta, 'userId'>;
  black: Omit<GamePlayerMeta, 'userId'>;
}

export interface LeaderboardEntry {
  monthlyRank?: MonthlyRank;
  rank: number;
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  rating: number;
  ratingDeviation: number;
  gamesPlayed: number;
  gamesWon: number;
  periodWins: number;
  periodGames: number;
  periodDelta: number;
  lastRatingDelta?: number | null;
  score: number;
  equippedFrame: ShopItem | null;
  equippedEffect: ShopItem | null;
  equippedAvatar?: ShopItem | null;
}

export interface AdminReport {
  id: string;
  reporterId: string | null;
  reportedUserId: string;
  reportedUsername: string;
  reporterUsername: string;
  gameId: string | null;
  category: 'cheating' | 'harassment' | 'stalling' | 'other';
  details: string;
  status: 'pending' | 'reviewed' | 'dismissed' | 'actioned';
  adminNotes: string;
  createdAt: string;
  resolvedAt: string | null;
}
