import React, { useEffect, useState } from 'react';
import { RESULT_DELAY_MS } from '../../utils/gameResult';
import type { Language } from '../../types';

interface Props {
  result?: string | null;
  termination?: string;
  whiteName: string;
  blackName: string;
  lang: Language;
  hidden?: boolean;
}

/** Short board-only finish effect. Never captures clicks or replays on modal close. */
export function BoardResultAnimation({ result, termination, whiteName, blackName, lang, hidden = false }: Props) {
  const valid = ['1-0', '0-1', '1/2-1/2', '½–½'].includes(result || '');
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    if (!valid) return;
    const timer = window.setTimeout(() => setExpired(true), RESULT_DELAY_MS - 100);
    return () => window.clearTimeout(timer);
  }, [result, valid]);
  if (!valid || expired || hidden) return null;
  const draw = result === '1/2-1/2' || result === '½–½';
  const winner = result === '1-0' ? whiteName : blackName;
  const loser = result === '1-0' ? blackName : whiteName;
  const resign = termination === 'resignation' && !draw;
  const tr = (uz: string, ru: string, en: string) => lang === 'uz' ? uz : lang === 'ru' ? ru : en;
  return <div role="status" className={`board-result-effect pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 overflow-hidden rounded-lg bg-black/55 p-4 text-center text-white ${draw ? 'board-result-draw' : 'board-result-win'}`}>
    <div className="board-result-rays absolute inset-0" aria-hidden="true" />
    <span className="resignation-flag relative text-6xl" aria-hidden="true">{draw ? '🤝' : resign ? '🏳️' : '🏆'}</span>
    <strong className="relative max-w-full break-words text-lg sm:text-xl">{draw ? tr('Durang', 'Ничья', 'Draw') : resign ? `${loser} ${tr('taslim bo‘ldi', 'сдался', 'resigned')}` : `${winner} · ${tr('g‘alaba', 'победа', 'wins')}`}</strong>
    {resign && <span className="relative max-w-full break-words text-sm">{winner} · {tr('g‘alaba', 'победа', 'wins')}</span>}
    <div className="absolute inset-0 overflow-hidden" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} className="board-result-spark" style={{ left: `${6 + i * 8}%`, animationDelay: `${(i % 4) * 90}ms`, '--spark-tilt': `${i % 2 ? 30 : -30}deg` } as React.CSSProperties} />)}</div>
  </div>;
}
