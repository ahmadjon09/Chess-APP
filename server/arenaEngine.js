'use strict';
// Fun Arena qoidalari dvigateli — har rejim bitta plugin.
// Plugin: { id, nameUz, descUz, rulesUz, setup(rng,opts), onMoveValidate(ctx),
//           onAfterMove(ctx), onTurnStart(ctx,side), checkWin(ctx), onAbility(ctx,input) }
// ctx.move — amalga oshirilgan yurish, ctx.state — rejim holati (serverda saqlanadi).
const { Chess } = require('chess.js');

const FILES = 'abcdefgh';
const opp = (c) => (c === 'w' ? 'b' : 'w');
const sqToXY = (sq) => ({ x: FILES.indexOf(sq[0]), y: Number(sq[1]) - 1 });
const xyToSq = (x, y) => `${FILES[x]}${y + 1}`;
const inB = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8;
const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Deterministik RNG: har chaqiruv state._rngCall orqali, reloadlardan mustaqil.
function makeRng(state) {
  const base = state._seed >>> 0;
  return () => {
    state._rngCalls = (state._rngCalls || 0) + 1;
    return mulberry32((base + state._rngCalls * 2654435761) >>> 0)();
  };
}
function parseFenBoard(fen) {
  const parts = String(fen || STANDARD_FEN).split(' ');
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const rows = (parts[0] || '').split('/');
  for (let r = 0; r < 8; r++) {
    const y = 7 - r;
    let x = 0;
    for (const ch of rows[r] || '') {
      if (/\d/.test(ch)) x += Number(ch);
      else if (x < 8) { board[y][x] = { t: ch.toLowerCase(), c: ch === ch.toUpperCase() ? 'w' : 'b' }; x++; }
    }
  }
  const meta = { turn: parts[1] === 'b' ? 'b' : 'w', castling: parts[2] && parts[2] !== '-' ? parts[2] : '-', ep: parts[3] && parts[3] !== '-' ? parts[3] : '-', half: Number(parts[4] || 0) || 0, full: Number(parts[5] || 1) || 1 };
  return { board, meta };
}
function buildFen(board, meta) {
  const rows = [];
  for (let y = 7; y >= 0; y--) {
    let row = ''; let empty = 0;
    for (let x = 0; x < 8; x++) {
      const p = board[y][x];
      if (!p) empty++;
      else { if (empty) { row += empty; empty = 0; } row += p.c === 'w' ? p.t.toUpperCase() : p.t; }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return `${rows.join('/')} ${meta.turn} ${meta.castling || '-'} ${meta.ep || '-'} ${meta.half || 0} ${meta.full || 1}`;
}
function fenFromPlacements(map, turn = 'w', castling = '-') {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (const [sq, ch] of Object.entries(map)) {
    const { x, y } = sqToXY(sq);
    board[y][x] = { t: ch.toLowerCase(), c: ch === ch.toUpperCase() ? 'w' : 'b' };
  }
  return buildFen(board, { turn, castling, ep: '-', half: 0, full: 1 });
}
// Kvadratga pseudo-hujumlar (pin hisobga olinmaydi — himoya tekshiruvlari uchun xavfsizroq: qat'iyroq).
function attacksFrom(board, x, y) {
  const p = board[y][x]; if (!p) return [];
  const out = [];
  const dirs = [];
  if (p.t === 'p') {
    const dy = p.c === 'w' ? 1 : -1;
    for (const dx of [-1, 1]) if (inB(x + dx, y + dy)) out.push([x + dx, y + dy]);
    return out;
  }
  if (p.t === 'n') { for (const [dx, dy] of [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]]) if (inB(x+dx,y+dy)) out.push([x+dx,y+dy]); return out; }
  if (p.t === 'k') { for (let dx=-1;dx<=1;dx++) for (let dy=-1;dy<=1;dy++) { if (!dx&&!dy) continue; if (inB(x+dx,y+dy)) out.push([x+dx,y+dy]); } return out; }
  if (p.t === 'b' || p.t === 'q') dirs.push([1,1],[1,-1],[-1,1],[-1,-1]);
  if (p.t === 'r' || p.t === 'q') dirs.push([1,0],[-1,0],[0,1],[0,-1]);
  for (const [dx, dy] of dirs) {
    let nx = x + dx, ny = y + dy;
    while (inB(nx, ny)) { out.push([nx, ny]); if (board[ny][nx]) break; nx += dx; ny += dy; }
  }
  return out;
}
function boardAttackedBy(board, sq, byColor) {
  const { x, y } = sqToXY(sq);
  for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) {
    const p = board[yy][xx];
    if (!p || p.c !== byColor) continue;
    if (attacksFrom(board, xx, yy).some(([ax, ay]) => ax === x && ay === y)) return true;
  }
  return false;
}
function findKing(board, color) {
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const p = board[y][x];
    if (p && p.t === 'k' && p.c === color) return xyToSq(x, y);
  }
  return null;
}
function positionKey(fen) {
  const p = String(fen).split(' ');
  return `${p[0]} ${p[1]} ${p[3] || '-'}`;
}
function buildPgn(moves, result = '*') {
  let out = '';
  moves.forEach((m, i) => { out += `${i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}${m.san} `; });
  return `${out.trim()} ${result}`.trim();
}
// Laurent holatni klientga yuborish uchun tozalash (_ bilan boshlanganlar ichki).
function publicState(state) {
  if (!state) return {};
  const clean = (v) => {
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === 'object') {
      const o = {};
      for (const [k, val] of Object.entries(v)) if (!k.startsWith('_')) o[k] = clean(val);
      return o;
    }
    return v;
  };
  return clean(state);
}
// Fog: tomoshabin rangining ko'rinadigan kvadratlaridan tashqaridagi dushman donalari yashiriladi.
function fogifyFen(fen, viewerColor) {
  const { board, meta } = parseFenBoard(fen);
  const visible = new Set();
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const p = board[y][x];
    if (!p || p.c !== viewerColor) continue;
    visible.add(xyToSq(x, y));
    for (const [ax, ay] of attacksFrom(board, x, y)) visible.add(xyToSq(ax, ay));
  }
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const p = board[y][x];
    if (p && p.c !== viewerColor && !visible.has(xyToSq(x, y))) board[y][x] = null;
  }
  return buildFen(board, meta);
}

