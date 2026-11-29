import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { useParams, useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import { ChessBoard } from '../components/chess/ChessBoard';
import { CustomSelect } from '../components/common/CustomSelect';
import { GameAnalysisBadge, useGameAnalysis } from '../components/review/GameAnalysis';
import { useSettings } from '../context/SettingsContext';
import type { PlayerPortfolioResponse } from '../types';

interface ReplayGame { id: string; pgn: string; whiteName: string; blackName: string; result: string }

const ReplayContent: React.FC<{ game: ReplayGame; analysisGameId: string | null; backPath: string }> = ({ game, analysisGameId, backPath }) => {
  const navigate = useNavigate();
  const { t, lang, pieceTheme, boardTheme, showCoords } = useSettings();
  const analysis = useGameAnalysis(analysisGameId);
  const moves = useMemo(() => {
    if (!game.pgn) return null;
    try {
      const chess = new Chess();
      chess.loadPgn(game.pgn);
      return chess.history({ verbose: true });
    } catch { return null; }
  }, [game.pgn]);
  const [ply, setPly] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  useEffect(() => { setPly(0); setPlaying(false); }, [game.id]);
  useEffect(() => {
    if (!playing || !moves) return;
    if (ply >= moves.length) { setPlaying(false); return; }
    const timer = window.setTimeout(() => setPly((p) => p + 1), 1000 / speed);
    return () => window.clearTimeout(timer);
  }, [playing, ply, moves, speed]);
  const labels = lang === 'uz' ? ['Tomosha qilish', 'O‘ynatish', 'To‘xtatish', 'Tezlik', 'O‘yin topilmadi'] : lang === 'ru' ? ['Просмотр', 'Играть', 'Пауза', 'Скорость', 'Игра не найдена'] : ['Replay', 'Play', 'Pause', 'Speed', 'Game not found'];
  if (!moves) return <div className="p-6">{labels[4]}</div>;
  const last = ply > 0 ? moves[ply - 1] : undefined;
  const annotation = analysis?.analysis?.annotations.find((item) => item.ply === ply);
  const fen = last?.after || moves[0]?.before || new Chess().fen();
  return <div className="mx-auto max-w-3xl space-y-4 p-4">
    <button type="button" className="txt-secondary" onClick={() => navigate(backPath)}>← {labels[0]}</button>
    <h1 className="text-lg font-bold">{game.whiteName} vs {game.blackName} · {game.result}</h1>
    <div className="mx-auto max-w-lg"><ChessBoard fen={fen} orientation="w" pieceTheme={pieceTheme} boardTheme={boardTheme} showCoords={showCoords} allowPremove={false} lastMove={last ? { from: last.from, to: last.to } : null} analysisMarker={last && annotation ? { square: last.to, kind: annotation.kind, symbol: annotation.symbol } : null} promoteTitle="" onMove={() => {}} /></div>
    <GameAnalysisBadge data={analysis} ply={ply} />
    <div className="space-y-3 rounded-xl apk-surface p-4">
      <input aria-label={labels[0]} className="w-full" type="range" min={0} max={moves.length} value={ply} onChange={(e) => { setPlaying(false); setPly(Number(e.target.value)); }} />
      <div className="flex items-center gap-3"><button type="button" className="btn-chess-primary rounded px-4 py-2" onClick={() => { if (ply === moves.length) setPly(0); setPlaying(!playing); }}>{playing ? labels[2] : labels[1]}</button><CustomSelect label={labels[3]} value={String(speed)} onChange={(value) => setSpeed(Number(value))} options={[0.5, 1, 2].map((n) => ({ value: String(n), label: `${n}x` }))} /><span>{ply} / {moves.length}</span></div>
      <div className="flex flex-wrap gap-1">{moves.map((move, i) => <button type="button" key={i} onClick={() => { setPlaying(false); setPly(i + 1); }} className={`rounded px-2 py-1 ${ply === i + 1 ? 'bg-[#81B64C] text-white' : 'apk-elevated'}`}>{Math.floor(i / 2) + 1}{i % 2 ? '...' : '.'} {move.san}{analysis?.analysis?.annotations.find((item) => item.ply === i + 1)?.symbol || ''}</button>)}</div>
    </div>
  </div>;
};

/** Portfolio replay includes synced offline games and survives a refresh. */
export const ReplayPage: React.FC = () => {
  const { username, gameId } = useParams<{ username: string; gameId: string }>();
  const { t } = useSettings();
  const { data, error, isLoading } = useSWR<PlayerPortfolioResponse>(username ? `/api/players/${encodeURIComponent(username)}` : null);
  const game = [...(data?.games || []), ...(data?.offlineGames || [])].find((item) => item.id === gameId);
  if (isLoading) return <div className="p-6">{t.common.loading}</div>;
  if (error || !game) return <div className="p-6">{t.common.error}</div>;
  return <ReplayContent game={game} analysisGameId={data?.games?.some((item) => item.id === gameId) ? gameId || null : null} backPath={`/players/${encodeURIComponent(username || '')}`} />;
};

/** Online replay loads the archived PGN, not the transient live socket payload. */
export const OnlineReplayPage: React.FC = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const { t } = useSettings();
  const { data, error, isLoading } = useSWR<{ game: ReplayGame }>(roomId ? `/api/games/history/${encodeURIComponent(roomId)}` : null);
  if (isLoading) return <div className="p-6">{t.common.loading}</div>;
  if (error || !data?.game) return <div className="p-6">{t.common.error}</div>;
  return <ReplayContent game={data.game} analysisGameId={roomId || null} backPath="/watch" />;
};
