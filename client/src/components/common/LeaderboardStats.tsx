import React from 'react';
import type { LeaderboardEntry, Language } from '../../types';

/** Score is the sorting metric, while the change is always the last rated game. */
export const LeaderboardStats: React.FC<{ entry: LeaderboardEntry; period: 'alltime' | 'weekly' | 'monthly'; lang: Language; compact?: boolean }> = ({ entry, period, lang, compact = false }) => {
  const labels = lang === 'uz' ? { score: 'Ball', last: 'Oxirgi reytingli o‘yin', games: 'o‘yin', wins: 'g‘alaba', period: 'Davr o‘zgarishi' } : lang === 'ru' ? { score: 'Баллы', last: 'Последняя рейтинговая партия', games: 'игр', wins: 'побед', period: 'Изменение за период' } : { score: 'Score', last: 'Last rated game', games: 'games', wins: 'wins', period: 'Period change' };
  const signed = (n: number) => n > 0 ? `+${n}` : String(n);
  const delta = entry.lastRatingDelta;
  return <div className={`text-[11px] font-mono leading-relaxed ${compact ? 'text-center' : 'text-right'}`}>
    <div className="font-bold txt-primary">{labels.score}: {entry.score}</div>
    <div className="txt-muted">{period === 'alltime' ? entry.gamesPlayed : entry.periodGames} {labels.games} · {period === 'alltime' ? entry.gamesWon : entry.periodWins} {labels.wins}</div>
    {period !== 'alltime' && <div className="txt-muted">{labels.period}: {signed(entry.periodDelta)}</div>}
    <div className="txt-muted">{labels.last}: <span className={delta == null || delta === 0 ? 'txt-muted' : delta > 0 ? 'text-[#81B64C]' : 'text-rose-500'}>{delta == null ? '—' : signed(delta)}</span></div>
  </div>;
};
