import React, { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { ChessBoard } from '../components/chess/ChessBoard';
import { PlayerBar } from '../components/chess/PlayerBar';
import { activeLocalP2P, type P2PMessage } from '../utils/p2pWebRtc';
import { localSession } from '../utils/localSession';
import { capturedPieces } from '../utils/capturedPieces';
import { applyPeerMove } from '../utils/localMove';
import { soundEngine } from '../utils/sound';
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
  const closingTimer = useRef<number>();
  const peerColor = side === 'w' ? 'b' : 'w';
  const name = user?.displayName || t.status.guest;
  const localPlayer: GamePlayerMeta = { userId: user?.id || null, username: user?.username || '', displayName: name, avatarUrl: user?.avatarUrl || null, rating: user?.rating || 0, equippedFrame: user?.equippedFrame || null, equippedEffect: user?.equippedEffect || null, equippedAvatar: user?.equippedAvatar || null, isGuest: !user };
  const peerPlayer: GamePlayerMeta = { userId: null, username: '', displayName: peerName, avatarUrl: null, rating: 0, equippedFrame: null, equippedEffect: null, isGuest: true };
  const sync = () => {
    const game = chess.current;
    setFen(game.fen()); setHistory(game.history({ verbose: true }).map(m => ({ san: m.san, from: m.from, to: m.to })));
    if (game.isGameOver()) { finished.current = true; setResult(game.isCheckmate() ? (game.turn() === 'w' ? '0-1' : '1-0') : '½–½'); }
  };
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
      if (msg.type === 'resign' && !finished.current) { finished.current = true; setResult(side === 'w' ? '1-0' : '0-1'); return; }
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
  return <div className="mx-auto max-w-xl space-y-3"><div className="flex items-center justify-between"><h1 className="text-lg font-black">{lang === 'uz' ? 'Lokal o‘yin' : lang === 'ru' ? 'Локальная игра' : 'Local game'}</h1><button type="button" onClick={() => navigate('/')} className="btn-chess-secondary rounded-lg px-3 py-2 text-sm">{t.game.backHome}</button></div>
    <p role="status" className="rounded-lg apk-surface p-2 text-sm font-bold">{status}</p>
    <PlayerBar player={peerPlayer} color={peerColor} clockMs={0} untimed isTurn={chess.current.turn() === peerColor} isGameActive={active} fen={fen} pieceTheme={pieceTheme} captured={captures[peerColor]} />
    <ChessBoard fen={fen} orientation={side || 'w'} interactiveSide={active ? side : null} pieceTheme={pieceTheme} boardTheme={boardTheme} showCoords={showCoords} allowPremove={false} promoteTitle={t.game.promoteTitle} onMove={move} lastMove={last} />
    <PlayerBar player={localPlayer} color={side || 'w'} isSelf clockMs={0} untimed isTurn={chess.current.turn() === side} isGameActive={active} fen={fen} pieceTheme={pieceTheme} captured={captures[side || 'w']} />
    {active && <button type="button" className="btn-chess-secondary rounded-lg px-4 py-2 text-sm" onClick={() => { if (!window.confirm(t.game.confirmResign)) return; activeLocalP2P.send({ type: 'resign' }); finished.current = true; setResult(side === 'w' ? '0-1' : '1-0'); }}>{t.game.resign}</button>}
    {resultShown && <div className="rounded-lg apk-surface p-4"><p className="font-bold">{t.game.gameOver}: {result}</p><button type="button" className="btn-chess-primary mt-3 rounded-lg px-4 py-2" onClick={() => navigate('/play/local')}>{t.game.newGame}</button></div>}
    <div className="rounded-lg apk-surface p-3 text-sm"><strong>{t.game.moves}</strong><div className="mt-2 flex flex-wrap gap-2">{history.map((m, i) => <span key={i}>{Math.floor(i / 2) + 1}{i % 2 ? '…' : '.'} {m.san}</span>)}</div></div>
  </div>;
};