function makeCtx(g, input, side) {
  const { board, meta } = parseFenBoard(g.fen);
  const state = g.arena;
  const ctx = {
    game: g, state, side, input: input || {}, move: null,
    board, meta, chess: null, ply: (g.moves ? g.moves.length : 0) + 1,
    rng: makeRng(state),
    get(sq) { if (!sq) return null; const { x, y } = sqToXY(sq); return (ctx.board[y] && ctx.board[y][x]) || null; },
    set(sq, piece) { const { x, y } = sqToXY(sq); ctx.board[y][x] = piece; },
    remove(sq) { ctx.set(sq, null); },
    fen() { return buildFen(ctx.board, ctx.meta); },
    cloneBoard() { return ctx.board.map((row) => row.map((p) => (p ? { ...p } : null))); },
    kingSquare(color) { return findKing(ctx.board, color); },
    attacked(sq, byColor) { return boardAttackedBy(ctx.board, sq, byColor); },
    attackedOn(bd, sq, byColor) { return boardAttackedBy(bd, sq, byColor); },
    syncChess() {
      try { ctx.chess = new Chess(ctx.fen()); } catch { ctx.chess = null; }
      return ctx.chess;
    },
    inCheck() { const ch = ctx.syncChess(); return ch ? ch.isCheck() : false; },
    randomSquare(pred) {
      const caps = [];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (pred(ctx.board[y][x], xyToSq(x, y), x, y)) caps.push(xyToSq(x, y));
      if (!caps.length) return null;
      return caps[Math.floor(ctx.rng() * caps.length) % caps.length];
    },
  };
  return ctx;
}

function coreTermination(g, ctx, chess2, plugin) {
  // chess2 — yurishdan keyingi holat (navbat raqibda). checkWin pluginlari oldin tekshiriladi.
  if (!chess2) return null;
  try {
    if (chess2.isCheckmate()) {
      const loser = chess2.turn();
      return { result: loser === 'w' ? '0-1' : '1-0', termination: 'checkmate' };
    }
    if (chess2.isStalemate()) return { result: '1/2-1/2', termination: 'stalemate' };
  } catch { return null; }
  if (!plugin.skipInsufficientMaterial) {
    try { if (chess2.isInsufficientMaterial()) return { result: '1/2-1/2', termination: 'insufficient' }; } catch {}
  }
  const half = Number(ctx.meta.half || 0);
  if (half >= 100) return { result: '1/2-1/2', termination: 'fifty_moves' };
  const counts = g._posCounts || {};
  if ((counts[positionKey(ctx.fen())] || 0) >= 3) return { result: '1/2-1/2', termination: 'repetition' };
  return null;
}
function reloadChess(fen) { try { return new Chess(fen); } catch { return null; } }
function sanSuffix(chess2) {
  if (!chess2) return '';
  try { if (chess2.isCheckmate()) return '#'; if (chess2.isCheck()) return '+'; } catch {}
  return '';
}

// ---------- Pluginlar ----------

const standardPlugin = {
  id: 'standard', nameUz: 'Klassik shaxmat', descUz: 'Oddiy shaxmat qoidalari.', rulesUz: 'Oddiy shaxmat: mat, stalemate, uch karra takror va 50 yurish qoidalari amal qiladi.',
  setup: () => ({ fen: STANDARD_FEN, state: {} }),
};

function chess960Setup(rng) {
  const pool = [0, 1, 2, 3, 4, 5, 6, 7];
  const takeFrom = (candidates) => {
    const picked = candidates[Math.floor(rng() * candidates.length) % candidates.length];
    pool.splice(pool.indexOf(picked), 1);
    return picked;
  };
  const bishopDark = takeFrom(pool.filter((f) => f % 2 === 1));
  const bishopLight = takeFrom(pool.filter((f) => f % 2 === 0));
  const queen = takeFrom([...pool]);
  const combos = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]]; // qolgan 5 fayldan 2 ot
  const combo = combos[Math.floor(rng() * combos.length) % combos.length];
  const knight1 = pool[combo[1]];
  const knightSrc = pool[combo[0]];
  const knights = [knightSrc, knight1];
  for (const k of knights) pool.splice(pool.indexOf(k), 1);
  const [r1, king, r2] = [...pool].sort((a, b) => a - b);
  const back = Array(8).fill('p');
  back[bishopDark] = 'b'; back[bishopLight] = 'b'; back[queen] = 'q';
  back[knights[0]] = 'n'; back[knights[1]] = 'n';
  back[r1] = 'r'; back[king] = 'k'; back[r2] = 'r';
  const map = {};
  back.forEach((t, x) => { map[`${FILES[x]}1`] = t.toUpperCase(); map[`${FILES[x]}8`] = t; map[`${FILES[x]}2`] = 'P'; map[`${FILES[x]}7`] = 'p'; });
  const rookSq = { wQ: `${FILES[r1]}1`, wK: `${FILES[r2]}1`, bQ: `${FILES[r1]}8`, bK: `${FILES[r2]}8` };
  return {
    fen: fenFromPlacements(map, 'w', '-'),
    state: { castle: { wK: true, wQ: true, bK: true, bQ: true }, rookSq, backRank: back.join('') },
  };
}
const chess960Plugin = {
  id: 'chess960', nameUz: 'Chess960', descUz: 'Tasodifiy boshlang‘ich joylashuv, klassik qoidalar.', rulesUz: 'Start pozitsiyasi tasodifiy (960 variantdan biri): fillerlar hamma qatorga joylashadi, qirol ikki ro‘k orasida. Kastling standart usulda — qirolni g/c ga olib boring.',
  setup(rng) { return chess960Setup(rng); },
  onMoveValidate(ctx) {
    const { from, to } = ctx.input; const piece = ctx.get(from);
    if (!piece || piece.t !== 'k') return true;
    const isCastleDest = (to[0] === 'g' || to[0] === 'c') && to[1] === from[1];
    if (!isCastleDest) return true;
    const sideKey = to[0] === 'g' ? `${ctx.side}K` : `${ctx.side}Q`;
    if (!ctx.state.castle || !ctx.state.castle[sideKey]) return 'CASTLE_NOT_ALLOWED';
    const rookSq = ctx.state.rookSq[sideKey];
    const rook = ctx.get(rookSq);
    if (!rook || rook.t !== 'r' || rook.c !== ctx.side) return 'CASTLE_NOT_ALLOWED';
    const kingX = sqToXY(from).x, rookX = sqToXY(rookSq).x;
    const destKingX = sqToXY(to).x, destRookX = to[0] === 'g' ? 5 : 3;
    const rankY = sqToXY(from).y;
    const between = (a, b) => { const s = []; const step = a < b ? 1 : -1; for (let x = a; x !== b + step; x += step) s.push(x); return s; };
    for (const x of new Set([...between(kingX, destKingX), ...between(rookX, destRookX)])) {
      const sq = xyToSq(x, rankY);
      if (sq === from || sq === rookSq) continue;
      if (ctx.get(sq)) return 'CASTLE_PATH_BLOCKED';
    }
    if (ctx.attacked(from, opp(ctx.side))) return 'CASTLE_THROUGH_CHECK';
    for (const x of between(kingX, destKingX)) if (ctx.attacked(xyToSq(x, rankY), opp(ctx.side))) return 'CASTLE_THROUGH_CHECK';
    ctx.custom = { kind: 'castle960', sideKey, rookSq, destRookX, kingSide: to[0] === 'g' };
    return ctx.custom;
  },
  onAfterMove(ctx) {
    const st = ctx.state; if (!st.castle) return;
    const m = ctx.move; if (!m) return;
    if (m.piece === 'k') { st.castle[`${ctx.side}K`] = false; st.castle[`${ctx.side}Q`] = false; }
    if (m.piece === 'r') {
      for (const key of [`${ctx.side}K`, `${ctx.side}Q`]) if (st.rookSq[key] === m.from) st.castle[key] = false;
    }
    if (m.captured) {
      for (const key of ['wK', 'wQ', 'bK', 'bQ']) if (st.rookSq[key] === m.to) st.castle[key] = false;
    }
  },
};

