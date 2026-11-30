import React, { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { useBlocker, useNavigate } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { ChessBoard } from '../components/chess/ChessBoard';
import { PlayerBar } from '../components/chess/PlayerBar';
import { activeLocalP2P, type P2PMessage } from '../utils/p2pWebRtc';
import { localSession } from '../utils/localSession';
import { capturedPieces } from '../utils/capturedPieces';
import { applyPeerMove } from '../utils/localMove';
import { soundEngine } from '../utils/sound';
import { useGameFocus } from '../context/GameFocusContext';
import type { GamePlayerMeta } from '../types';

export const LocalGamePage: React.FC = () => {
  const { user } = useAuth();
  const { t, lang, boardTheme, pieceTheme, showCoords, soundEnabled } = useSettings();
  const navigate = useNavigate();
  const side = localSession.side;
  const chess = useRef(new Chess());
  const [fen, setFen] = useState(chess.current.fen());
  const [history, setHistory] = useState<Array<{ san: string; from: string; to: string }>>([]);
  const [peerName, setPeerName] = useState(localSession.peerName);
  const [disconnected, setDisconnected] = useState(!side || activeLocalP2P.dc?.readyState !== 'open');
  const [result, setResult] = useState('');
  const finished = useRef(false);
  const [resultShown, setResultShown] = useState(false);
  const [resignedBy, setResignedBy] = useState<'w' | 'b' | null>(null);
  const [showFlag, setShowFlag] = useState(false);
  const closingTimer = useRef<number>();
  const peerColor = side === 'w' ? 'b' : 'w';
  const name = user?.displayName || t.status.guest;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => Boolean(side && !disconnected && !result && currentLocation.pathname !== nextLocation.pathname));
  useEffect(() => {
    if (!side || disconnected || result) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [side, disconnected, result]);
  useGameFocus(Boolean(side && !result && !disconnected));
  const localPlayer: GamePlayerMeta = { userId: user?.id || null, username: user?.username || '', displayName: name, avatarUrl: user?.avatarUrl || null, rating: user?.rating || 0, equippedFrame: user?.equippedFrame || null, equippedEffect: user?.equippedEffect || null, equippedAvatar: user?.equippedAvatar || null, isGuest: !user };
  const peerPlayer: GamePlayerMeta = { userId: null, username: '', displayName: peerName, avatarUrl: null, rating: 0, equippedFrame: null, equippedEffect: null, isGuest: true };
  const sync = () => {
    const game = chess.current;
    setFen(game.fen()); setHistory(game.history({ verbose: true }).map(m => ({ san: m.san, from: m.from, to: m.to })));
    if (game.isGameOver()) { finished.current = true; setResult(game.isCheckmate() ? (game.turn() === 'w' ? '0-1' : '1-0') : '½–½'); }
  };
  useEffect(() => { if (resultShown) setShowFlag(false); }, [resultShown]);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResultShown(true), 3000);
    return () => window.clearTimeout(timer);
  }, [result]);
  useEffect(() => {
    window.clearTimeout(closingTimer.current);
    if (!side || activeLocalP2P.dc?.readyState !== 'open') return;
    const onMessage = (msg: P2PMessage) => {
      if (msg.type === 'hello' && typeof msg.payload?.name === 'string') { setPeerName(msg.payload.name.slice(0, 48) || t.status.guest); return; }
      if (msg.type === 'resign' && !finished.current) { finished.current = true; setResignedBy(peerColor); setShowFlag(true); setResult(side === 'w' ? '1-0' : '0-1'); return; }
      if (msg.type !== 'move' || finished.current) return;
      if (!applyPeerMove(chess.current, peerColor, msg.payload)) { setDisconnected(true); return; }
      const move = chess.current.history({ verbose: true }).at(-1)!;
      sync(); if (soundEnabled) soundEngine.play(move.san.includes('+') || move.san.includes('#') ? 'move-check' : move.flags.includes('k') || move.flags.includes('q') ? 'castle' : move.captured ? 'capture' : 'move-opponent');
    };
    activeLocalP2P.onMessage = onMessage;
    activeLocalP2P.onDisconnected = () => setDisconnected(true);
    activeLocalP2P.onError = () => setDisconnected(true);
    activeLocalP2P.send({ type: 'hello', payload: { name } });
    return () => {
      if (activeLocalP2P.onMessage === onMessage) activeLocalP2P.onMessage = null;
      activeLocalP2P.onDisconnected = null; activeLocalP2P.onError = null;
      closingTimer.current = window.setTimeout(() => { activeLocalP2P.close(); localSession.side = null; }, 0);
    };
  }, [side, peerColor, name, soundEnabled, t.status.guest]);
  const move = (value: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => {
    if (!side || disconnected || result || chess.current.turn() !== side || activeLocalP2P.dc?.readyState !== 'open') return;
    try {
      const played = chess.current.move(value); if (!played) return;
      activeLocalP2P.send({ type: 'move', payload: { ...value, ply: chess.current.history().length } });
      sync(); if (soundEnabled) soundEngine.play(played.san.includes('+') || played.san.includes('#') ? 'move-check' : played.flags.includes('k') || played.flags.includes('q') ? 'castle' : played.captured ? 'capture' : 'move-self');
    } catch { setDisconnected(true); }
  };
  const captures = capturedPieces(history);
  const last = history[history.length - 1];
  const active = !result && !disconnected;
  const status = disconnected ? (lang === 'uz' ? 'Ulanish uzildi. Yangi lokal o‘yin boshlang.' : lang === 'ru' ? 'Соединение потеряно. Начните новую локальную игру.' : 'Connection lost. Start a new local game.') : result ? `${t.game.gameOver}: ${result}` : chess.current.turn() === side ? t.game.yourTurn : t.game.opponentTurn;
  return <div className={`mx-auto max-w-xl space-y-3 ${active ? 'focus-local-board' : ''}`}>
    <Dialog.Root open={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open && blocker.state === 'blocked') blocker.reset(); }}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[200] bg-black/70" /><Dialog.Content className="fixed left-1/2 top-1/2 z-[201] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl apk-surface p-5 shadow-2xl focus:outline-none"><Dialog.Title className="text-lg font-black">{t.game.confirmResign}</Dialog.Title><Dialog.Description className="mt-2 text-sm txt-muted">{lang === 'uz' ? 'Lokal o‘yindan chiqish taslim bo‘lish hisoblanadi. Ilovani yopganda lokal aloqa uziladi.' : lang === 'ru' ? 'Выход из локальной игры означает сдачу. При закрытии приложения соединение прервётся.' : 'Leaving the local game means resigning. Closing the app disconnects the local session.'}</Dialog.Description><div className="mt-5 flex gap-2"><button type="button" className="btn-chess-secondary flex-1 rounded-lg py-2" onClick={() => blocker.state === 'blocked' && blocker.reset()}>{t.common.cancel}</button><button type="button" className="btn-chess-primary flex-1 rounded-lg py-2" onClick={() => { if (blocker.state !== 'blocked') return; if (!result && activeLocalP2P.dc?.readyState === 'open') { activeLocalP2P.send({ type: 'resign' }); finished.current = true; } blocker.proceed(); }}>{t.game.resign}</button></div></Dialog.Content></Dialog.Portal></Dialog.Root>
    <Dialog.Root open={resultShown} onOpenChange={setResultShown}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[100] bg-black/70" /><Dialog.Content className="fixed left-1/2 top-1/2 z-[101] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl apk-surface p-5 text-center shadow-2xl focus:outline-none"><Dialog.Title className="text-xl font-black">{t.game.gameOver}</Dialog.Title><Dialog.Description className="mt-2 font-bold txt-secondary">{result}</Dialog.Description><div className="mt-4 flex gap-2"><Dialog.Close asChild><button type="button" className="btn-chess-secondary flex-1 rounded-lg py-2">{t.game.reviewBoard}</button></Dialog.Close><button type="button" className="btn-chess-primary flex-1 rounded-lg py-2" onClick={() => navigate('/play/local')}>{t.game.newGame}</button></div></Dialog.Content></Dialog.Portal></Dialog.Root>
    <div className="flex items-center justify-between"><h1 className="text-lg font-black">{lang === 'uz' ? 'Lokal o‘yin' : lang === 'ru' ? 'Локальная игра' : 'Local game'}</h1><button type="button" onClick={() => navigate('/')} className="btn-chess-secondary rounded-lg px-3 py-2 text-sm">{t.game.backHome}</button></div>
    <p role="status" className="rounded-lg apk-surface p-2 text-sm font-bold">{status}</p>
    <PlayerBar player={peerPlayer} color={peerColor} clockMs={0} untimed isTurn={chess.current.turn() === peerColor} isGameActive={active} fen={fen} pieceTheme={pieceTheme} captured={captures[peerColor]} />
    <div className="relative"><ChessBoard fen={fen} orientation={side || 'w'} interactiveSide={active ? side : null} pieceTheme={pieceTheme} boardTheme={boardTheme} showCoords={showCoords} allowPremove={false} promoteTitle={t.game.promoteTitle} onMove={move} lastMove={last} />{resignedBy && showFlag && !resultShown && <div role="status" className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-lg bg-black/55 text-center text-white"><span className="resignation-flag text-6xl" aria-hidden="true">🏳️</span><strong>{resignedBy === side ? name : peerName} {lang === 'uz' ? 'taslim bo‘ldi' : lang === 'ru' ? 'сдался' : 'resigned'}</strong><span>{resignedBy === side ? peerName : name} · {lang === 'uz' ? 'g‘alaba' : lang === 'ru' ? 'победа' : 'wins'}</span></div>}</div>
    <PlayerBar player={localPlayer} color={side || 'w'} isSelf clockMs={0} untimed isTurn={chess.current.turn() === side} isGameActive={active} fen={fen} pieceTheme={pieceTheme} captured={captures[side || 'w']} />
    {active && <button type="button" className="btn-chess-secondary rounded-lg px-4 py-2 text-sm" onClick={() => { if (!window.confirm(t.game.confirmResign)) return; activeLocalP2P.send({ type: 'resign' }); finished.current = true; setResignedBy(side); setShowFlag(true); setResult(side === 'w' ? '0-1' : '1-0'); }}>{t.game.resign}</button>}
    {result && !resultShown && <button type="button" className="btn-chess-secondary rounded-lg px-4 py-2" onClick={() => setResultShown(true)}>{t.game.gameOver}</button>}
    <div className={`${active ? 'hidden' : ''} rounded-lg apk-surface p-3 text-sm`}><strong>{t.game.moves}</strong><div className="mt-2 flex flex-wrap gap-2">{history.map((m, i) => <span key={i}>{Math.floor(i / 2) + 1}{i % 2 ? '…' : '.'} {m.san}</span>)}</div></div>
  </div>;
};
