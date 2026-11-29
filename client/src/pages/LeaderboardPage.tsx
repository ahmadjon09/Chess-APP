import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RiSearchLine, RiTrophyFill } from 'react-icons/ri';
import { useSettings } from '../context/SettingsContext';
import type { LeaderboardEntry } from '../types';
import useSWR from 'swr';
import { cacheImageAssets } from '../utils/offlineDb';
import { LoadingSkeleton } from '../components/common/LoadingState';
import { UserIdentity } from '../components/common/UserIdentity';

export const LeaderboardPage: React.FC = () => {
  const { t } = useSettings();
  const navigate = useNavigate();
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black flex items-center gap-2 txt-primary">
            <RiTrophyFill className="text-amber-500" />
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
        <div className="grid grid-cols-3 items-end gap-2 pt-4" aria-label="Top 3">
          {podium.map((item, index) => (
            <button key={item.id} type="button" onClick={() => navigate(`/players/${encodeURIComponent(item.username)}`)}
              className={`podium-entry min-w-0 rounded-t-xl apk-surface p-2 sm:p-4 text-center hover:bg-[var(--bg-elevated)] ${index === 1 ? 'pt-6 border-amber-500/50' : ''}`}>
              <div className="text-2xl" aria-hidden="true">{index === 1 ? '🥇' : index === 0 ? '🥈' : '🥉'}</div>
              <div className="mt-2 flex justify-center"><UserIdentity displayName={item.displayName} avatarUrl={item.avatarUrl} avatarItem={item.equippedAvatar} frame={item.equippedFrame} effect={item.equippedEffect} size="sm" showRating={false} /></div>
              <div className="mt-2 truncate text-xs font-bold txt-primary">{item.displayName}</div>
              <div className="font-mono text-sm font-black text-[#81B64C]">{Math.round(item.rating)}</div>
              <div className="mt-1 text-xs txt-muted">#{item.rank}</div>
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
                className="leaderboard-entry w-full text-left flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-elevated)]/60 transition"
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
                    {item.gamesPlayed} {t.profile.games}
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