const kingHillPlugin = {
  id: 'kingOfTheHill', nameUz: 'Tepalik qiroli', descUz: 'Qirolingizni markazga olib boring.', rulesUz: 'Qirolingizni d4, e4, d5 yoki e5 kvadratlaridan biriga olib boring — o‘sha zahoti yutasiz. Mat ham yutadi.',
  setup: () => ({ fen: STANDARD_FEN, state: {} }),
  checkWin(ctx) {
    const ksq = ctx.kingSquare(ctx.side);
    if (ksq && ['d4', 'e4', 'd5', 'e5'].includes(ksq)) return { result: ctx.side === 'w' ? '1-0' : '0-1', termination: 'king_of_the_hill' };
    return null;
  },
};

const threeCheckPlugin = {
  id: 'threeCheck', nameUz: 'Uch shax', descUz: 'Raqib qiroliga uch marta shax bering.', rulesUz: 'Qirolga uch marta shax bersangiz yutasiz. Mat ham yutadi.',
  setup: () => ({ fen: STANDARD_FEN, state: { checks: { w: 0, b: 0 } } }),
  onAfterMove(ctx) {
    if (ctx.inCheck()) ctx.state.checks[ctx.side] = (ctx.state.checks[ctx.side] || 0) + 1;
  },
  checkWin(ctx) {
    if ((ctx.state.checks[ctx.side] || 0) >= 3) return { result: ctx.side === 'w' ? '1-0' : '0-1', termination: 'three_check' };
    return null;
  },
};

const atomicPlugin = {
  id: 'atomic', nameUz: 'Atomic', descUz: 'Yurishlar portlaydi — qirolni portlatib yutib oling.', rulesUz: 'Olish portlashga sabab bo‘ladi: oluvchi va olinuvchi dona hamda atrofdagi (piyodalardan boshqasi) donalar yo‘q bo‘ladi. Dushman qirolini portlatish — g‘alaba. Qirol oldin olishi mumkin emas.',
  setup: () => ({ fen: STANDARD_FEN, state: { deadKings: {} } }),
  onMoveValidate(ctx) {
    const piece = ctx.get(ctx.input.from);
    const target = ctx.get(ctx.input.to);
    if (piece && piece.t === 'k' && target && target.c !== ctx.side) return 'KING_CANNOT_CAPTURE';
    return true;
  },
  onAfterMove(ctx) {
    const m = ctx.move; if (!m || !m.captured) return;
    const center = (m.flags || '').includes('e') ? `${m.to[0]}${m.from[1]}` : m.to;
    const { x, y } = sqToXY(center);
    ctx.remove(center);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      if (!inB(x + dx, y + dy)) continue;
      const sq = xyToSq(x + dx, y + dy);
      const p = ctx.get(sq);
      if (!p || p.t === 'p') continue;
      if (p.t === 'k') ctx.state.deadKings[p.c] = true;
      ctx.remove(sq);
    }
  },
  checkWin(ctx) {
    const d = ctx.state.deadKings || {};
    if (d.b && d.w) return { result: '1/2-1/2', termination: 'atomic_draw' };
    if (d.b) return { result: '1-0', termination: 'atomic' };
    if (d.w) return { result: '0-1', termination: 'atomic' };
    return null;
  },
};

const crazyhousePlugin = {
  id: 'crazyhouse', nameUz: 'Crazyhouse', descUz: 'Olingan donalar sizning qo‘lingizga o‘tadi — tashlab yuring.', rulesUz: 'Olish donani qo‘lingizga beradi (dushman rangi siznikiga aylanadi). O‘z navbatingizda dona tashlashingiz (drop) mumkin — piyoda 1/8-qatorga qo‘yilmaydi. Ko‘tarilgan dona olinsa piyoda bo‘lib qaytadi.',
  skipInsufficientMaterial: true,
  setup: () => ({ fen: STANDARD_FEN, state: { pockets: { w: [], b: [] }, promoted: {} } }),
  onMoveValidate(ctx) {
    const inp = ctx.input;
    if (inp.drop) {
      const t = String(inp.drop).toLowerCase();
      const pocket = ctx.state.pockets[ctx.side] || [];
      if (!pocket.includes(t)) return 'NOT_IN_POCKET';
      const target = ctx.get(inp.to);
      if (target) return 'TARGET_OCCUPIED';
      if (t === 'p' && (inp.to[1] === '1' || inp.to[1] === '8')) return 'PAWN_DROP_RANK';
      const bd = ctx.cloneBoard();
      const { x, y } = sqToXY(inp.to);
      bd[y][x] = { t, c: ctx.side };
      const ksq = findKing(bd, ctx.side);
      if (ksq && boardAttackedBy(bd, ksq, opp(ctx.side))) return 'LEAVES_KING_IN_CHECK';
      ctx.custom = { kind: 'drop', pieceType: t };
      return ctx.custom;
    }
    return true;
  },
  onAfterMove(ctx) {
    const st = ctx.state; const m = ctx.move; if (!m) return;
    if (m.promotion) st.promoted[m.to] = true;
    if (m.from && st.promoted[m.from] && !m.captured) { delete st.promoted[m.from]; st.promoted[m.to] = true; }
    if (m.captured) {
      const capturedSq = (m.flags || '').includes('e') ? `${m.to[0]}${m.from[1]}` : m.to;
      const wasPromoted = !!st.promoted[capturedSq];
      if (wasPromoted) delete st.promoted[capturedSq];
      const type = wasPromoted ? 'p' : m.captured;
      if (type !== 'k') { st.pockets[ctx.side].push(type); st.pockets[ctx.side].sort(); }
    }
  },
};

