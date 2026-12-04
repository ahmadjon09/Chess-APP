import React from 'react';
import type { MonthlyRank as Rank } from '../../types';
import { BackgroundImage } from './BackgroundImage';
import { useSettings } from '../../context/SettingsContext';

const images = { bronze: 1, silver: 2, gold: 3, ruby: 4, diamond: 5 };
export const MonthlyRank: React.FC<{ rank?: Rank | null; large?: boolean }> = ({ rank, large }) => {
  const { lang } = useSettings();
  if (!rank || !images[rank.tier]) return null;
  const names = lang === 'uz' ? { bronze: 'Bronza', silver: 'Kumush', gold: 'Oltin', ruby: 'Yoqut', diamond: 'Olmos' } : lang === 'ru' ? { bronze: 'Бронза', silver: 'Серебро', gold: 'Золото', ruby: 'Рубин', diamond: 'Алмаз' } : { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', ruby: 'Ruby', diamond: 'Diamond' };
  return <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/10 px-1.5 py-0.5 text-xs font-bold txt-secondary" title={`${names[rank.tier]} · ${rank.points} · ${rank.season.slice(0, 7)} UTC`}><BackgroundImage src={`/ranks/normalized/image-${images[rank.tier]}.png`} className={`icon-cut ${large ? 'h-10 w-10 shrink-0' : 'h-6 w-6 shrink-0'}`} /><span>{names[rank.tier]} <span className="txt-muted">{rank.points}</span></span></span>;
};
