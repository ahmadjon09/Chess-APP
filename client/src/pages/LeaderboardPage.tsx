import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RiSearchLine } from 'react-icons/ri';
import { LuTrophy, LuMedal } from 'react-icons/lu';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type { LeaderboardEntry } from '../types';
import useSWR from 'swr';
import { cacheImageAssets } from '../utils/offlineDb';
import { LoadingSkeleton } from '../components/common/LoadingState';
import { UserIdentity, AvatarWithFrame, UsernameStyled } from '../components/common/UserIdentity';
import { RatingBadge } from '../components/common/RatingBadge';
import { MonthlyRank } from '../components/common/MonthlyRank';
import { LeagueModal } from '../components/common/LeagueModal';
import { LeaderboardStats } from '../components/common/LeaderboardStats';
import { Pagination, paginate } from '../components/common/Pagination';

export const LeaderboardPage: React.FC = () => {
  const { t, lang, isOnline } = useSettings();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: ownProfile } = useSWR<{ monthlyRank?: import('../types').MonthlyRank }>(user ? (['/api/users/me/monthly-rank', user.id] as const) : null, { revalidateOnFocus: false });
  const ownRank = ownProfile?.monthlyRank || user?.monthlyRank;
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'alltime'>('alltime');
  const [search, setSearch] = useState('');
  const [fallbacks, setFallbacks] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const stale = (event: Event) => { const path = String((event as CustomEvent).detail); if (path.startsWith('/api/leaderboard')) setFallbacks((old) => ({ ...old, [path]: true })); };
    const fresh = (event: Event) => { const path = String((event as CustomEvent).detail); if (path.startsWith('/api/leaderboard')) setFallbacks((old) => old[path] ? { ...old, [path]: false } : old); };
    window.addEventListener('farzin:cached-snapshot', stale); window.addEventListener('farzin:fresh-snapshot', fresh);
    return () => { window.removeEventListener('farzin:cached-snapshot', stale); window.removeEventListener('farzin:fresh-snapshot', fresh); };
  }, []);
  const networkFallback = Boolean(fallbacks[`/api/leaderboard?period=${period}`]);
  // Warm every period while online, so switching tabs also works offline.
  const weekly = useSWR<{ entries: LeaderboardEntry[] }>('/api/leaderboard?period=weekly');
  const monthly = useSWR<{ entries: LeaderboardEntry[] }>('/api/leaderboard?period=monthly');
  const alltime = useSWR<{ entries: LeaderboardEntry[] }>('/api/leaderboard?period=alltime');
  const { data, error, isLoading, mutate } = { weekly, monthly, alltime }[period];
  const entries = data?.entries || [];
  const loading = isLoading && !data;

  useEffect(() => {
    const allEntries = [weekly.data, monthly.data, alltime.data].flatMap((result) => result?.entries || []);
    if (allEntries.length) void cacheImageAssets(allEntries.flatMap((entry) => [entry.avatarUrl, entry.equippedAvatar?.imageUrl, entry.equippedFrame?.imageUrl, entry.equippedEffect?.imageUrl]));
  }, [weekly.data, monthly.data, alltime.data]);

  const filtered = entries.filter(
    (e) =>
      !search.trim() ||
      e.displayName.toLowerCase().includes(search.toLowerCase()) ||
      e.username.toLowerCase().includes(search.toLowerCase())
  );

  const showPodium = !search.trim() && filtered.length >= 3;
  const podium = showPodium ? [filtered[1], filtered[0], filtered[2]] : [];
  const listEntries = showPodium ? filtered.slice(3) : filtered;
  const [page, setPage] = React.useState(1);
  const { pageItems, pageCount, page: safePage } = paginate(listEntries, page, 20);

  return (
    <div className="space-y-4">
      <div className="leaderboard-hero rounded-2xl apk-surface p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl tracking-tight font-black flex items-center gap-2 txt-primary">
            <LuTrophy className="text-amber-500" />
            {t.leaderboard.title}
          </h1>
          <p className="text-xs txt-muted mt-0.5">{t.leaderboard.subtitle}</p>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-lg apk-surface p-1">
          {(['weekly', 'monthly', 'alltime'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`rounded-md px-3 py-1.5 text-xs font-extrabold transition ${
                period === p ? 'bg-[#81B64C] text-white' : 'txt-muted hover:txt-primary'
              }`}
            >
              {t.leaderboard[p]}
            </button>
          ))}
        </div>
      </div>

      {(!isOnline || networkFallback) && <div role="status" className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-500">{lang === 'uz' ? 'Internet yo‘q: avval saqlangan ma’lumot ko‘rsatilmoqda, u eskirgan bo‘lishi mumkin.' : lang === 'ru' ? 'Нет сети: показаны сохранённые данные, они могут устареть.' : 'Offline: showing saved data, which may be out of date.'}</div>}
      <LeagueModal rank={ownRank} lang={lang} offline={!isOnline || networkFallback} />
      <div className="relative">
        <RiSearchLine className="absolute left-3.5 top-3 h-4 w-4 txt-muted" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.leaderboard.player}
          className="w-full rounded-lg apk-input pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
        />
      </div>

      {showPodium && (
        <div className="grid grid-cols-3 items-end gap-2 sm:gap-4 pt-3" aria-label="Top 3">
          {podium.map((item, index) => (
            <button key={item.id} type="button" onClick={() => navigate(`/players/${encodeURIComponent(item.username)}`)}
              className={`leaderboard-podium podium-entry min-w-0 rounded-2xl p-3 sm:p-5 text-center transition hover:-translate-y-1 ${index === 1 ? 'first pb-6 sm:pb-8' : ''}`}>
              <div className={`mx-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-black ${index === 1 ? 'bg-amber-500/20 text-amber-500' : 'apk-elevated txt-secondary'}`}><LuMedal aria-hidden="true" /> #{item.rank}</div>
              <div className="mt-3 flex justify-center"><AvatarWithFrame avatarUrl={item.avatarUrl} avatarItem={item.equippedAvatar} frame={item.equippedFrame} displayName={item.displayName} size={index === 1 ? 'md' : 'sm'} /></div>
              <div className="mt-3 min-w-0 truncate text-xs sm:text-sm"><UsernameStyled displayName={item.displayName} effect={item.equippedEffect} /></div>
              <div className="mt-2"><RatingBadge rating={item.rating} /></div><div className="mt-2"><MonthlyRank rank={item.monthlyRank} /></div><div className="mt-2"><LeaderboardStats entry={item} period={period} lang={lang} compact /></div>
            </button>
          ))}
        </div>
      )}
      <div className="rounded-xl apk-surface overflow-hidden">
        {loading ? (
          <div className="p-4"><LoadingSkeleton count={5} /></div>
        ) : error && !data ? (
          <button type="button" onClick={() => mutate()} className="w-full p-8 text-center text-sm txt-muted hover:txt-primary">
            {t.common.error} · {t.common.retry}
          </button>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm txt-muted">{t.leaderboard.empty}</div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {pageItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(`/players/${encodeURIComponent(item.username)}`)}
                className="leaderboard-entry leaderboard-row w-full text-left flex items-center justify-between gap-3 px-4 py-3.5 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 text-center font-mono text-sm font-black ${
                      item.rank === 1
                        ? 'text-amber-500'
                        : item.rank === 2
                        ? 'txt-secondary'
                        : item.rank === 3
                        ? 'text-amber-700'
                        : 'txt-muted'
                    }`}
                  >
                    #{item.rank}
                  </span>
                  <UserIdentity
                    displayName={item.displayName}
                    username={item.username}
                    avatarUrl={item.avatarUrl}
                    avatarItem={item.equippedAvatar}
                    rating={item.rating}
                    monthlyRank={item.monthlyRank}
                    frame={item.equippedFrame}
                    effect={item.equippedEffect}
                    size="sm"
                    showOnline
                    userId={item.id}
                  />
                </div>
                <div className="shrink-0 max-w-[48%]"><LeaderboardStats entry={item} period={period} lang={lang} /></div>
              </button>
            ))}
          </div>
        )}
        {!loading && !error && pageCount > 1 && (
          <div className="border-t border-[var(--border-hairline)] px-3">
            <Pagination
              page={safePage}
              pageCount={pageCount}
              onChange={setPage}
              labels={{
                prev: lang === 'uz' ? 'Oldingi' : lang === 'ru' ? 'Назад' : 'Prev',
                next: lang === 'uz' ? 'Keyingi' : lang === 'ru' ? 'Далее' : 'Next',
                page: (p, total) => `${p} / ${total}`,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