const fogPlugin = {
  id: 'fogOfWar', nameUz: 'Urush tumani', descUz: 'Faqat o‘z donalaringiz va ularning hujum kvadratlari ko‘rinadi.', rulesUz: 'Siz faqat o‘z donalaringizni va ular hujum qilayotgan kvadratlardagi dushman donalarini ko‘rasiz. Qolgan doska tumanda yashiringan. Qoidalar oddiy shaxmat.',
  setup: () => ({ fen: STANDARD_FEN, state: {} }),
  fog: true,
};

const duckPlugin = {
  id: 'duckChess', nameUz: 'O‘rdak shaxmati', descUz: 'Har yurishdan keyin bo‘sh kvadratga o‘rdak qo‘ying.', rulesUz: 'Har yurishdan keyin siz bo‘sh kvadratga o‘rdak qo‘yasiz. O‘rdak bloklaydi — uni olish yoki ustiga borish mumkin emas. Mat yoki qirol markazga... oddiy mat yutadi.',
  setup: () => ({ fen: STANDARD_FEN, state: { duck: null, phase: 'play', pendingBy: null } }),
  onMoveValidate(ctx) {
    const duck = ctx.state.duck;
    if (!duck) return true;
    const { from, to } = ctx.input;
    if (to === duck) return 'DUCK_BLOCKS';
    const piece = ctx.get(from);
    if (piece && ['b', 'r', 'q'].includes(piece.t)) {
      const a = sqToXY(from), b = sqToXY(to), d = sqToXY(duck);
      const stepX = Math.sign(b.x - a.x), stepY = Math.sign(b.y - a.y);
      let x = a.x + stepX, y = a.y + stepY;
      while (x !== b.x || y !== b.y) { if (x === d.x && y === d.y) return 'DUCK_BLOCKS'; x += stepX; y += stepY; }
    }
    return true;
  },
  onAfterMove(ctx) {
    ctx.state.phase = 'placeDuck';
    ctx.state.pendingBy = ctx.side;
  },
};

const hordePlugin = {
  id: 'horde', nameUz: 'Horde', descUz: 'Piyodalar to‘dasi (oq) to‘liq armiyaga (qora) qarshi.', rulesUz: 'Oq: 15 piyoda (2–3-qatorlar), 2 farzin (a1,h1) va qirol (e2). Qora: to‘liq klassik armiya va birinchi yuradi. Kim raqib qirolini mat qilsa — yutadi. Oqning kuchli piyodalari to‘dasi bor, qoraning donalari kuchliroq.',
  setup: () => {
    const map = {};
    'rnbqkbnr'.split('').forEach((t, x) => { map[`${FILES[x]}8`] = t; map[`${FILES[x]}7`] = 'p'; });
    for (let x = 0; x < 8; x++) map[`${FILES[x]}3`] = 'P';
    for (let x = 0; x < 8; x++) if (FILES[x] !== 'e') map[`${FILES[x]}2`] = 'P';
    map.e2 = 'K'; map.a1 = 'Q'; map.h1 = 'Q';
    return { fen: fenFromPlacements(map, 'b', '-'), state: {} };
  },
};

// ---------- Original rejimlar ----------

function makeShieldFrozenState(extra = {}) { return { shields: [], frozen: {}, ...extra }; }
function shieldAt(state, sq, color) { return (state.shields || []).some((s) => s.sq === sq && s.color === color); }
function consumeShield(state, sq, color) { state.shields = (state.shields || []).filter((s) => !(s.sq === sq && s.color === color)); }

const manaPlugin = {
  id: 'manaChess', nameUz: 'Mana shaxmati', descUz: 'Yurishlar energiya beradi — teleport, muzlatish va qalqon ishlating.', rulesUz: 'Har yurish +1 mana, olish +1, shax +1 beradi (start: 2). Qobiliyatlar: Teleport (3) — donangizni bo‘sh kvadratga ko‘chiring; Muzlatish (2) — dushman donasi 1 yurishga qotib qoladi; Qalqon (2) — donangiz keyingi olinishdan himoyalanadi. Qobiliyat navbatni oladi (qalqondan tashqari).',
  setup: () => ({ fen: STANDARD_FEN, state: makeShieldFrozenState({ energy: { w: 2, b: 2 } }) }),
  onAfterMove(ctx) {
    const e = ctx.state.energy;
    e[ctx.side] = Math.min(9, (e[ctx.side] || 0) + 1 + (ctx.move && ctx.move.captured ? 1 : 0) + (ctx.inCheck() ? 1 : 0));
  },
  onAbility(ctx, input) {
    const st = ctx.state; const side = ctx.side;
    const spend = (n) => { if ((st.energy[side] || 0) < n) return false; st.energy[side] -= n; return true; };
    if (input.ability === 'teleport') {
      const piece = ctx.get(input.from);
      if (!piece || piece.c !== side || piece.t === 'k') return { ok: false, reason: 'BAD_TELEPORT_FROM' };
      if (ctx.get(input.to)) return { ok: false, reason: 'TELEPORT_NOT_EMPTY' };
      const bd = ctx.cloneBoard();
      const a = sqToXY(input.from), b = sqToXY(input.to);
      bd[b.y][b.x] = bd[a.y][a.x]; bd[a.y][a.x] = null;
      const ksq = findKing(bd, side);
      if (ksq && boardAttackedBy(bd, ksq, opp(side))) return { ok: false, reason: 'LEAVES_KING_IN_CHECK' };
      if (!spend(3)) return { ok: false, reason: 'NOT_ENOUGH_MANA' };
      ctx.set(input.from, null); ctx.set(input.to, piece);
      return { ok: true, consumeTurn: true, san: `⌁${piece.t}${input.to}` };
    }
    if (input.ability === 'freeze') {
      const target = ctx.get(input.square);
      if (!target || target.c === side || target.t === 'k') return { ok: false, reason: 'BAD_FREEZE_TARGET' };
      if (!spend(2)) return { ok: false, reason: 'NOT_ENOUGH_MANA' };
      st.frozen[input.square] = ctx.game.moves.length + 2;
      return { ok: true, consumeTurn: true, san: `❄${input.square}` };
    }
    if (input.ability === 'shield') {
      const target = ctx.get(input.square);
      if (!target || target.c !== side || target.t === 'k') return { ok: false, reason: 'BAD_SHIELD_TARGET' };
      if (!spend(2)) return { ok: false, reason: 'NOT_ENOUGH_MANA' };
      if (!shieldAt(st, input.square, side)) st.shields.push({ sq: input.square, color: side });
      return { ok: true, consumeTurn: false, san: null };
    }
    return { ok: false, reason: 'UNKNOWN_ABILITY' };
  },
};

