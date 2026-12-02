'use strict';

// Stockfish.js 18 lite single-threaded (GPL-3.0). The engine runs in its own
// child process so it can be killed reliably when a live game starts. Scores
// are the engine's side-to-move UCI scores; client evaluations are White POV.
const { Chess } = require('chess.js');
const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');
const ENGINE_VERSION = 'stockfish-18-lite-v1';
const ENGINE_PATH = path.join(path.dirname(require.resolve('stockfish/package.json')), 'bin', 'stockfish-18-lite-single.js');
const MAX_PLIES = 160;
const MOVE_TIME_MS = 65;

class Engine {
  constructor(signal) {
    this.child = spawn(process.execPath, [ENGINE_PATH], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.lines = [];
    this.waiter = null;
    this.failure = null;
    this.stderr = '';
    this.child.stderr.on('data', (data) => { this.stderr = (this.stderr + data.toString()).slice(-2000); });
    readline.createInterface({ input: this.child.stdout }).on('line', (line) => {
      if (this.waiter) { const resolve = this.waiter; this.waiter = null; resolve(line); }
      else this.lines.push(line);
    });
    const fail = (err) => { this.failure = err; if (this.waiter) { const resolve = this.waiter; this.waiter = null; resolve(null); } };
    this.child.on('error', fail);
    this.child.stdin.on('error', fail);
    this.child.on('exit', (code, sig) => fail(new Error(`Stockfish exited (${code ?? sig}): ${this.stderr}`)));
    this.abort = () => this.child.kill('SIGKILL');
    this.signal = signal;
    if (signal) { if (signal.aborted) this.abort(); else signal.addEventListener('abort', this.abort, { once: true }); }
  }
  send(command) { if (this.failure) throw this.failure; this.child.stdin.write(`${command}\n`); }
  async line() {
    if (this.lines.length) return this.lines.shift();
    if (this.failure) throw this.failure;
    const line = await new Promise((resolve) => { this.waiter = resolve; });
    if (line === null) throw this.failure;
    return line;
  }
  async until(token) { while (true) { const line = await this.line(); if (line.startsWith(token)) return line; } }
  async init() {
    this.send('uci'); await this.until('uciok');
    this.send('setoption name Hash value 16');
    this.send('setoption name Threads value 1');
    this.send('isready'); await this.until('readyok');
  }
  async search(position, movetime, searchMove) {
    this.send(position);
    this.send(`go movetime ${movetime}${searchMove ? ` searchmoves ${searchMove}` : ''}`);
    let latest = null;
    while (true) {
      const line = await this.line();
      if (line.startsWith('info depth ') && /\bscore (cp|mate) -?\d+\b/.test(line) && !/\b(lowerbound|upperbound)\b/.test(line)) {
        const score = /\bscore (cp|mate) (-?\d+)/.exec(line);
        const depth = /\bdepth (\d+)/.exec(line);
        const pv = /\bpv (.+)$/.exec(line);
        latest = { type: score[1], value: Number(score[2]), depth: Number(depth[1]), pv: pv ? pv[1].split(' ').slice(0, 8) : [] };
      }
      if (line.startsWith('bestmove ')) {
        if (!latest) throw new Error('Stockfish returned no evaluation');
        return { ...latest, bestMove: line.split(' ')[1] };
      }
    }
  }
  close() { this.signal?.removeEventListener('abort', this.abort); this.child.kill('SIGKILL'); }
}

// Mate scores rank above centipawns and remain bounded for comparison. A near
// mate is stronger than a distant one. These thresholds are our own estimates,
// not Chess.com's proprietary classifications.
function scoreValue(score) {
  if (score.type === 'cp') return Math.max(-2000, Math.min(2000, score.value));
  return Math.sign(score.value) * (10000 - Math.min(Math.abs(score.value), 100) * 10);
}
function classify(best, played, isBest, forced) {
  const loss = Math.max(0, scoreValue(best) - scoreValue(played));
  if (forced) return { kind: 'forced', symbol: '•', lossCp: 0 };
  if (isBest) return { kind: 'best', symbol: '★', lossCp: 0 };
  if (loss >= 300) return { kind: 'blunder', symbol: '??', lossCp: loss };
  if (loss >= 150) return { kind: 'mistake', symbol: '?', lossCp: loss };
  if (loss >= 70) return { kind: 'inaccuracy', symbol: '?!', lossCp: loss };
  return { kind: 'good', symbol: '✓', lossCp: loss };
}
function whiteScore(score, side) { return { type: score.type, value: score.value * (side === 'w' ? 1 : -1) }; }
async function analyzePgn(pgn, options = {}) {
  const game = new Chess(); game.loadPgn(pgn);
  const history = game.history({ verbose: true });
  const maxPlies = Math.max(0, Math.min(options.maxPlies ?? MAX_PLIES, MAX_PLIES));
  const movetime = Math.max(20, Math.min(options.movetime ?? MOVE_TIME_MS, 500));
  if (!history.length) return { engine: ENGINE_VERSION, approximate: true, analyzedPlies: 0, totalPlies: 0, annotations: [], movetimeMs: movetime };
  const engine = new Engine(options.signal);
  try {
    await engine.init();
    const moves = [];
    const annotations = [];
    for (let i = 0; i < Math.min(history.length, maxPlies); i++) {
      if (options.signal?.aborted) throw new Error('Analysis cancelled');
      const played = history[i];
      const uci = `${played.from}${played.to}${played.promotion || ''}`;
      const position = `position fen ${history[0].before}${moves.length ? ` moves ${moves.join(' ')}` : ''}`;
      const best = await engine.search(position, movetime);
      const actual = best.bestMove === uci ? best : await engine.search(position, movetime, uci);
      const kind = classify(best, actual, best.bestMove === uci, new Chess(played.before).moves().length === 1);
      annotations.push({ ply: i + 1, ...kind, evaluation: whiteScore(actual, played.color), bestEvaluation: whiteScore(best, played.color), bestMove: best.bestMove, pv: best.pv, depth: Math.min(best.depth, actual.depth) });
      moves.push(uci);
    }
    return { engine: ENGINE_VERSION, approximate: true, analyzedPlies: annotations.length, totalPlies: history.length, movetimeMs: movetime, annotations };
  } finally { engine.close(); }
}
async function bestMoveForPractice(fen, { signal, level = 3, elo = null } = {}) {
  const chess = new Chess(fen);
  if (chess.isGameOver()) return null;
  const engine = new Engine(signal);
  try {
    await engine.init();
    const tier = Math.max(1, Math.min(3, Number(level) || 3));
    // Nominal profiles: below the engine's supported UCI_Elo floor, use skill.
    // These labels are not independently calibrated human Elo ratings.
    if (elo === 2000 || elo === 3000) {
      engine.send('setoption name UCI_LimitStrength value true');
      engine.send(`setoption name UCI_Elo value ${elo}`);
    } else {
      engine.send(`setoption name Skill Level value ${elo === 1000 ? 3 : tier === 1 ? 0 : tier === 2 ? 8 : 20}`);
    }
    const result = await engine.search(`position fen ${chess.fen()}`, tier === 1 ? 100 : tier === 2 ? 400 : 1000);
    const move = result.bestMove;
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) throw new Error('INVALID_ENGINE_MOVE');
    const candidate = { from: move.slice(0, 2), to: move.slice(2, 4), ...(move[4] ? { promotion: move[4] } : {}) };
    chess.move(candidate);
    return candidate;
  } finally { engine.close(); }
}
module.exports = { analyzePgn, ENGINE_VERSION, classify, scoreValue, bestMoveForPractice };
