import { FarzinBots } from '../components/admin/FarzinBots';
import { formatCoins } from '../utils/coins';
import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import { FaChessKnight } from 'react-icons/fa6';
import {
  RiGiftLine,
  RiSearchLine,
  RiSwordFill,
  RiUserAddLine,
  RiWifiLine,
  RiRobot2Fill,
} from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import useSWR from 'swr';
import { apiFetch } from '../utils/api';
import { cacheImageAssets } from '../utils/offlineDb';
import type {
  LeaderboardEntry,
  PlayerSearchResult,
  TimeControlKey,
  UserProfile,
} from '../types';
import { ChessBoard } from '../components/chess/ChessBoard';
import { ARENA_MODES } from '../arena/modes';
import { LoadingState } from '../components/common/LoadingState';
import { UserIdentity } from '../components/common/UserIdentity';

export const HomePage: React.FC = () => {
  const { t, lang, pieceTheme, boardTheme, showCoords } = useSettings();
  const { user, setUserState } = useAuth();
  const { connected, liveGames, socket, setSearchingTc } = useSocket();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [selectedTc, setSelectedTc] = useState<TimeControlKey>('5+0');
  const [claimingBonus, setClaimingBonus] = useState(false);

  // Quick Player Search when logged in
  const [playerQuery, setPlayerQuery] = useState('');
  const [debouncedPlayerQuery, setDebouncedPlayerQuery] = useState('');

  const [demoFen] = useState(() => new Chess().fen());

  const {
    data: leaderboardData,
    error: leaderboardError,
    isLoading: leaderboardLoading,
    mutate: mutateLeaderboard,
  } = useSWR<{ entries: LeaderboardEntry[] }>('/api/leaderboard?period=alltime');
  const topPlayers = leaderboardData?.entries.slice(0, 5) || [];

  const playerSearchKey =
    user && debouncedPlayerQuery.trim()
      ? `/api/players?q=${encodeURIComponent(debouncedPlayerQuery.trim())}&limit=5`
      : null;
  const {
    data: playerSearchData,
    error: playerSearchError,
    mutate: mutatePlayerSearch,
  } = useSWR<{ players: PlayerSearchResult[] }>(playerSearchKey);
  const playerHits = playerSearchData?.players || [];

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedPlayerQuery(playerQuery), 180);
    return () => window.clearTimeout(timer);
  }, [playerQuery]);

  useEffect(() => {
    if (leaderboardData?.entries) {
      cacheImageAssets(leaderboardData.entries.slice(0, 5).flatMap((p) => [p.avatarUrl, p.equippedAvatar?.imageUrl, p.equippedFrame?.imageUrl, p.equippedEffect?.imageUrl]));
    }
  }, [leaderboardData]);

  useEffect(() => {
    if (playerSearchData?.players) {
      cacheImageAssets(playerSearchData.players.flatMap((p) => [p.avatarUrl, p.equippedAvatar?.imageUrl, p.equippedFrame?.imageUrl, p.equippedEffect?.imageUrl]));
    }
  }, [playerSearchData]);

  const quickJoin = (tc: TimeControlKey) => {
    if (!socket || !connected) {
      navigate('/play/new', { state: { backgroundLocation: location } });
      return;
    }
    setSearchingTc(tc);
    socket.emit('matchmaking:join', { timeControl: tc, rated: Boolean(user) });
    navigate('/play/new', { state: { backgroundLocation: location } });
  };

  const claimDaily = async () => {
    if (!user || claimingBonus) return;
    setClaimingBonus(true);
    try {
      const res = await apiFetch<{ awarded: number; user: UserProfile }>(
        '/api/users/me/daily-bonus',
        { method: 'POST' }
      );
      setUserState(res.user);
      pushToast(`+${formatCoins(res.awarded)} ${t.status.coins}`, 'success');
    } catch {
      pushToast(t.home.dailyClaimed, 'info');
    } finally {
      setClaimingBonus(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Main Chess.com-style Two-Column Play Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Live Interactive Board */}
        <div className="lg:col-span-6 xl:col-span-6 w-full max-w-[490px] mx-auto space-y-2">
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => navigate('/watch')}
              className="flex items-center gap-2 text-xs font-bold txt-secondary hover:txt-primary"
            >
              <span className="h-2 w-2 rounded-full bg-[#81B64C]" />
              <span>{liveGames.length} {t.home.liveMatches}</span>
            </button>

          </div>

          <ChessBoard
            fen={demoFen}
            orientation="w"
            interactiveSide={null}
            pieceTheme={pieceTheme}
            boardTheme={boardTheme}
            showCoords={showCoords}
            allowPremove={false}
            promoteTitle={t.game.promoteTitle}
            onMove={() => {}}
          />
        </div>

        {/* Right: Play Hub + Logged-in Quick Player Search */}
        <div className="lg:col-span-6 xl:col-span-6 space-y-3">
          {user && (
            <div className="relative">
              <RiSearchLine className="absolute left-3.5 top-3 h-4 w-4 txt-muted" />
              <input
                type="text"
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                placeholder={t.home.searchPlayersPlaceholder}
                className="w-full rounded-xl apk-input pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
              />
              {playerHits.length > 0 && (
                <div className="absolute inset-x-0 top-12 z-30 overflow-hidden rounded-xl border border-[var(--border-strong)] apk-surface shadow-xl divide-y divide-[var(--border-hairline)]">
                  {playerHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => {
                        setPlayerQuery('');
                        navigate(`/players/${encodeURIComponent(hit.username)}`);
                      }}
                      className="w-full text-left px-3.5 py-2.5 flex items-center justify-between hover:bg-[var(--bg-elevated)] transition"
                    >
                      <UserIdentity
                        displayName={hit.displayName}
                        username={hit.username}
                        country={hit.country}
                        avatarUrl={hit.avatarUrl}
                        avatarItem={hit.equippedAvatar}
                        rating={hit.rating}
                        frame={hit.equippedFrame}
                        effect={hit.equippedEffect}
                        size="xs"
                      />
                      <span className="text-xs font-mono font-bold text-[#81B64C]">
                        {hit.isBanned ? t.admin.bannedUsers : `#${hit.rank}`}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {playerSearchError && debouncedPlayerQuery.trim() && playerHits.length === 0 && (
                <button
                  type="button"
                  onClick={() => mutatePlayerSearch()}
                  className="absolute inset-x-0 top-12 z-30 rounded-xl border border-[var(--border-strong)] apk-surface p-3 text-xs txt-muted shadow-xl"
                >
                  {t.common.error} · {t.common.retry}
                </button>
              )}
            </div>
          )}

          <div className="apk-surface rounded-xl p-4 sm:p-5 space-y-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight txt-primary">
                {t.home.heroTitle}
              </h1>
              <p className="text-xs sm:text-sm txt-muted mt-1 leading-relaxed">
                {t.home.heroSub}
              </p>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider txt-muted mb-1.5">
                {t.home.quickControls}
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {(['1+0', '3+2', '5+0', '10+0', '15+10'] as const).map((tc) => (
                  <button
                    key={tc}
                    type="button"
                    onClick={() => setSelectedTc(tc)}
                    className={`rounded-lg py-2 px-1 text-center font-mono text-xs sm:text-sm font-extrabold border transition ${
                      selectedTc === tc
                        ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                        : 'apk-elevated txt-secondary hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {tc}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => quickJoin(selectedTc)}
              className="w-full btn-chess-primary rounded-xl py-3.5 px-4 flex items-center justify-between text-left"
            >
              <div className="flex items-center gap-3">
                <RiSwordFill className="h-7 w-7 shrink-0" />
                <div>
                  <div className="text-base sm:text-lg font-black leading-tight">
                    {t.home.playOnline} ({selectedTc})
                  </div>
                  <div className="text-xs opacity-90 font-medium">{t.home.playOnlineDesc}</div>
                </div>
              </div>
              <span className="font-mono text-xs font-black bg-black/20 px-2.5 py-1 rounded">
                GO
              </span>
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/challenge/new')}
                className="btn-chess-secondary rounded-xl p-3 flex items-center gap-3 text-left"
              >
                <div className="rounded-lg bg-purple-500/15 p-2 text-purple-500 shrink-0">
                  <RiUserAddLine className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold txt-primary truncate">
                    {t.home.playFriend}
                  </div>
                  <div className="text-[11px] txt-muted truncate">{t.home.playFriendDesc}</div>
                </div>
              </button>

              <button type="button" onClick={() => navigate('/players')} className="btn-chess-secondary rounded-xl p-3 flex items-center gap-3 text-left"><div className="rounded-lg bg-amber-500/15 p-2 text-amber-500"><RiRobot2Fill className="h-5 w-5" /></div><div className="min-w-0"><div className="text-sm font-extrabold">{t.home.playBot}</div><div className="text-[11px] txt-muted">{t.home.playBotDesc}</div></div></button>
              <button type="button" onClick={() => navigate('/challenge/new?arena=1')} className="btn-chess-secondary rounded-xl p-3 flex items-center gap-3 text-left">
                <div className="rounded-lg bg-fuchsia-500/15 p-2 text-fuchsia-400"><RiSwordFill className="h-5 w-5" /></div><div className="min-w-0"><div className="text-sm font-extrabold txt-primary">{lang === 'uz' ? 'Fun Arena' : 'Fun Arena'}</div><div className="text-[11px] txt-muted">{lang === 'uz' ? '18 ta qiziqarli rejim' : lang === 'ru' ? '18 весёлых режимов' : '18 fun modes'}</div></div>
              </button>
            </div>

            {user?.canClaimDailyBonus && (
              <button
                type="button"
                disabled={claimingBonus}
                onClick={claimDaily}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-amber-400 hover:bg-amber-300 py-2.5 text-xs font-extrabold text-neutral-950 transition"
              >
                <RiGiftLine className="h-4 w-4" />
                {t.home.dailyBonus}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Fun Arena: variantlar tanlovi */}
      <section className="rounded-xl apk-surface p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-black txt-primary flex items-center gap-2">
            <span className="rounded-lg bg-fuchsia-500/15 p-1.5 text-fuchsia-400"><RiSwordFill className="h-4 w-4" /></span>
            {lang === 'uz' ? 'Fun Arena' : 'Fun Arena'}
            <span className="text-[11px] font-bold text-fuchsia-400">{lang === 'uz' ? '18 rejim' : lang === 'ru' ? '18 режимов' : '18 modes'}</span>
          </h2>
          <button type="button" onClick={() => navigate('/challenge/new?arena=1')} className="text-xs font-extrabold text-[#81B64C]">
            {lang === 'uz' ? 'Barchasi →' : lang === 'ru' ? 'Все режимы →' : 'All modes →'}
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {['manaChess', 'chess960', 'crazyhouse', 'duckChess', 'bossFight', 'portalBoard', 'lavaFloor', 'powerCards'].map((id) => {
            const m = ARENA_MODES.find((x) => x.id === id)!;
            return (
              <button key={id} type="button" onClick={() => navigate(`/challenge/new?arena=${id}`)} className="group rounded-xl apk-elevated p-2.5 text-left hover:bg-[var(--bg-hover)] transition overflow-hidden">
                {m.art && <img src={m.art} alt="" loading="lazy" className="aspect-square w-full object-cover rounded-lg mb-2 transition-transform duration-300 group-hover:scale-[1.04]" />}
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: m.accent }} />
                  <span className="text-xs font-extrabold txt-primary truncate">{m.name[lang]}</span>
                </span>
                <span className="block text-[10px] txt-muted mt-1 leading-snug">{m.desc[lang]}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Lower Standings & Recent Offline Matches */}
      <FarzinBots />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl apk-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-sm flex items-center gap-2 txt-primary">
              <FaChessKnight className="text-[#81B64C]" />
              {t.leaderboard.title}
            </h2>
            <button
              type="button"
              onClick={() => navigate('/leaderboard')}
              className="text-xs font-bold text-[#81B64C] hover:underline"
            >
              {t.nav.ranks} →
            </button>
          </div>
          {leaderboardLoading && !leaderboardData ? (
            <LoadingState label={t.common.loading} className="min-h-16 py-4 text-xs" />
          ) : leaderboardError && !leaderboardData ? (
            <button
              type="button"
              onClick={() => mutateLeaderboard()}
              className="w-full py-4 text-center text-xs txt-muted"
            >
              {t.common.error} · {t.common.retry}
            </button>
          ) : topPlayers.length === 0 ? (
            <p className="text-xs txt-muted py-4 text-center">{t.leaderboard.empty}</p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {topPlayers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => navigate(`/players/${encodeURIComponent(p.username)}`)}
                  className="w-full text-left flex items-center justify-between py-2 hover:bg-[var(--bg-elevated)]/45 rounded px-1 transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 text-center font-mono text-xs font-black text-amber-500">
                      #{p.rank}
                    </span>
                    <UserIdentity
                      displayName={p.displayName}
                      username={p.username}
                      avatarUrl={p.avatarUrl}
                      avatarItem={p.equippedAvatar}
                      rating={p.rating}
                      frame={p.equippedFrame}
                      effect={p.equippedEffect}
                      size="xs"
                    />
                  </div>
                  <span className="text-xs font-mono text-[#81B64C] font-bold">
                    {p.gamesWon}W
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>


      </div>
    </div>
  );
};