const meteorPlugin = {
  id: 'meteorStorm', nameUz: 'Meteor bo‘roni', descUz: 'Har 4 yurishda belgilangan kvadratga meteor tushadi.', rulesUz: '2-yurishdan keyin kvadrat belgilanadi; har 4-yurishda o‘sha kvadratga meteor tushib donani yo‘q qiladi (qirolga tegmaydi). Yangi nishon har safardan keyin tanlanadi.',
  setup: () => ({ fen: STANDARD_FEN, state: { meteor: null } }),
  onAfterMove(ctx) {
    const ply = ctx.ply;
    if (ply % 4 === 0 && ctx.state.meteor) {
      const p = ctx.get(ctx.state.meteor);
      if (p && p.t !== 'k') ctx.remove(ctx.state.meteor);
      ctx.state.meteor = null;
    }
    if (!ctx.state.meteor && ply >= 2) {
      ctx.state.meteor = ctx.randomSquare((p) => p && p.t !== 'k');
    }
  },
};

const portalPlugin = {
  id: 'portalBoard', nameUz: 'Portallar', descUz: 'Juft portalga kirgan dona narigi portalga chiqadi.', rulesUz: 'Ikkita portal jufti doskada turadi. Portalga kirgan dona uning juftidan chiqadi (bo‘sh bo‘lsa). Har to‘liq yurishdan (qora yurishidan) keyin juft yangi bo‘sh kvadratlarga ko‘chadi.',
  setup(rng, opts, makeRngFor) {
    const st = { portals: [] };
    const empties = [];
    for (let y = 2; y <= 5; y++) for (let x = 0; x < 8; x++) empties.push(xyToSq(x, y));
    const pick = () => empties.splice(Math.floor(rng() * empties.length) % empties.length, 1)[0];
    st.portals = [pick(), pick()];
    return { fen: STANDARD_FEN, state: st };
  },
  onAfterMove(ctx) {
    const portals = ctx.state.portals || [];
    const m = ctx.move;
    if (m && portals.length === 2) {
      const idx = portals.indexOf(m.to);
      if (idx >= 0) {
        const dest = portals[1 - idx];
        const piece = ctx.get(m.to);
        if (piece && !ctx.get(dest)) { ctx.remove(m.to); ctx.set(dest, piece); }
      }
    }
    if (ctx.side === 'b') {
      const a = ctx.randomSquare((p) => !p);
      const b = ctx.randomSquare((p, sq) => !p && sq !== a);
      if (a && b) ctx.state.portals = [a, b];
    }
  },
};

const DRAFT_TEMPLATES = [
  { id: 'balanced', nameUz: 'Muvozanat', descUz: 'Klassik armiya (39 ochko)', cost: 39, pieces: ['q', 'r', 'r', 'b', 'b', 'n', 'n'], pawns: 8 },
  { id: 'cavalry', nameUz: 'Otliqlar', descUz: '4 ot, 2 fil, 1 rook, 16 piyoda (39)', cost: 39, pieces: ['n', 'n', 'n', 'n', 'b', 'b', 'r'], pawns: 16 },
  { id: 'artillery', nameUz: 'Artilleriya', descUz: '4 fil, 2 rook, farzin, 8 piyoda (39)', cost: 39, pieces: ['q', 'r', 'r', 'b', 'b', 'b', 'b'], pawns: 8 },
  { id: 'swarm', nameUz: 'To‘da', descUz: '18 piyoda, 2 ot, 2 fil, farzin (39)', cost: 39, pieces: ['q', 'n', 'n', 'b', 'b'], pawns: 18 },
  { id: 'royal', nameUz: 'Qirollik ziyofati', descUz: '2 farzin, 3 rook, 2 ot va oz piyoda (39)', cost: 39, pieces: ['q', 'q', 'r', 'r', 'r', 'n', 'n'], pawns: 5 },
];
function draftSetup(draftsByColor) {
  const map = {};
  const place = (color, templateId) => {
    const tpl = DRAFT_TEMPLATES.find((t) => t.id === templateId) || DRAFT_TEMPLATES[0];
    const backRank = color === 'w' ? '1' : '8';
    const pawnRanks = color === 'w' ? ['2', '3', '4'] : ['7', '6', '5'];
    map[`e${backRank}`] = color === 'w' ? 'K' : 'k';
    const otherFiles = ['a', 'b', 'c', 'd', 'f', 'g', 'h'];
    tpl.pieces.forEach((t, i) => {
      const f = otherFiles[i % otherFiles.length];
      map[`${f}${backRank}`] = color === 'w' ? t.toUpperCase() : t;
    });
    let left = tpl.pawns;
    for (const r of pawnRanks) {
      for (const f of FILES) {
        if (left <= 0) break;
        const sq = `${f}${r}`;
        if (!map[sq]) { map[sq] = color === 'w' ? 'P' : 'p'; left--; }
      }
      if (left <= 0) break;
    }
  };
  place('w', (draftsByColor || {}).w);
  place('b', (draftsByColor || {}).b);
  return { fen: fenFromPlacements(map, 'w', '-'), state: { drafts: draftsByColor || { w: 'balanced', b: 'balanced' } } };
}
const draftPlugin = {
  id: 'draftArmy', nameUz: 'Draft armiya', descUz: 'Hamma o‘z armiyasini tanlaydi va o‘ynaydi.', rulesUz: 'Har o‘yinchi 39 ochkolik armiya tanlaydi: piyoda 1, ot/fil 3, rook 5, farzin 9 (qirol majburiy). Kastling yo‘q. Armiyangizni taklif sahifasida tanlang.',
  setup(rng, opts) { return draftSetup((opts && opts.drafts) || {}); },
  templates: DRAFT_TEMPLATES,
};

const bossPlugin = {
  id: 'bossFight', nameUz: 'Bossga qarshi', descUz: 'Oq armiya ulkan qora qirolni yengishi kerak.', rulesUz: 'Qora — Boss: ulkan qirol (12 HP), farzin, 2 rook, 2 fil va piyodalar. Oq — to‘liq armiya. Bossga shax berish −2 HP, uning yirik donasini olish −1 HP. HP 0 bo‘lsa Boss yengiladi. Boss oq qirolni mat qilsa yutadi.',
  setup: () => {
    const map = {};
    'rnbqkbnr'.split('').forEach((t, x) => { map[`${FILES[x]}2`] = 'P'; });
    'RNBQKBNR'.split('').forEach((t, x) => { map[`${FILES[x]}1`] = t; });
    const bossBack = ['r', null, 'b', 'q', 'k', null, null, 'r'];
    bossBack.forEach((t, x) => { if (t) map[`${FILES[x]}8`] = t; map[`${FILES[x]}7`] = 'p'; });
    return { fen: fenFromPlacements(map, 'w', '-'), state: { bossHp: 12, bossMaxHp: 12 } };
  },
  onAfterMove(ctx) {
    if (ctx.side !== 'w') return;
    const m = ctx.move;
    if (m && m.captured && ['r', 'b', 'n', 'q'].includes(m.captured)) ctx.state.bossHp -= 1;
    if (ctx.inCheck()) ctx.state.bossHp -= 2;
  },
  checkWin(ctx) {
    if ((ctx.state.bossHp || 0) <= 0) return { result: '1-0', termination: 'boss_defeated' };
    const ch = ctx.syncChess();
    if (ch && ch.isCheckmate() && ch.turn() === 'b') return { result: '1-0', termination: 'boss_defeated' };
    return null;
  },
};

