import { BoardResultAnimation } from '../components/common/BoardResultAnimation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useBlocker, useNavigate, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { ChessBoard } from '../components/chess/ChessBoard';
import { PlayerBar } from '../components/chess/PlayerBar';
import { capturedPieces } from '../utils/capturedPieces';
import { soundEngine } from '../utils/sound';
import { useGameFocus } from '../context/GameFocusContext';
import { loadBotSnapshot, saveBotSnapshot, type BotResult } from '../utils/botSession';
import { isCurrentBotResponse, type BotRequest, type BotResponse } from '../workers/botProtocol';
import type { GamePlayerMeta } from '../types';

export const BotGamePage: React.FC = () => {
  const { user } = useAuth(); const { t, lang, pieceTheme, boardTheme, showCoords, soundEnabled } = useSettings();
  const navigate = useNavigate(); const [params] = useSearchParams();
  const side = params.get('side') === 'b' ? 'b' : 'w'; const botSide = side === 'w' ? 'b' : 'w';
  const level = Math.min(5, Math.max(1, Math.floor(Number(params.get('level')) || 3)));
  const tc = ['5+0', '10+0'].includes(params.get('tc') || '') ? params.get('tc')! : 'untimed';
  const id = (params.get('id') || '').slice(0, 80);
  const [initial] = useState(() => loadBotSnapshot(id, side, level, tc));
  const chess = useRef(initial?.game || new Chess());
  const baseMs = tc === '5+0' ? 300000 : 600000;
  const clockRef = useRef(initial?.clocks || { w: baseMs, b: baseMs });
  const [clocks, setClocks] = useState(clockRef.current);
  const [fen, setFen] = useState(chess.current.fen());
  const [moves, setMoves] = useState(() => chess.current.history({ verbose: true }).map(m => ({ san: m.san, from: m.from, to: m.to })));
  const resultRef = useRef<BotResult | null>(initial?.result || null);
  const [result, setResult] = useState<BotResult | null>(resultRef.current);
  const [showResult, setShowResult] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [workerError, setWorkerError] = useState(false);
  const [retry, setRetry] = useState(0);
  const lastTick = useRef(Date.now()); const requestId = useRef(0);
  const pending = useRef<{ id: number; fen: string } | null>(null);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !result && currentLocation.pathname !== nextLocation.pathname);
  const text = lang === 'uz' ? { title: 'Bot bilan o‘yin', note: 'Internetsiz · reytingsiz', unavailable: 'Bot ishga tushmadi. Qayta urinib ko‘ring.', thinking: 'Bot o‘ylamoqda…', timeout: 'Vaqt tugadi', saved: 'Ilovani qayta ochsangiz, ushbu o‘yinni davom ettirishingiz mumkin.', resignLeave: 'O‘yindan chiqib taslim bo‘lasizmi?' } : lang === 'ru' ? { title: 'Игра с ботом', note: 'Без интернета · без рейтинга', unavailable: 'Бот не запустился. Попробуйте снова.', thinking: 'Бот думает…', timeout: 'Время вышло', saved: 'При повторном открытии можно продолжить эту игру.', resignLeave: 'Сдаться и выйти из игры?' } : { title: 'Play the bot', note: 'Offline · unrated', unavailable: 'The bot could not start. Please retry.', thinking: 'Bot is thinking…', timeout: 'Time ran out', saved: 'You can continue this game when you reopen it.', resignLeave: 'Resign and leave the game?' };
  const finish = useCallback((value: BotResult) => { if (resultRef.current) return; resultRef.current = value; pending.current = null; setResult(value); if (soundEnabled) soundEngine.play('game-end'); }, [soundEnabled]);
  const tick = useCallback(() => {
    const now = Date.now(); const elapsed = Math.max(0, now - lastTick.current); lastTick.current = now;
    if (tc === 'untimed' || resultRef.current) return true;
    const turn = chess.current.turn(); const next = { ...clockRef.current, [turn]: Math.max(0, clockRef.current[turn] - elapsed) };
    clockRef.current = next; setClocks(next);
    if (next[turn] <= 0) { finish({ result: turn === 'w' ? '0-1' : '1-0', reason: 'timeout' }); return false; }
    return true;
  }, [tc, finish]);
  const persist = useCallback(() => { if (id) saveBotSnapshot({ id, side, level, tc, pgn: chess.current.pgn(), clocks: clockRef.current, savedAt: lastTick.current, result: resultRef.current }); }, [id, side, level, tc]);
  useEffect(() => { persist(); }, [fen, clocks, result, persist]);
  useEffect(() => { if (tc === 'untimed' || result) return; const timer = window.setInterval(tick, 1000); const onPageHide = () => { tick(); persist(); }; window.addEventListener('pagehide', onPageHide); return () => { clearInterval(timer); window.removeEventListener('pagehide', onPageHide); }; }, [tc, result, tick, persist]);
  useEffect(() => { if (!result) return; const timer = window.setTimeout(() => setShowResult(true), 3000); return () => window.clearTimeout(timer); }, [result]);
  useEffect(() => { if (result) return; const f = (event: BeforeUnloadEvent) => { tick(); persist(); event.preventDefault(); event.returnValue = ''; }; window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f); }, [result, tick, persist]);
  const applyMove = useCallback((value: { from: string; to: string; promotion?: string }, actor: 'w' | 'b') => {
    if (resultRef.current || chess.current.turn() !== actor || !tick()) return;
    try {
      const move = chess.current.move(value); if (!move) return;
      setFen(chess.current.fen()); setMoves(chess.current.history({ verbose: true }).map(m => ({ san: m.san, from: m.from, to: m.to })));
      if (soundEnabled) soundEngine.play(move.san.includes('+') || move.san.includes('#') ? 'move-check' : move.flags.includes('k') || move.flags.includes('q') ? 'castle' : move.captured ? 'capture' : actor === side ? 'move-self' : 'move-opponent');
      if (chess.current.isGameOver()) finish(chess.current.isCheckmate() ? { result: actor === 'w' ? '1-0' : '0-1', reason: 'checkmate' } : { result: '1/2-1/2', reason: 'draw' });
      persist();
    } catch { setWorkerError(actor === botSide); }
  }, [tick, soundEnabled, side, botSide, finish, persist]);
  useEffect(() => {
    if (result || chess.current.turn() !== botSide) { setThinking(false); return; }
    let worker: Worker;
    try { worker = new Worker(new URL('../workers/chessAi.worker.ts', import.meta.url), { type: 'module' }); }
    catch { setWorkerError(true); setThinking(false); return; }
    setThinking(true); setWorkerError(false);
    const request: BotRequest = { requestId: ++requestId.current, fen: chess.current.fen(), level };
    pending.current = { id: request.requestId, fen: request.fen };
    worker.onmessage = (event: MessageEvent<BotResponse>) => {
      if (!isCurrentBotResponse(pending.current, event.data, chess.current.fen()) || resultRef.current) return;
      pending.current = null; setThinking(false);
      if (!event.data.result || event.data.error) { setWorkerError(true); return; }
      applyMove(event.data.result, botSide);
    };
    worker.onerror = () => { pending.current = null; setThinking(false); setWorkerError(true); };
    worker.postMessage(request);
    return () => { pending.current = null; worker.terminate(); };
  }, [fen, level, botSide, result, retry, applyMove]);
  const own: GamePlayerMeta = { userId: user?.id || null, username: user?.username || '', displayName: user?.displayName || t.status.guest, avatarUrl: user?.avatarUrl || null, rating: user?.rating || 0, equippedFrame: user?.equippedFrame || null, equippedEffect: user?.equippedEffect || null, equippedAvatar: user?.equippedAvatar || null, isGuest: !user };
  const bot: GamePlayerMeta = { userId: null, username: '', displayName: `Bot · L${level}`, avatarUrl: null, rating: 0, equippedFrame: null, equippedEffect: null, isGuest: true };
  const captures = capturedPieces(moves); const last = moves[moves.length - 1]; const active = !result;
  useGameFocus(!result);
  const status = result ? (result.reason === 'timeout' ? text.timeout : t.game.gameOver) : workerError ? text.unavailable : thinking ? text.thinking : t.game.yourTurn;
  return <div className={`mx-auto max-w-xl space-y-3 ${active ? 'focus-local-board' : ''}`}>
    <Dialog.Root open={blocker.state === 'blocked'} onOpenChange={open => { if (!open && blocker.state === 'blocked') blocker.reset(); }}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[200] bg-black/70" /><Dialog.Content className="fixed left-1/2 top-1/2 z-[201] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl apk-surface p-5 shadow-2xl"><Dialog.Title className="font-black">{text.resignLeave}</Dialog.Title><Dialog.Description className="mt-2 text-sm txt-muted">{text.saved}</Dialog.Description><div className="mt-4 flex gap-2"><button className="btn-chess-secondary flex-1 rounded-lg py-2" onClick={() => blocker.state === 'blocked' && blocker.reset()}>{t.common.cancel}</button><button className="btn-chess-primary flex-1 rounded-lg py-2" onClick={() => { if (blocker.state !== 'blocked') return; finish({ result: side === 'w' ? '0-1' : '1-0', reason: 'resignation' }); persist(); blocker.proceed(); }}>{t.game.resign}</button></div></Dialog.Content></Dialog.Portal></Dialog.Root>
    <Dialog.Root open={showResult} onOpenChange={setShowResult}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[100] bg-black/70" /><Dialog.Content className="fixed left-1/2 top-1/2 z-[101] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl apk-surface p-5 text-center shadow-2xl"><Dialog.Title className="text-xl font-black">{t.game.gameOver}</Dialog.Title><Dialog.Description className="mt-2 txt-secondary">{result?.result} · {result?.reason === 'timeout' ? text.timeout : result?.reason === 'resignation' ? t.game.terminations.resignation : result?.reason === 'checkmate' ? t.game.terminations.checkmate : t.game.drawResult}</Dialog.Description><div className="mt-4 flex gap-2"><Dialog.Close asChild><button className="btn-chess-secondary flex-1 rounded-lg py-2">{t.game.reviewBoard}</button></Dialog.Close><button className="btn-chess-primary flex-1 rounded-lg py-2" onClick={() => navigate('/play/bot')}>{t.game.newGame}</button></div></Dialog.Content></Dialog.Portal></Dialog.Root>
    <div className="flex items-center justify-between"><div><h1 className="text-lg font-black">{text.title}</h1><p className="text-xs txt-muted">{text.note}</p></div><button className="btn-chess-secondary rounded-lg px-3 py-2 text-sm" onClick={() => navigate('/')}>{t.game.backHome}</button></div>
    <p role="status" className="rounded-lg apk-surface p-2 text-sm font-bold">{status}{result ? ` · ${result.result}` : ''}</p>
    {workerError && <button className="btn-chess-secondary rounded-lg px-3 py-2 text-sm" onClick={() => setRetry(n => n + 1)}>{t.common.retry}</button>}
    <PlayerBar player={bot} color={botSide} clockMs={clocks[botSide]} untimed={tc === 'untimed'} isTurn={chess.current.turn() === botSide} isGameActive={active} fen={fen} pieceTheme={pieceTheme} captured={captures[botSide]} />
    <div className="relative"><ChessBoard fen={fen} orientation={side} interactiveSide={active && !thinking && chess.current.turn() === side ? side : null} pieceTheme={pieceTheme} boardTheme={boardTheme} showCoords={showCoords} allowPremove={false} promoteTitle={t.game.promoteTitle} onMove={m => applyMove(m, side)} lastMove={last} /><BoardResultAnimation result={result?.result} termination={result?.reason} whiteName={side === 'w' ? (user?.displayName || t.status.guest) : 'FARZIN Bot'} blackName={side === 'b' ? (user?.displayName || t.status.guest) : 'FARZIN Bot'} lang={lang} hidden={showResult} /></div>
    <PlayerBar player={own} color={side} isSelf clockMs={clocks[side]} untimed={tc === 'untimed'} isTurn={chess.current.turn() === side} isGameActive={active} fen={fen} pieceTheme={pieceTheme} captured={captures[side]} />
    {active && <button className="btn-chess-secondary rounded-lg px-4 py-2 text-sm" onClick={() => { if (window.confirm(t.game.confirmResign)) finish({ result: side === 'w' ? '0-1' : '1-0', reason: 'resignation' }); }}>{t.game.resign}</button>}
    {result && <button className="btn-chess-secondary rounded-lg px-4 py-2 text-sm" onClick={() => setShowResult(true)}>{t.game.gameOver}</button>}
    <div className={`${active ? 'hidden' : ''} rounded-lg apk-surface p-3 text-sm`}><strong>{t.game.moves}</strong><div className="mt-2 flex flex-wrap gap-2">{moves.map((m, i) => <span key={i}>{Math.floor(i / 2) + 1}{i % 2 ? '…' : '.'} {m.san}</span>)}</div></div>
  </div>;
};
