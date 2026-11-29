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

export const LeaderboardPage: React.FC = () => {
  const { t, lang } = useSettings();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: ownProfile } = useSWR<{ monthlyRank?: import('../types').MonthlyRank }>(user ? (['/api/users/me/monthly-rank', user.id] as const) : null, { revalidateOnFocus: false });
  const ownRank = ownProfile?.monthlyRank || user?.monthlyRank;
  const nextThreshold = [5, 15, 30, 50].find((value) => value > (ownRank?.points || 0));
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'alltime'>('alltime');
  const [search, setSearch] = useState('');
  const { data, error, isLoading, mutate } = useSWR<{ entries: LeaderboardEntry[] }>(
    `/api/leaderboard?period=${period}`
  );
  const entries = data?.entries || [];
  const loading = isLoading && !data;

  useEffect(() => {
    if (data?.entries) {
      cacheImageAssets(data.entries.flatMap((e) => [e.avatarUrl, e.equippedAvatar?.imageUrl, e.equippedFrame?.imageUrl, e.equippedEffect?.imageUrl]));
    }
  }, [data]);

  const filtered = entries.filter(
    (e) =>
      !search.trim() ||
      e.displayName.toLowerCase().includes(search.toLowerCase()) ||
      e.username.toLowerCase().includes(search.toLowerCase())
  );

  const showPodium = !search.trim() && filtered.length >= 3;
  const podium = showPodium ? [filtered[1], filtered[0], filtered[2]] : [];
  const listEntries = showPodium ? filtered.slice(3) : filtered;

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

      <div className="rounded-xl apk-surface p-4 text-xs txt-secondary space-y-1"><div className="font-bold txt-primary">{lang === 'uz' ? 'Oylik liga · UTC' : lang === 'ru' ? 'Месячная лига · UTC' : 'Monthly league · UTC'}</div><p>{lang === 'uz' ? 'Reytingli o‘yinda g‘alaba 3, durang 1 ochko. Har oyning 1-kuni ochkolar yangilanadi.' : lang === 'ru' ? 'Рейтинговая победа — 3 очка, ничья — 1. Сброс первого числа каждого месяца.' : 'Rated wins earn 3 points, draws 1. Points reset on the first of each month.'}</p><p className="txt-muted">Bronze 0 · Silver 5 · Gold 15 · Ruby 30 · Diamond 50</p><p className="txt-muted">{lang === 'uz' ? 'Jadval haftalik 7 kun, oylik 30 kunlik reyting va faollik hisobiga asoslanadi; liga ochkolari esa kalendar oy bo‘yicha.' : lang === 'ru' ? 'Таблица учитывает рейтинг и активность за 7 или 30 дней; очки лиги — за календарный месяц.' : 'The table scores rating and activity over 7 or 30 days; league points use the calendar month.'}</p></div>
      {ownRank && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl apk-surface p-4"><div><div className="mb-2 text-xs font-bold txt-muted">{lang === 'uz' ? 'Sizning oylik ligangiz' : lang === 'ru' ? 'Ваша месячная лига' : 'Your monthly league'}</div><MonthlyRank rank={ownRank} large /></div><div className="text-right text-xs txt-secondary"><div className="font-bold">{nextThreshold ? `${ownRank.points} / ${nextThreshold}` : 'MAX'}</div><div className="mt-1 txt-muted">{lang === 'uz' ? 'Mavsum tugashi' : lang === 'ru' ? 'Конец сезона' : 'Season ends'}: {ownRank.endsAt.slice(0, 10)} UTC</div></div></div>}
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
              <div className="mt-2"><RatingBadge rating={item.rating} /></div><div className="mt-2"><MonthlyRank rank={item.monthlyRank} /></div>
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
            {listEntries.map((item) => (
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
                  />
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono font-bold text-[#81B64C]">
                    {period === 'alltime' ? `${item.gamesWon}W` : `${item.periodWins}W (${item.score})`}
                  </div>
                  <div className="text-[11px] txt-muted font-mono">
                    {period === 'alltime' ? item.gamesPlayed : item.periodGames} {t.profile.games} · {period === 'alltime' ? `${item.gamesPlayed ? Math.round(item.gamesWon / item.gamesPlayed * 100) : 0}%` : `${item.periodDelta >= 0 ? '+' : ''}${item.periodDelta}`}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
