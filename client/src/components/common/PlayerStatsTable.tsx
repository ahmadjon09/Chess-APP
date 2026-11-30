import React, { useMemo } from 'react';
import { LuZap, LuTimer, LuSun, LuCloudSun } from 'react-icons/lu';
import { useSettings } from '../../context/SettingsContext';
import type { ModeBreakdown, RatingHistoryPoint } from '../../types';

interface StatsRow {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
  rating: number | null;
  change: number | null;
  games: number;
  stronger: number | null;
}

const EMPTY: ModeBreakdown = {
  bullet: { games: 0, wins: 0, draws: 0, losses: 0 },
  blitz: { games: 0, wins: 0, draws: 0, losses: 0 },
  rapid: { games: 0, wins: 0, draws: 0, losses: 0 },
  asWhite: { games: 0, wins: 0, draws: 0, losses: 0 },
  asBlack: { games: 0, wins: 0, draws: 0, losses: 0 },
  offlineBot: { games: 0, wins: 0 },
  offlineLocal: { games: 0, wins: 0 },
};

function tcBucket(tc: string): 'bullet' | 'blitz' | 'rapid' | null {
  if (tc === '1+0' || tc === '1+0') return 'bullet';
  if (tc === '3+2' || tc === '5+0') return 'blitz';
  if (!tc) return null;
  return 'rapid';
}

/**
 * Chess.com-style statistics table: one row per time control with rating,
 * rating change, game count and the share of games vs stronger opponents.
 */
export const PlayerStatsTable: React.FC<{
  rating: number;
  breakdown?: ModeBreakdown;
  history?: RatingHistoryPoint[];
}> = ({ rating, breakdown, history }) => {
  const { t, lang } = useSettings();

  const rows = useMemo<StatsRow[]>(() => {
    const b = breakdown || EMPTY;
    const hist = (history || []).filter((p) => p.gameId !== 'start' && p.gameId !== 'baseline');
    const make = (
      key: string,
      label: string,
      icon: React.ComponentType<{ className?: string }>,
      iconClass: string,
      bucket: keyof Pick<ModeBreakdown, 'bullet' | 'blitz' | 'rapid'> | null,
      tc: (tc: string) => boolean
    ): StatsRow => {
      const games = bucket ? b[bucket].games : 0;
      const mine = hist.filter((p) => tc(p.timeControl));
      const change = mine.length ? mine.reduce((sum, p) => sum + (p.delta || 0), 0) : null;
      const vsStronger = mine.filter(
        (p) => p.opponentRating != null && p.myRatingBefore != null && p.opponentRating > p.myRatingBefore
      ).length;
      const stronger = mine.length ? Math.round((vsStronger / mine.length) * 1000) / 10 : null;
      return {
        key,
        label,
        icon,
        iconClass,
        // Only one global rating exists; show it on rows that actually have games.
        rating: games > 0 ? rating : null,
        change: games > 0 ? change : null,
        games,
        stronger: games > 0 ? stronger : null,
      };
    };
    return [
      make('rapid', t.stats.rapid, LuTimer, 'text-emerald-500', 'rapid', (tc) => tcBucket(tc) === 'rapid'),
      make('blitz', t.stats.blitz, LuZap, 'text-amber-400', 'blitz', (tc) => tcBucket(tc) === 'blitz'),
      make('bullet', t.stats.bullet, LuSun, 'text-orange-500', 'bullet', (tc) => tcBucket(tc) === 'bullet'),
      make('correspondence', t.stats.correspondence, LuCloudSun, 'text-sky-400', null, () => false),
    ];
  }, [breakdown, history, rating, t]);

  const head = lang === 'uz'
    ? { variant: t.stats.variant, rating: t.stats.rating, change: t.stats.change, games: t.stats.games, stronger: t.stats.stronger }
    : lang === 'ru'
    ? { variant: t.stats.variant, rating: t.stats.rating, change: t.stats.change, games: t.stats.games, stronger: t.stats.stronger }
    : { variant: t.stats.variant, rating: t.stats.rating, change: t.stats.change, games: t.stats.games, stronger: t.stats.stronger };

  return (
    <section className="rounded-xl apk-surface overflow-hidden" aria-label={t.stats.title}>
      <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
        <h2 className="text-sm font-extrabold txt-primary">{t.stats.title}</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="txt-muted border-b border-[var(--border-hairline)]">
              <th className="text-left font-bold px-4 py-2.5">{head.variant}</th>
              <th className="text-right font-bold px-3 py-2.5">{head.rating}</th>
              <th className="text-right font-bold px-3 py-2.5">{head.change}</th>
              <th className="text-right font-bold px-3 py-2.5">{head.games}</th>
              <th className="text-right font-bold px-4 py-2.5">{head.stronger}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const Icon = row.icon;
              return (
                <tr key={row.key} className="border-b border-[var(--border-hairline)]/60 last:border-0 hover:bg-[var(--bg-hover)]/40 transition">
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2 font-bold txt-primary">
                      <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full apk-elevated ${row.iconClass}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      {row.label}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-bold txt-primary">{row.rating ?? '-'}</td>
                  <td className={`px-3 py-3 text-right font-mono font-bold ${row.change == null ? 'txt-muted' : row.change > 0 ? 'text-[#81B64C]' : row.change < 0 ? 'text-rose-500' : 'txt-muted'}`}>
                    {row.change == null ? '-' : row.change > 0 ? `+${row.change}` : String(row.change)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono txt-secondary">{row.games || '-'}</td>
                  <td className="px-4 py-3 text-right font-mono txt-secondary">{row.stronger == null ? '-' : `${row.stronger}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
