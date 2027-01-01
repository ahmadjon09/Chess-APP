import React from 'react';
import type { MonthlyRank as Rank } from '../../types';
import { BackgroundImage } from './BackgroundImage';
import { useSettings } from '../../context/SettingsContext';
import useSWR from 'swr';

const BUILTIN_NAMES: Record<string, { uz: string; ru: string; en: string }> = {
  bronze: { uz: 'Bronza', ru: 'Бронза', en: 'Bronze' },
  silver: { uz: 'Kumush', ru: 'Серебро', en: 'Silver' },
  gold: { uz: 'Oltin', ru: 'Золото', en: 'Gold' },
  ruby: { uz: 'Yoqut', ru: 'Рубин', en: 'Ruby' },
  diamond: { uz: 'Olmos', ru: 'Алмаз', en: 'Diamond' },
};
export const MonthlyRank: React.FC<{ rank?: Rank | null; large?: boolean }> = ({ rank, large }) => {
  const { lang } = useSettings();
  const { data: leagueData } = useSWR<{ tiers: { key: string; names: { uz: string; ru: string; en: string } }[] }>('/api/leagues', { revalidateOnFocus: false });
  if (!rank) return null;
  const configured = leagueData?.tiers?.find((t) => t.key === rank.tier);
  const builtin = BUILTIN_NAMES[rank.tier];
  const name = configured ? configured.names[lang] : builtin ? builtin[lang] : rank.tier;
  const imageIdx = configured ? Math.min(leagueData!.tiers.findIndex((t) => t.key === rank.tier) + 1, 5) : ({ bronze: 1, silver: 2, gold: 3, ruby: 4, diamond: 5 } as Record<string, number>)[rank.tier] || 1;
  return <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/10 px-1.5 py-0.5 text-xs font-bold txt-secondary" title={`${name} · ${rank.points} · ${rank.season.slice(0, 7)} UTC`}><BackgroundImage src={`/ranks/normalized/image-${imageIdx}.png`} className={`icon-cut ${large ? 'h-10 w-10 shrink-0' : 'h-6 w-6 shrink-0'}`} /><span>{name} <span className="txt-muted">{rank.points}</span></span></span>;
};