const rewindPlugin = {
  id: 'timeRewind', nameUz: 'Vaqt orqaga', descUz: 'O‘yinda bir marta oxirgi to‘liq yurishni bekor qiling.', rulesUz: 'Har o‘yinchi o‘yinda bir marta oxirgi to‘liq turni (o‘z yurishi + raqib javobi) bekor qilishi mumkin. Soatlar o‘zgarmaydi.',
  setup: () => ({ fen: STANDARD_FEN, state: { rewound: { w: false, b: false }, initialFen: STANDARD_FEN } }),
  onAbility(ctx) {
    const st = ctx.state;
    if (st.rewound[ctx.side]) return { ok: false, reason: 'REWIND_USED' };
    const moves = ctx.game.moves || [];
    if (moves.length < 1) return { ok: false, reason: 'NOTHING_TO_REWIND' };
    // Oxirgi 2 plyni tashlaymiz — navbat yana бизdan boshlanadi.
    const pop = Math.min(2, moves.length);
    const targetMoves = moves.slice(0, moves.length - pop);
    const targetFen = targetMoves.length ? targetMoves[targetMoves.length - 1].fenAfter : st.initialFen;
    st.rewound[ctx.side] = true;
    return { ok: true, consumeTurn: false, san: null, rewindPops: pop, fenOverride: targetFen };
  },
};

const gravityPlugin = {
  id: 'gravityChess', nameUz: 'Gravitatsiya', descUz: 'Donalar har yurishdan keyin pastga tushadi.', rulesUz: 'Har yurishdan keyin qirollardan boshqa barcha donalar pastga (1-qator tomon) tushib, to‘xtovga qadar sirpanadi. Qirollar suzib turadi. Mat odatdagidek.',
  setup: () => ({ fen: STANDARD_FEN, state: {} }),
  onAfterMove(ctx) {
    for (let x = 0; x < 8; x++) {
      for (let y = 0; y < 8; y++) {
        const p = ctx.board[y][x];
        if (!p || p.t === 'k') continue;
        let cy = y;
        while (cy > 0 && !ctx.board[cy - 1][x]) cy--;
        if (cy !== y) { ctx.board[cy][x] = p; ctx.board[y][x] = null; }
      }
    }
  },
};

const mirrorPlugin = {
  id: 'mirrorClones', nameUz: 'Ko‘zgu klonlari', descUz: 'Olishda ko‘zguda klon paydo bo‘ladi.', rulesUz: 'Olganda sizning donangizning kloni ko‘zgu (a↔h) kvadratda shu qatorga tushadi — agar u bo‘sh bo‘lsa. Klon to‘liq dona hisoblanadi.',
  setup: () => ({ fen: STANDARD_FEN, state: {} }),
  onAfterMove(ctx) {
    const m = ctx.move;
    if (!m || !m.captured) return;
    const capturing = ctx.get(m.to);
    if (!capturing) return;
    const from = sqToXY(m.to);
    const mx = 7 - from.x;
    const cloneSq = xyToSq(mx, from.y);
    if (!ctx.get(cloneSq)) ctx.set(cloneSq, { ...capturing });
  },
};

const lavaPlugin = {
  id: 'lavaFloor', nameUz: 'Lava pol', descUz: 'Har yurishda yangi lava kvadrat paydo bo‘ladi.', rulesUz: 'Har yurishdan keyin lave kvadratlar ko‘payadi (juda 20 ta). Lava ustiga chiqqan yoki lava ostida qolgan dona yonib ketadi — qirollar yonmaydi. Qaysi kvadratlar xavfli ekanini kuzating!',
  setup: () => ({ fen: STANDARD_FEN, state: { lava: [] } }),
  onAfterMove(ctx) {
    const st = ctx.state;
    const burn = () => {
      for (const sq of st.lava) { const p = ctx.get(sq); if (p && p.t !== 'k') ctx.remove(sq); }
    };
    burn();
    if (st.lava.length < 20) {
      const sq = ctx.randomSquare((p, s) => !st.lava.includes(s));
      if (sq) { st.lava.push(sq); burn(); }
    }
  },
};

const cardsPlugin = {
  id: 'powerCards', nameUz: 'Kuch kartalari', descUz: 'Kartalar tortib — portlatish, almashish, muzlatish ishlating.', rulesUz: 'Startda 1 karta, har 3-turnda yana 1 karta. Kartalar: Portlatish (dona yo‘q qil), Almashish (o‘z donangizni dushman bilan almashtiring), Muzlatish, Qalqon. Portlatish/almashtirish/muzlatish navbatni oladi, qalqon — bepul.',
  setup: () => ({ fen: STANDARD_FEN, state: makeShieldFrozenState({ hands: { w: [], b: [] }, turnCounts: { w: 0, b: 0 } }) }),
  onAfterMove(ctx) {
    const st = ctx.state;
    if (!st.hands[ctx.side].length && ctx.ply <= 1) drawCard(ctx, ctx.side);
  },
  onTurnStart(ctx, side) {
    const st = ctx.state;
    st.turnCounts[side] = (st.turnCounts[side] || 0) + 1;
    if (st.turnCounts[side] % 3 === 0) drawCard(ctx, side);
  },
  onAbility(ctx, input) {
    const st = ctx.state; const side = ctx.side;
    const card = input.ability;
    const idx = st.hands[side].indexOf(card);
    if (idx < 0) return { ok: false, reason: 'CARD_NOT_HELD' };
    const use = () => st.hands[side].splice(idx, 1);
    if (card === 'blast') {
      const target = ctx.get(input.square);
      if (!target || target.t === 'k') return { ok: false, reason: 'BAD_BLAST_TARGET' };
      use(); ctx.remove(input.square);
      return { ok: true, consumeTurn: true, san: `✸${input.square}` };
    }
    if (card === 'shield') {
      const target = ctx.get(input.square);
      if (!target || target.c !== side || target.t === 'k') return { ok: false, reason: 'BAD_SHIELD_TARGET' };
      use();
      if (!shieldAt(st, input.square, side)) st.shields.push({ sq: input.square, color: side });
      return { ok: true, consumeTurn: false, san: null };
    }
    if (card === 'swap') {
      const mine = ctx.get(input.from); const theirs = ctx.get(input.to);
      if (!mine || mine.c !== side || mine.t === 'k' || !theirs || theirs.c === side || theirs.t === 'k') return { ok: false, reason: 'BAD_SWAP' };
      use();
      ctx.set(input.from, theirs); ctx.set(input.to, mine);
      return { ok: true, consumeTurn: true, san: `⇄${input.from}${input.to}` };
    }
    if (card === 'freeze') {
      const target = ctx.get(input.square);
      if (!target || target.c === side || target.t === 'k') return { ok: false, reason: 'BAD_FREEZE_TARGET' };
      use();
      st.frozen[input.square] = ctx.game.moves.length + 2;
      return { ok: true, consumeTurn: true, san: `❄${input.square}` };
    }
    return { ok: false, reason: 'UNKNOWN_CARD' };
  },
};
function drawCard(ctx, side) {
  const pool = ['blast', 'swap', 'freeze', 'shield'];
  ctx.state.hands[side].push(pool[Math.floor(ctx.rng() * pool.length) % pool.length]);
}

