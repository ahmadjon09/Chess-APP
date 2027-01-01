import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import useSWR from 'swr';
import { LuChevronRight, LuX, LuLockKeyhole, LuSparkles } from 'react-icons/lu';
import type { Language, MonthlyRank } from '../../types';
import { BackgroundImage } from './BackgroundImage';

const TIER_COLORS = ['from-orange-700/25 to-amber-900/10', 'from-slate-400/25 to-slate-700/10', 'from-yellow-400/25 to-amber-700/10', 'from-fuchsia-500/25 to-purple-700/10', 'from-cyan-300/25 to-blue-700/10'];
export interface LeagueTierView {
  key: string;
  points: number;
  image: number;
  colors: string;
  names: [string, string, string];
}
export const DEFAULT_LEAGUE_TIERS: LeagueTierView[] = [
  { key: 'bronze', points: 0, image: 1, colors: TIER_COLORS[0], names: ['Bronza', 'Бронза', 'Bronze'] },
  { key: 'silver', points: 5, image: 2, colors: TIER_COLORS[1], names: ['Kumush', 'Серебро', 'Silver'] },
  { key: 'gold', points: 15, image: 3, colors: TIER_COLORS[2], names: ['Oltin', 'Золото', 'Gold'] },
  { key: 'ruby', points: 30, image: 4, colors: TIER_COLORS[3], names: ['Yoqut', 'Рубин', 'Ruby'] },
  { key: 'diamond', points: 50, image: 5, colors: TIER_COLORS[4], names: ['Olmos', 'Алмаз', 'Diamond'] },
];
export interface LeagueTierConfig {
  key: string;
  points: number;
  names: { uz: string; ru: string; en: string };
}
export function tiersFromConfig(config?: LeagueTierConfig[] | null): LeagueTierView[] {
  if (!config || !config.length) return DEFAULT_LEAGUE_TIERS;
  return config.map((t, i) => ({
    key: t.key,
    points: t.points,
    image: Math.min(i + 1, 5),
    colors: TIER_COLORS[i % TIER_COLORS.length],
    names: [t.names.uz, t.names.ru, t.names.en] as [string, string, string],
  }));
}
export function leagueView(rank?: MonthlyRank, tiers: LeagueTierView[] = DEFAULT_LEAGUE_TIERS) {
  const found = rank ? tiers.findIndex((tier) => tier.key === rank.tier) : -1;
  const current = found >= 0 ? found : 0;
  const visible = rank ? tiers.slice(current) : tiers;
  const next = rank ? tiers[current + 1] : undefined;
  const previous = tiers[current].points;
  const percent = rank && next ? Math.max(0, Math.min(100, (rank.points - previous) / (next.points - previous) * 100)) : 100;
  return { current, visible, next, percent };
}
export const LeagueModal: React.FC<{ rank?: MonthlyRank; lang: Language; offline?: boolean }> = ({ rank, lang, offline }) => {
  const { data: leagueData } = useSWR<{ tiers: LeagueTierConfig[] }>('/api/leagues', { revalidateOnFocus: false });
  const tiers = tiersFromConfig(leagueData?.tiers);
  const i = lang === 'uz' ? 0 : lang === 'ru' ? 1 : 2;
  const text = lang === 'uz' ? { title: 'Oylik liga', hint: 'Liga bosqichlarini ko‘rish', you: 'Siz shu yerdasiz', next: 'Keyingi bosqich', points: 'ochko', rule: 'Reytingli g‘alaba +3 · durang +1. Har oyning 1-kuni UTC bo‘yicha yangilanadi.', end: 'Mavsum tugaydi', login: 'Ligangizni ko‘rish uchun hisobingizga kiring.', close: 'Yopish', cached: 'Saqlangan ma’lumot' } : lang === 'ru' ? { title: 'Месячная лига', hint: 'Посмотреть уровни лиги', you: 'Ваш уровень', next: 'Следующий уровень', points: 'очков', rule: 'Рейтинговая победа +3 · ничья +1. Сброс первого числа каждого месяца по UTC.', end: 'Конец сезона', login: 'Войдите, чтобы увидеть свою лигу.', close: 'Закрыть', cached: 'Сохранённые данные' } : { title: 'Monthly league', hint: 'Explore league tiers', you: 'Your current tier', next: 'Next tier', points: 'points', rule: 'Rated win +3 · draw +1. Resets on the first of each month, UTC.', end: 'Season ends', login: 'Sign in to see your league.', close: 'Close', cached: 'Cached data' };
  const { current, visible, next, percent } = leagueView(rank, tiers);
  return <Dialog.Root>
    <Dialog.Trigger asChild><button type="button" className="w-full flex items-center gap-3 rounded-2xl apk-surface p-3 text-left transition hover:bg-[var(--bg-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#81B64C]">
      <BackgroundImage src={`/ranks/normalized/image-${rank ? tiers[current].image : 1}.png`} className="icon-cut h-12 w-12 shrink-0" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-black txt-primary">{text.title}</span><span className="block text-xs txt-muted">{rank ? `${tiers[current].names[i]} · ${rank.points} ${text.points}` : text.hint}{offline ? ` · ${text.cached}` : ''}</span></span><LuChevronRight className="h-5 w-5 txt-muted" />
    </button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[100] bg-black/70" /><Dialog.Content className="fixed left-1/2 top-1/2 z-[101] flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl apk-surface shadow-2xl focus:outline-none">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] p-4"><div><Dialog.Title className="flex items-center gap-2 text-lg font-black txt-primary"><LuSparkles className="text-amber-400" />{text.title}</Dialog.Title><Dialog.Description className="mt-1 text-xs txt-muted">{text.rule}</Dialog.Description></div><Dialog.Close aria-label={text.close} className="rounded-lg p-2 txt-muted hover:bg-[var(--bg-elevated)]"><LuX className="h-5 w-5" /></Dialog.Close></div>
      <div className="space-y-3 overflow-y-auto p-4">
        {!rank && <p className="rounded-xl apk-elevated p-3 text-sm txt-muted">{text.login}</p>}
        {visible.map((tier, index) => <div key={tier.key} className={`flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-gradient-to-r ${tier.colors} p-3`}>
          <BackgroundImage src={`/ranks/normalized/image-${tier.image}.png`} className="icon-cut h-16 w-16 shrink-0" />
          <div className="min-w-0 flex-1"><div className="flex items-center gap-2 text-sm font-black txt-primary">{tier.names[i]} {rank && index > 0 && <LuLockKeyhole className="h-3.5 w-3.5 txt-muted" />}</div><div className="mt-1 text-xs txt-muted">{rank && index === 0 ? text.you : `${tier.points} ${text.points}`}</div>
          {rank && index === 0 && <div className="mt-2"><div className="h-1.5 overflow-hidden rounded-full bg-black/20"><div className="h-full rounded-full bg-[#81B64C]" style={{ width: `${percent}%` }} /></div><div className="mt-1 text-[11px] txt-secondary">{next ? `${rank.points} / ${next.points} · ${text.next}: ${next.names[i]}` : `${rank.points} ${text.points} · MAX`}</div></div>}</div>
        </div>)}
        {rank && <p className="text-center text-xs txt-muted">{text.end}: {rank.endsAt.slice(0, 10)} UTC{offline ? ` · ${text.cached}` : ''}</p>}
      </div>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
};
