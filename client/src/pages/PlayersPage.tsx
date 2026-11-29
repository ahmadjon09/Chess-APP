import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  RiArrowLeftLine,
  RiDownload2Line,
  RiSearchLine,
  RiUserSearchFill,
} from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type { PlayerPortfolioResponse, PlayerSearchResult } from '../types';
import { apiFetch } from '../utils/api';
import { cacheImageAssets } from '../utils/offlineDb';
import {
  ModeAndColorChart,
  OutcomeBreakdownChart,
  RatingTrajectoryChart,
} from '../components/charts/PortfolioCharts';
import { UserIdentity } from '../components/common/UserIdentity';

export const PlayersPage: React.FC = () => {
  const { username } = useParams<{ username?: string }>();
  const { user } = useAuth();
  const { t } = useSettings();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlayerSearchResult[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [portfolio, setPortfolio] = useState<PlayerPortfolioResponse | null>(null);
  const [loadingPortfolio, setLoadingPortfolio] = useState(false);
  const [historyTab, setHistoryTab] = useState<'online' | 'offline'>('online');

  // Search players list
  useEffect(() => {
    if (username || !user) return;
    let active = true;
    setLoadingList(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ players: PlayerSearchResult[] }>(
          `/api/players?q=${encodeURIComponent(query.trim())}&limit=30`,
          { skipAuth: true }
        );
        if (!active) return;
        const list = res.players || [];
        setResults(list);
        cacheImageAssets(
          list.flatMap((p) => [p.avatarUrl, p.equippedFrame?.imageUrl])
        );
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setLoadingList(false);
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, username, user]);

  // Load individual player portfolio
  useEffect(() => {
    if (!username) {
      setPortfolio(null);
      return;
    }
    let active = true;
    setLoadingPortfolio(true);
    apiFetch<PlayerPortfolioResponse>(`/api/players/${encodeURIComponent(username)}`, {
      skipAuth: true,
    })
      .then((res) => {
        if (!active) return;
        setPortfolio(res);
        cacheImageAssets([
          res.player.avatarUrl,
          res.player.equippedFrame?.imageUrl,
        ]);
      })
      .catch(() => {
        if (active) setPortfolio(null);
      })
      .finally(() => {
        if (active) setLoadingPortfolio(false);
      });
    return () => {
      active = false;
    };
  }, [username]);

  const downloadPgn = (pgn: string, id: string) => {
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `farzin-${id}.pgn`;
    a.click();
  };

  if (!user && !username) {
    return (
      <div className="max-w-md mx-auto rounded-xl apk-surface p-6 text-center space-y-4 my-6">
        <RiUserSearchFill className="h-10 w-10 text-[#81B64C] mx-auto" />
        <h1 className="text-xl font-black txt-primary">{t.players.title}</h1>
        <p className="text-xs txt-muted leading-relaxed">{t.players.loginPrompt}</p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/auth/login')}
            className="btn-chess-primary rounded-lg py-2.5 text-sm font-extrabold"
          >
            {t.auth.loginTitle}
          </button>
          <button
            type="button"
            onClick={() => navigate('/auth/register')}
            className="btn-chess-secondary rounded-lg py-2.5 text-sm font-bold"
          >
            {t.auth.registerTitle}
          </button>
        </div>
      </div>
    );
  }

  // Portfolio Detail View
  if (username) {
    if (loadingPortfolio) {
      return (
        <div className="rounded-xl apk-surface p-10 text-center text-sm txt-muted">
          {t.common.loading}
        </div>
      );
    }

    if (!portfolio) {
      return (
        <div className="max-w-md mx-auto rounded-xl apk-surface p-6 text-center space-y-3">
          <p className="text-sm txt-muted">{t.players.noResults}</p>
          <button
            type="button"
            onClick={() => navigate('/players')}
            className="btn-chess-secondary rounded-lg px-4 py-2 text-xs font-bold"
          >
            ← {t.players.backToSearch}
          </button>
        </div>
      );
    }

    const p = portfolio.player;
    const totalCombinedWins = p.gamesWon + (p.offlineWins || 0);

    return (
      <div className="space-y-4 max-w-4xl mx-auto">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/players')}
            className="btn-chess-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold"
          >
            <RiArrowLeftLine className="h-4 w-4" />
            {t.players.backToSearch}
          </button>

          {p.rank && (
            <span className="rounded-lg apk-surface px-3 py-1.5 text-xs font-mono font-black text-amber-500">
              {t.players.globalRank}: #{p.rank}
            </span>
          )}
        </div>

        {/* Player Identity Header + Summary KPIs */}
        <section className="rounded-xl apk-surface p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <UserIdentity
              displayName={p.displayName}
              username={p.username}
              avatarUrl={p.avatarUrl}
              rating={p.rating}
              frame={p.equippedFrame}
              effect={p.equippedEffect}
              size="lg"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/play/friend')}
                className="btn-chess-primary rounded-lg px-4 py-2.5 text-xs font-extrabold"
              >
                {t.home.playFriend}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg apk-elevated p-3">
              <div className="text-[11px] font-bold txt-muted">{t.status.rating}</div>
              <div className="font-mono text-xl font-black text-[#81B64C] mt-0.5">{p.rating}</div>
            </div>
            <div className="rounded-lg apk-elevated p-3">
              <div className="text-[11px] font-bold txt-muted">{t.players.onlineStats}</div>
              <div className="font-mono text-xl font-black txt-primary mt-0.5">
                {p.gamesPlayed}{' '}
                <span className="text-xs font-bold text-[#81B64C]">({p.gamesWon}W)</span>
              </div>
            </div>
            <div className="rounded-lg apk-elevated p-3">
              <div className="text-[11px] font-bold txt-muted">{t.players.offlineStats}</div>
              <div className="font-mono text-xl font-black txt-primary mt-0.5">
                {p.offlineGamesPlayed || 0}{' '}
                <span className="text-xs font-bold text-[#81B64C]">({p.offlineWins || 0}W)</span>
              </div>
            </div>
            <div className="rounded-lg apk-elevated p-3">
              <div className="text-[11px] font-bold txt-muted">{t.players.combinedWins}</div>
              <div className="font-mono text-xl font-black text-amber-500 mt-0.5">
                {totalCombinedWins}
              </div>
            </div>
          </div>
        </section>

        {/* Rating Chart */}
        <RatingTrajectoryChart points={portfolio.ratingHistory} />

        {/* W/D/L Breakdown & Time Control / Color Split Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <OutcomeBreakdownChart
            online={{
              games: p.gamesPlayed,
              wins: p.gamesWon,
              draws: p.gamesDrawn,
              losses: p.gamesLost,
            }}
            offline={{
              games: p.offlineGamesPlayed || 0,
              wins: p.offlineWins || 0,
              draws: p.offlineDraws || 0,
              losses: p.offlineLosses || 0,
            }}
          />
          <ModeAndColorChart breakdown={portfolio.modeBreakdown} />
        </div>

        {/* Online & Offline Game History */}
        <section className="rounded-xl apk-surface overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hairline)]">
            <h2 className="text-sm font-extrabold txt-primary">{t.profile.history}</h2>
            <div className="grid grid-cols-2 gap-1 rounded-lg apk-elevated p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setHistoryTab('online')}
                className={`rounded-md px-3 py-1 transition ${
                  historyTab === 'online' ? 'bg-[#81B64C] text-white' : 'txt-muted'
                }`}
              >
                {t.players.onlineTab} ({portfolio.games.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('offline')}
                className={`rounded-md px-3 py-1 transition ${
                  historyTab === 'offline' ? 'bg-[#81B64C] text-white' : 'txt-muted'
                }`}
              >
                {t.players.offlineTab} ({portfolio.offlineGames.length})
              </button>
            </div>
          </div>

          {historyTab === 'online' ? (
            portfolio.games.length === 0 ? (
              <p className="p-6 text-center text-xs txt-muted">{t.players.noGamesYet}</p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {portfolio.games.map((g) => {
                  const isWhite = g.whiteId === p.id;
                  const won =
                    (isWhite && g.result === '1-0') || (!isWhite && g.result === '0-1');
                  const draw = g.result === '1/2-1/2';
                  return (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold txt-primary truncate">
                          {g.whiteName} vs {g.blackName}
                        </div>
                        <div className="txt-muted font-mono mt-0.5">
                          {g.timeControl} • {g.result} ({g.termination})
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`rounded px-2 py-0.5 font-mono font-extrabold ${
                            won
                              ? 'bg-[#81B64C]/20 text-[#81B64C]'
                              : draw
                              ? 'bg-amber-500/20 text-amber-500'
                              : 'bg-rose-500/20 text-rose-500'
                          }`}
                        >
                          {won ? 'W' : draw ? 'D' : 'L'}
                        </span>
                        {g.pgn && (
                          <button
                            type="button"
                            onClick={() => downloadPgn(g.pgn, g.id)}
                            className="rounded apk-elevated p-1.5 txt-secondary hover:txt-primary"
                            title="PGN"
                          >
                            <RiDownload2Line className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : portfolio.offlineGames.length === 0 ? (
            <p className="p-6 text-center text-xs txt-muted">{t.players.noGamesYet}</p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {portfolio.offlineGames.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold txt-primary truncate">
                      {g.whiteName} vs {g.blackName}
                    </div>
                    <div className="txt-muted font-mono mt-0.5">
                      {g.mode.toUpperCase()} • {g.result} ({g.moveCount} {t.game.moves})
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`rounded px-2 py-0.5 font-mono font-extrabold ${
                        g.userOutcome === 'win'
                          ? 'bg-[#81B64C]/20 text-[#81B64C]'
                          : g.userOutcome === 'draw'
                          ? 'bg-amber-500/20 text-amber-500'
                          : 'bg-rose-500/20 text-rose-500'
                      }`}
                    >
                      {g.userOutcome === 'win' ? 'W' : g.userOutcome === 'draw' ? 'D' : 'L'}
                    </span>
                    {g.pgn && (
                      <button
                        type="button"
                        onClick={() => downloadPgn(g.pgn, g.id)}
                        className="rounded apk-elevated p-1.5 txt-secondary hover:txt-primary"
                        title="PGN"
                      >
                        <RiDownload2Line className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Player Search Directory View
  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-black flex items-center gap-2 txt-primary">
          <RiUserSearchFill className="text-[#81B64C]" />
          {t.players.title}
        </h1>
        <p className="text-xs txt-muted mt-0.5">{t.players.subtitle}</p>
      </div>

      <div className="relative">
        <RiSearchLine className="absolute left-3.5 top-3 h-4 w-4 txt-muted" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.players.searchPlaceholder}
          className="w-full rounded-xl apk-input pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
        />
      </div>

      <div className="rounded-xl apk-surface overflow-hidden">
        {loadingList ? (
          <div className="p-8 text-center text-sm txt-muted">{t.common.loading}</div>
        ) : results.length === 0 ? (
          <div className="p-8 text-center text-sm txt-muted">{t.players.noResults}</div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {results.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => navigate(`/players/${encodeURIComponent(p.username)}`)}
                className="w-full text-left flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-elevated)]/60 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 text-center font-mono text-xs font-black text-amber-500 shrink-0">
                    #{p.rank}
                  </span>
                  <UserIdentity
                    displayName={p.displayName}
                    username={p.username}
                    avatarUrl={p.avatarUrl}
                    rating={p.rating}
                    frame={p.equippedFrame}
                    effect={p.equippedEffect}
                    size="sm"
                  />
                </div>
                <div className="text-right shrink-0 text-xs font-mono">
                  <div className="font-bold text-[#81B64C]">
                    {p.gamesWon}W / {p.gamesPlayed}
                  </div>
                  {(p.offlineGamesPlayed || 0) > 0 && (
                    <div className="text-[11px] txt-muted">
                      +{p.offlineGamesPlayed} offline
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