const VARIANTS = {
  standard: standardPlugin,
  chess960: chess960Plugin,
  kingOfTheHill: kingHillPlugin,
  threeCheck: threeCheckPlugin,
  atomic: atomicPlugin,
  crazyhouse: crazyhousePlugin,
  fogOfWar: fogPlugin,
  duckChess: duckPlugin,
  horde: hordePlugin,
  manaChess: manaPlugin,
  meteorStorm: meteorPlugin,
  portalBoard: portalPlugin,
  draftArmy: draftPlugin,
  bossFight: bossPlugin,
  timeRewind: rewindPlugin,
  gravityChess: gravityPlugin,
  mirrorClones: mirrorPlugin,
  lavaFloor: lavaPlugin,
  powerCards: cardsPlugin,
};
const isVariant = (id) => Object.prototype.hasOwnProperty.call(VARIANTS, id || 'standard');
function variantMeta(id) {
  const p = VARIANTS[id] || standardPlugin;
  return { id: p.id, nameUz: p.nameUz, descUz: p.descUz, rulesUz: p.rulesUz, templates: p.templates || null };
}

function createInitialState(variantId, opts = {}) {
  const plugin = VARIANTS[variantId] || standardPlugin;
  const seedStr = `${opts.seed || Math.random()}|${plugin.id}`;
  const baseState = { _seed: hashSeed(seedStr), _rngCalls: 0 };
  const tmpState = { ...baseState };
  const rng = makeRng(tmpState);
  const res = plugin.setup(rng, opts, makeRngFor(tmpState)) || { fen: STANDARD_FEN, state: {} };
  const state = { ...res.state, _seed: tmpState._seed, _rngCalls: tmpState._rngCalls };
  return { fen: res.fen, state, variant: plugin.id };
}
function makeRngFor(state) { return () => makeRng(state); }

