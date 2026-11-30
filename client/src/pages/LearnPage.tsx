import React, { useState } from 'react';
import { Chess } from 'chess.js';
import { useSettings } from '../context/SettingsContext';
import { ChessBoard } from '../components/chess/ChessBoard';
import { lessons } from '../learn/lessons';

export const LearnPage: React.FC = () => {
  const { lang, t, pieceTheme, boardTheme, showCoords } = useSettings();
  const [index, setIndex] = useState(0);
  const [game, setGame] = useState(() => new Chess(lessons[0].fen));
  const [last, setLast] = useState<{ from: string; to: string } | null>(null);
  const [completed, setCompleted] = useState(false);
  const lesson = lessons[index];
  const title = lang === 'uz' ? 'Shaxmatni o‘rganing' : lang === 'ru' ? 'Учимся играть в шахматы' : 'Learn chess';
  const choose = (i: number) => { setIndex(i); setGame(lessons[i].fen === 'start' ? new Chess() : new Chess(lessons[i].fen)); setLast(null); setCompleted(false); };
  const move = ({ from, to, promotion }: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => {
    try {
      const next = new Chess(); next.loadPgn(game.pgn());
      // PGN normally includes a FEN header for setup positions; keep a fallback for empty history.
      if (!game.history().length) next.load(game.fen());
      const played = next.move({ from, to, promotion }); if (!played) return;
      setGame(next); setLast({ from, to });
      if (lesson.goal?.from === from && lesson.goal.to === to) setCompleted(true);
    } catch { /* board already restricts input to legal moves */ }
  };
  const status = game.isCheckmate() ? (lang === 'uz' ? 'Mot!' : lang === 'ru' ? 'Мат!' : 'Checkmate!') : game.isStalemate() ? (lang === 'uz' ? 'Pat — durang' : lang === 'ru' ? 'Пат — ничья' : 'Stalemate — draw') : game.isCheck() ? (lang === 'uz' ? 'Shoh!' : lang === 'ru' ? 'Шах!' : 'Check!') : game.turn() === 'w' ? (lang === 'uz' ? 'Oqning navbati' : lang === 'ru' ? 'Ход белых' : 'White to move') : (lang === 'uz' ? 'Qoraning navbati' : lang === 'ru' ? 'Ход чёрных' : 'Black to move');
  return <div className="space-y-4"><div><h1 className="text-2xl font-black txt-primary">{title}</h1><p className="mt-1 text-sm txt-muted">{lang === 'uz' ? 'Donani tanlang — mumkin bo‘lgan yurishlar taxtada ko‘rinadi.' : lang === 'ru' ? 'Выберите фигуру — доступные ходы появятся на доске.' : 'Select a piece to see its legal moves on the board.'}</p></div>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(220px,320px)]"><div className="mx-auto w-full max-w-xl space-y-3"><div role="status" className="rounded-lg apk-surface p-3 text-sm font-bold">{completed ? (lang === 'uz' ? 'Ajoyib! Mashq bajarildi.' : lang === 'ru' ? 'Отлично! Упражнение выполнено.' : 'Great! Exercise completed.') : status}</div><ChessBoard fen={game.fen()} orientation="w" interactiveSide={game.isCheckmate() || game.isStalemate() ? null : 'both'} pieceTheme={pieceTheme} boardTheme={boardTheme} showCoords={showCoords} allowPremove={false} lastMove={last} promoteTitle={t.game.promoteTitle} onMove={move} /><div className="flex gap-2"><button type="button" className="btn-chess-secondary rounded-lg px-4 py-2 text-sm" onClick={() => choose(index)}>{lang === 'uz' ? 'Qayta boshlash' : lang === 'ru' ? 'Начать заново' : 'Reset'}</button>{index < lessons.length - 1 && <button type="button" className="btn-chess-primary rounded-lg px-4 py-2 text-sm" onClick={() => choose(index + 1)}>{lang === 'uz' ? 'Keyingi dars' : lang === 'ru' ? 'Следующий урок' : 'Next lesson'}</button>}</div></div>
      <div className="space-y-3"><section className="rounded-xl apk-surface p-4"><h2 className="font-black">{lesson.title[lang]}</h2><p className="mt-2 text-sm leading-relaxed txt-secondary">{lesson.explanation[lang]}</p></section><nav aria-label={title} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">{lessons.map((item, i) => <button key={item.id} type="button" aria-current={i === index ? 'step' : undefined} onClick={() => choose(i)} className={`rounded-lg px-3 py-2 text-left text-sm font-bold ${i === index ? 'bg-[#81B64C] text-white' : 'apk-surface txt-primary'}`}>{i + 1}. {item.title[lang]}</button>)}</nav></div></div>
  </div>;
};