// O'rdak qo'yish va oddiy yurishlarni bajarish.
function applyMove(g, input, side) {
  const plugin = VARIANTS[g.variant] || standardPlugin;
  const state = g.arena || (g.arena = {});
  const ctx = makeCtx(g, input, side);
  ctx.plugin = plugin;

  // O'rdak qo'yish fazasi
  if (input.duckTo !== undefined && input.duckTo !== null) {
    if (plugin.id !== 'duckChess' || state.phase !== 'placeDuck') return { ok: false, reason: 'NO_DUCK_PLACEMENT' };
    if (state.pendingBy !== side) return { ok: false, reason: 'NOT_YOUR_TURN' };
    if (!/^[a-h][1-8]$/.test(input.duckTo) || ctx.get(input.duckTo)) return { ok: false, reason: 'DUCK_NOT_EMPTY' };
    state.duck = input.duckTo;
    state.phase = 'play';
    state.pendingBy = null;
    ctx.meta.turn = opp(side);
    const fen = ctx.fen();
    return { ok: true, isDuckPlacement: true, fen, turn: opp(side), chess: reloadChess(fen), termination: null, fx: {} };
  }
  if (plugin.id === 'duckChess' && state.phase === 'placeDuck') return { ok: false, reason: 'PLACE_DUCK_FIRST' };

  // Muzlatilgan dona yurishi mumkin emas
  if (state.frozen && input.from && state.frozen[input.from] && g.moves.length < state.frozen[input.from]) {
    return { ok: false, reason: 'PIECE_FROZEN' };
  }

  // Plugin validatsiyasi (drop, 960-kastling, o'rdak blok, Atomic qoidasi...)
  ctx.custom = null;
  if (plugin.onMoveValidate) {
    let v;
    try { v = plugin.onMoveValidate(ctx); } catch { return { ok: false, reason: 'ILLEGAL_MOVE' }; }
    if (v === false) return { ok: false, reason: 'ILLEGAL_MOVE' };
    if (typeof v === 'string') return { ok: false, reason: v };
    if (v && typeof v === 'object') ctx.custom = v;
  }

  let san; let capturedType = null; let isCastle = false;

  if (ctx.custom && ctx.custom.kind === 'drop') {
    const t = ctx.custom.pieceType;
    const pocket = state.pockets[side] || [];
    const idx = pocket.indexOf(t);
    if (idx < 0) return { ok: false, reason: 'NOT_IN_POCKET' };
    pocket.splice(idx, 1);
    ctx.set(input.to, { t, c: side });
    ctx.meta.turn = opp(side);
    ctx.move = { from: null, to: input.to, piece: t, captured: null, flags: 'drop', color: side };
    san = `${t === 'p' ? '' : t.toUpperCase()}@${input.to}`;
  } else if (ctx.custom && ctx.custom.kind === 'castle960') {
    const cm = ctx.custom;
    const kingPiece = ctx.get(input.from);
    const rookPiece = ctx.get(cm.rookSq);
    ctx.remove(input.from); ctx.remove(cm.rookSq);
    ctx.set(input.to, kingPiece);
    const rookDest = xyToSq(cm.destRookX, sqToXY(input.from).y);
    ctx.set(rookDest, rookPiece);
    ctx.meta.turn = opp(side);
    if (state.castle) { state.castle[`${side}K`] = false; state.castle[`${side}Q`] = false; }
    ctx.move = { from: input.from, to: input.to, piece: 'k', captured: null, flags: 'k', color: side };
    san = cm.kingSide ? 'O-O' : 'O-O-O';
    isCastle = true;
  } else {
    // Qalqon tekshiruvi: olinadigan donada qalqon bo'lsa — yurish rad etiladi, qalqon sarflanadi.
    const targetPiece = input.to ? ctx.get(input.to) : null;
    if (targetPiece && targetPiece.c !== side && shieldAt(state, input.to, targetPiece.c)) {
      consumeShield(state, input.to, targetPiece.c);
      return { ok: false, reason: 'SHIELDED' };
    }
    // Standart yurish: standart rejimda g.chess tarixini saqlaymiz (PGN/takror uchun).
    let moveObj = null;
    const chessForMove = plugin.id === 'standard' ? g.chess : reloadChess(ctx.fen());
    if (!chessForMove) return { ok: false, reason: 'ILLEGAL_MOVE' };
    try {
      moveObj = chessForMove.move({ from: input.from, to: input.to, promotion: input.promotion || 'q' });
    } catch { return { ok: false, reason: 'ILLEGAL_MOVE' }; }
    if (!moveObj) return { ok: false, reason: 'ILLEGAL_MOVE' };
    capturedType = moveObj.captured || null;
    isCastle = (moveObj.flags || '').includes('k') || (moveObj.flags || '').includes('q');
    san = moveObj.san;
    ctx.move = { from: moveObj.from, to: moveObj.to, promotion: moveObj.promotion || null, piece: moveObj.piece, captured: capturedType, flags: moveObj.flags, color: side };
    // Doskadan keyin holatni qayta yuklaymiz (plugin effektlari uchun).
    const after = parseFenBoard(chessForMove.fen());
    ctx.board = after.board; ctx.meta = after.meta;
    ctx.get = (sq) => { if (!sq) return null; const { x, y } = sqToXY(sq); return (ctx.board[y] && ctx.board[y][x]) || null; };
    ctx.set = (sq, piece) => { const { x, y } = sqToXY(sq); ctx.board[y][x] = piece; };
    ctx.cloneBoard = () => ctx.board.map((row) => row.map((p) => (p ? { ...p } : null)));
    ctx.syncChess = () => { ctx.chess = reloadChess(ctx.fen()); return ctx.chess; };
    ctx.inCheck = () => { const ch = ctx.syncChess(); return ch ? ch.isCheck() : false; };
    ctx.kingSquare = (color) => findKing(ctx.board, color);
    ctx.attacked = (sq, byColor) => boardAttackedBy(ctx.board, sq, byColor);
    ctx.randomSquare = (pred) => {
      const caps = [];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (pred(ctx.board[y][x], xyToSq(x, y), x, y)) caps.push(xyToSq(x, y));
      if (!caps.length) return null;
      return caps[Math.floor(ctx.rng() * caps.length) % caps.length];
    };
  }

  // Plugin: yurishdan keyingi effektlar
  if (plugin.onAfterMove) {
    try { plugin.onAfterMove(ctx); } catch (err) { console.error('[ARENA onAfterMove]', plugin.id, err.message); }
  }

  const fenAfterMove = ctx.fen();
  const chess2 = reloadChess(fenAfterMove);

  // Pozitsiyalar hisoblagichi (takror uchun)
  g._posCounts = g._posCounts || {};
  const pkey = positionKey(fenAfterMove);
  g._posCounts[pkey] = (g._posCounts[pkey] || 0) + 1;

  // Tugash: avval plugin checkWin, keyin yadro qoidalari.
  let termination = null;
  if (plugin.checkWin) {
    try { termination = plugin.checkWin(ctx) || null; } catch (err) { console.error('[ARENA checkWin]', plugin.id, err.message); }
  }
  if (!termination) termination = coreTermination(g, ctx, chess2, plugin);

  // SAN sufiksini maxsus yurishlar uchun to'ldirish
  if (ctx.custom) san += sanSuffix(chess2);

  // O'rdak fazasi: navbat qo'yuvchida qoladi (soat ham unda).
  let finalFen = fenAfterMove;
  let finalTurn = ctx.meta.turn;
  if (plugin.id === 'duckChess' && state.phase === 'placeDuck' && !termination) {
    ctx.meta.turn = state.pendingBy;
    finalFen = ctx.fen();
    finalTurn = state.pendingBy;
  }

  // Turn boshlanishi hooklari (kartalar va h.k.)
  if (!termination && plugin.onTurnStart && !(plugin.id === 'duckChess' && state.phase === 'placeDuck')) {
    try { plugin.onTurnStart(ctx, finalTurn); } catch (err) { console.error('[ARENA onTurnStart]', plugin.id, err.message); }
  }

  return {
    ok: true,
    move: {
      from: ctx.move.from || input.from || null,
      to: ctx.move.to || input.to,
      promotion: ctx.move.promotion || input.promotion || null,
      piece: ctx.move.piece || null,
      captured: capturedType,
      san,
      color: side,
      fenAfter: fenAfterMove,
    },
    fen: finalFen,
    turn: finalTurn,
    // Standart rejimda asl chess (tarix/PGN saqlanadi), variantlarda qayta yuklangan nusxa.
    chess: plugin.id === 'standard' ? g.chess : (chess2 || g.chess),
    termination,
    fx: {
      capture: !!capturedType,
      check: chess2 ? (() => { try { return chess2.isCheck(); } catch { return false; } })() : false,
      castle: isCastle,
      promotion: !!(ctx.move && ctx.move.promotion),
    },
  };
}

function applyAbility(g, input, side) {
  const plugin = VARIANTS[g.variant] || standardPlugin;
  if (!plugin.onAbility) return { ok: false, reason: 'NO_ABILITIES' };
  const state = g.arena || (g.arena = {});
  const ctx = makeCtx(g, input, side);
  ctx.plugin = plugin;
  let res;
  try { res = plugin.onAbility(ctx, input); } catch (err) { console.error('[ARENA onAbility]', plugin.id, err.message); return { ok: false, reason: 'ABILITY_ERROR' }; }
  if (!res || !res.ok) return { ok: false, reason: (res && res.reason) || 'ABILITY_REJECTED' };

  if (res.rewindPops) {
    // Vaqt orqaga: server moves/pgn ni kesadi; fenOverride qaytadi.
    return { ok: true, fen: res.fenOverride, turn: side, chess: reloadChess(res.fenOverride), termination: null, rewindPops: res.rewindPops, fx: { ability: input.ability } };
  }

  if (res.consumeTurn) {
    ctx.meta.turn = opp(side);
    if (ctx.meta.half !== undefined) ctx.meta.half += 1;
  }
  const fen = ctx.fen();
  const chess2 = reloadChess(fen);
  let termination = null;
  if (res.consumeTurn) {
    if (plugin.checkWin) { try { termination = plugin.checkWin(ctx) || null; } catch {} }
    if (!termination) termination = coreTermination(g, ctx, chess2, plugin);
  }
  return {
    ok: true,
    fen, turn: ctx.meta.turn, chess: chess2 || g.chess, termination,
    moveSan: res.san || null,
    fx: { ability: input.ability, capture: input.ability === 'blast' },
  };
}

module.exports = {
  VARIANTS, isVariant, variantMeta, createInitialState, applyMove, applyAbility,
  publicState, fogifyFen, buildPgn, positionKey, DRAFT_TEMPLATES,
};
