import { IS_CHECKERS } from '../utils/product';
import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  RiArrowLeftLine,
  RiDownload2Line,
  RiSearchLine,
  RiUserSearchFill,
} from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { apiFetch } from '../utils/api';
import type { PlayerPortfolioResponse, PlayerSearchResult } from '../types';
import useSWR from 'swr';
import { cacheImageAssets } from '../utils/offlineDb';
import { LoadingSkeleton } from '../components/common/LoadingState';
import {
  ModeAndColorChart,
  OutcomeBreakdownChart,
  RatingTrajectoryChart,
} from '../components/charts/PortfolioCharts';
import { UserIdentity } from '../components/common/UserIdentity';
import { ColorSwatch } from '../components/common/ColorSwatch';
import { RatingBadge } from '../components/common/RatingBadge';
import { BioMarkdown } from '../components/common/BioMarkdown';
import { Pagination, paginate } from '../components/common/Pagination';
import { PlayerStatsTable } from '../components/common/PlayerStatsTable';

export const PlayersPage: React.FC = () => {
  const { username } = useParams<{ username?: string }>();
  const { user } = useAuth();
  const { t, lang } = useSettings();
  const { socket, connected } = useSocket();
  const { pushToast } = useToast();
  const [inviteBusy, setInviteBusy] = useState(false);
  const { data: friendsData, mutate: mutateFriends } = useSWR<{ friends: Array<{ id: string; status: string; incoming: boolean; user: { id: string } }> }>(user && username ? '/api/friends' : null);
  useEffect(() => { if (!socket) return; const update = () => { void mutateFriends(); }; socket.on('friends:changed', update); return () => { socket.off('friends:changed', update); }; }, [socket, mutateFriends]);
  const navigate = useNavigate();
  const location = useLocation();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [showAllFriends, setShowAllFriends] = useState(false);
  useEffect(() => setShowAllFriends(false), [username]);
  const [historyTab, setHistoryTab] = useState<'online' | 'offline'>('online');
  const [searchPage, setSearchPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const playerSearchKey =
    !username && user
      ? `/api/players?q=${encodeURIComponent(debouncedQuery.trim())}&limit=30`
      : null;
  const {
    data: playersData,
    error: playersError,
    isLoading: loadingList,
    mutate: mutatePlayers,
  } = useSWR<{ players: PlayerSearchResult[] }>(playerSearchKey);
  const portfolioKey = username ? `/api/players/${encodeURIComponent(username)}` : null;
  const {
    data: portfolioData,
    error: portfolioError,
    isLoading: loadingPortfolio,
    mutate: mutatePortfolio,
  } = useSWR<PlayerPortfolioResponse>(portfolioKey);

  const results = playersData?.players || [];
  const portfolio = portfolioData || null;

  useEffect(() => {
    if (playersData?.players) {
      cacheImageAssets(playersData.players.flatMap((p) => [p.avatarUrl, p.equippedAvatar?.imageUrl, p.equippedFrame?.imageUrl, p.equippedEffect?.imageUrl]));
    }
  }, [playersData]);

  useEffect(() => {
    if (portfolioData) {
      cacheImageAssets([portfolioData.player.avatarUrl, portfolioData.player.equippedAvatar?.imageUrl, portfolioData.player.equippedFrame?.imageUrl, portfolioData.player.equippedEffect?.imageUrl, portfolioData.player.equippedBackground?.imageUrl, ...(portfolioData.friends || []).flatMap(f => [f.avatarUrl, f.equippedAvatar?.imageUrl, f.equippedFrame?.imageUrl])]);
    }
  }, [portfolioData]);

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
            onClick={() => navigate('/auth/login', { state: { backgroundLocation: location } })}
            className="btn-chess-primary rounded-lg py-2.5 text-sm font-extrabold"
          >
            {t.auth.loginTitle}
          </button>
          <button
            type="button"
            onClick={() => navigate('/auth/register', { state: { backgroundLocation: location } })}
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
    if (loadingPortfolio && !portfolio) {
      return <LoadingSkeleton count={4} />;
    }

    if (!portfolio) {
      return (
        <div className="max-w-md mx-auto rounded-xl apk-surface p-6 text-center space-y-3">
          <p className="text-sm txt-muted">
            {portfolioError ? t.common.error : t.players.noResults}
          </p>
          <div className="flex items-center justify-center gap-2">
            {portfolioError && (
              <button
                type="button"
                onClick={() => mutatePortfolio()}
                className="btn-chess-primary rounded-lg px-4 py-2 text-xs font-bold"
              >
                {t.common.retry}
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/players')}
              className="btn-chess-secondary rounded-lg px-4 py-2 text-xs font-bold"
            >
              ← {t.players.backToSearch}
            </button>
          </div>
        </div>
      );
    }

    const p = portfolio.player;
    const totalCombinedWins = p.gamesWon + (p.offlineWins || 0);

    return (
      <div className="w-full space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/players')}
            className="btn-chess-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold"
          >
            <RiArrowLeftLine className="h-4 w-4" />
            {t.players.backToSearch}
          </button>

          {Boolean(p.rank) && (
            <span className="rounded-lg apk-surface px-3 py-1.5 text-xs font-mono font-black text-amber-500">
              {t.players.globalRank}: #{p.rank}
            </span>
          )}
        </div>

        {/* Player Identity Header + Summary KPIs */}
        <section className="profile-hero rounded-xl apk-surface p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <UserIdentity
              displayName={p.displayName}
              username={p.username}
              country={p.country}
              monthlyRank={p.monthlyRank}
              avatarUrl={p.avatarUrl}
              avatarItem={p.equippedAvatar}
              rating={p.rating}
              frame={p.equippedFrame}
              effect={p.equippedEffect}
              size="profile"
              showOnline
              userId={p.id}
            />
            {user && user.id !== p.id && !p.isBanned && <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const relation = friendsData?.friends.find(friend => friend.user.id === p.id);
                const label = relation?.status === 'accepted' ? (lang === 'uz' ? 'Do‘st' : lang === 'ru' ? 'Друг' : 'Friend') : relation?.incoming ? (lang === 'uz' ? 'So‘rovni qabul qilish' : lang === 'ru' ? 'Принять запрос' : 'Accept request') : relation ? (lang === 'uz' ? 'So‘rov yuborilgan' : lang === 'ru' ? 'Запрос отправлен' : 'Request sent') : (lang === 'uz' ? 'Do‘stlikka taklif' : lang === 'ru' ? 'Добавить в друзья' : 'Add friend');
                return <button type="button" disabled={inviteBusy || !friendsData || Boolean(relation && (relation.status === 'accepted' || !relation.incoming))} className="btn-chess-secondary rounded-lg px-4 py-2.5 text-xs font-bold disabled:opacity-50" onClick={async () => { setInviteBusy(true); try { if (relation?.incoming) await apiFetch(`/api/friends/${relation.id}/accept`, { method: 'POST' }); else await apiFetch('/api/friends/request', { method: 'POST', body: JSON.stringify({ username: p.username }) }); await mutateFriends(); pushToast(lang === 'uz' ? 'Bajarildi' : lang === 'ru' ? 'Готово' : 'Done', 'success'); } catch (err: any) { pushToast(err?.message || t.common.error, 'error'); } finally { setInviteBusy(false); } }}>{label}</button>;
              })()}
              <button type="button" disabled={inviteBusy} className="btn-chess-primary rounded-lg px-4 py-2.5 text-xs font-extrabold disabled:opacity-50" onClick={() => {
                setInviteBusy(true);
                if (p.bot && !IS_CHECKERS) {
                  void apiFetch<{game:{id:string}}>(`/api/bots/${p.id}/play`,{method:'POST',body:'{}'}).then(result=>navigate(`/game/${result.game.id}`)).catch(err=>pushToast(err?.message||t.common.error,'error')).finally(()=>setInviteBusy(false));
                  return;
                }
                if (!socket || !connected) { setInviteBusy(false); pushToast(t.status.reconnecting, 'error'); return; }
                socket.timeout(5000).emit(IS_CHECKERS ? 'checkers:create' : 'challenge:player', IS_CHECKERS ? { targetUserId: p.id } : { userId: p.id, timeControl: '5+0' }, (err: Error | null, response?: { ok: boolean; reason?: string }) => {
                  setInviteBusy(false);
                  const message = err ? t.status.reconnecting : response?.ok ? (lang === 'uz' ? 'Taklif yuborildi' : lang === 'ru' ? 'Приглашение отправлено' : 'Invitation sent') : response?.reason === 'PLAYER_OFFLINE' ? (lang === 'uz' ? 'Foydalanuvchi online emas' : lang === 'ru' ? 'Игрок не в сети' : 'Player is offline') : response?.reason === 'PLAYER_BUSY' ? (lang === 'uz' ? 'O‘yinchi hozir o‘yinda' : lang === 'ru' ? 'Игрок занят' : 'Player is busy') : t.common.error;
                  pushToast(message, response?.ok ? 'success' : 'error');
                });
              }}>{lang === 'uz' ? 'O‘yinga chaqirish' : lang === 'ru' ? 'Вызвать на игру' : 'Challenge to a game'}</button>
            </div>}
          </div>
          {p.bot && <span className="inline-block rounded-lg bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-500">FARZIN BOT · {p.online ? "🟢 Online" : "Offline"} · {lang === 'uz' ? 'Reytingsiz' : lang === 'ru' ? 'Без рейтинга' : 'Unrated'}</span>}
          {p.isBanned && <div role="status" className="rounded-lg bg-rose-500/15 px-3 py-2 text-sm font-bold text-rose-500">{t.admin.bannedUsers}</div>}
          {p.bio && <BioMarkdown value={p.bio} />}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="profile-stat rounded-lg apk-elevated p-3">
              <div className="text-[11px] font-bold txt-muted">{t.status.rating}</div>
              <div className="mt-1"><RatingBadge rating={p.rating} large /></div>
            </div>
            <div className="profile-stat rounded-lg apk-elevated p-3">
              <div className="text-[11px] font-bold txt-muted">{t.players.onlineStats}</div>
              <div className="font-mono text-xl font-black txt-primary mt-0.5">
                {p.gamesPlayed}{' '}
                <span className="text-xs font-bold text-[#81B64C]">({p.gamesWon}W)</span>
              </div>
            </div>
            <div className="profile-stat rounded-lg apk-elevated p-3">
              <div className="text-[11px] font-bold txt-muted">{t.players.offlineStats}</div>
              <div className="font-mono text-xl font-black txt-primary mt-0.5">
                {p.offlineGamesPlayed || 0}{' '}
                <span className="text-xs font-bold text-[#81B64C]">({p.offlineWins || 0}W)</span>
              </div>
            </div>
            <div className="profile-stat rounded-lg apk-elevated p-3">
              <div className="text-[11px] font-bold txt-muted">{t.players.combinedWins}</div>
              <div className="font-mono text-xl font-black text-amber-500 mt-0.5">
                {totalCombinedWins}
              </div>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <section className="rounded-xl apk-surface p-4 space-y-3 lg:col-span-1">
          <h2 className="text-sm font-extrabold txt-primary">{lang === 'uz' ? 'Do‘stlar' : lang === 'ru' ? 'Друзья' : 'Friends'} ({portfolio.friendCount ?? portfolio.friends?.length ?? 0})</h2>
          {!portfolio.friends?.length ? <p className="text-xs txt-muted">{lang === 'uz' ? 'Hozircha do‘stlar yo‘q' : lang === 'ru' ? 'Пока нет друзей' : 'No friends yet'}</p> : <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-2">{(showAllFriends ? portfolio.friends : portfolio.friends.slice(0, 6)).map(friend => <button key={friend.id} type="button" onClick={() => navigate(`/players/${encodeURIComponent(friend.username)}`)} className="min-w-0 rounded-lg apk-elevated p-2 text-left hover:bg-[var(--bg-hover)]"><UserIdentity size="xs" displayName={friend.displayName} username={friend.username} avatarUrl={friend.avatarUrl} avatarItem={friend.equippedAvatar} frame={friend.equippedFrame} effect={friend.equippedEffect} rating={friend.rating} /></button>)}</div>}
          {(portfolio.friends?.length || 0) > 6 && <button type="button" onClick={() => setShowAllFriends(!showAllFriends)} className="text-xs font-bold text-[#81B64C]">{showAllFriends ? (lang === 'uz' ? 'Kamroq' : lang === 'ru' ? 'Скрыть' : 'Show less') : (lang === 'uz' ? 'Ko‘proq' : lang === 'ru' ? 'Показать ещё' : 'Show more')}</button>}
          {(portfolio.friendCount || 0) > 100 && <p className="text-xs txt-muted">{lang === 'uz' ? 'Birinchi 100 ta ko‘rsatilgan' : lang === 'ru' ? 'Показаны первые 100' : 'Showing first 100'}</p>}
        </section>
        <div className="lg:col-span-2"><RatingTrajectoryChart points={portfolio.ratingHistory} /></div>
        </div>

        <PlayerStatsTable rating={p.rating} breakdown={portfolio.modeBreakdown} history={portfolio.ratingHistory} />

        {/* Optional details preserve statistics without forcing a long mobile scroll. */}
        <details className="rounded-xl apk-surface p-4">
        <summary className="cursor-pointer text-sm font-extrabold txt-primary">{lang === 'uz' ? 'Batafsil statistika' : lang === 'ru' ? 'Подробная статистика' : 'Detailed statistics'}</summary>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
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
        </div></details>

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
                {paginate(portfolio.games, historyPage, 15).pageItems.map((g) => {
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
                          <span className="inline-flex items-center gap-1"><ColorSwatch color="w" />{g.whiteName} <span className="txt-muted">vs</span> <ColorSwatch color="b" />{g.blackName}</span>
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
                        {g.pgn && <button type="button" className="rounded apk-elevated px-2 py-1 txt-secondary" onClick={() => navigate(`/players/${encodeURIComponent(username || '')}/games/${encodeURIComponent(g.id)}/review`)}>{lang === 'uz' ? 'Tomosha qilish' : lang === 'ru' ? 'Смотреть' : 'Replay'}</button>}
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
              {paginate(portfolio.offlineGames, historyPage, 15).pageItems.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold txt-primary truncate">
                      <span className="inline-flex items-center gap-1"><ColorSwatch color="w" />{g.whiteName} <span className="txt-muted">vs</span> <ColorSwatch color="b" />{g.blackName}</span>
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
                    {g.pgn && <button type="button" className="rounded apk-elevated px-2 py-1 txt-secondary" onClick={() => navigate(`/players/${encodeURIComponent(username || '')}/games/${encodeURIComponent(g.id)}/review`)}>{lang === 'uz' ? 'Tomosha qilish' : lang === 'ru' ? 'Смотреть' : 'Replay'}</button>}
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
          {(historyTab === 'online' ? portfolio.games.length : portfolio.offlineGames.length) > 15 && (
            <div className="border-t border-[var(--border-hairline)] px-3">
              <Pagination
                page={paginate(historyTab === 'online' ? portfolio.games : portfolio.offlineGames, historyPage, 15).page}
                pageCount={paginate(historyTab === 'online' ? portfolio.games : portfolio.offlineGames, historyPage, 15).pageCount}
                onChange={setHistoryPage}
                labels={{
                  prev: lang === 'uz' ? 'Oldingi' : lang === 'ru' ? 'Назад' : 'Prev',
                  next: lang === 'uz' ? 'Keyingi' : lang === 'ru' ? 'Далее' : 'Next',
                  page: (p, total) => `${p} / ${total}`,
                }}
              />
            </div>
          )}
        </section>
      </div>
    );
  }

  // Player Search Directory View
  return (
    <div className="w-full space-y-4">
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
        {loadingList && !playersData ? (
          <div className="p-4"><LoadingSkeleton count={5} /></div>
        ) : playersError && !playersData ? (
          <button
            type="button"
            onClick={() => mutatePlayers()}
            className="w-full p-8 text-center text-sm txt-muted"
          >
            {t.common.error} · {t.common.retry}
          </button>
        ) : results.length === 0 ? (
          <div className="p-8 text-center text-sm txt-muted">{t.players.noResults}</div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {paginate(results, searchPage, 15).pageItems.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => navigate(`/players/${encodeURIComponent(p.username)}`)}
                className="w-full text-left flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-elevated)]/60 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 text-center font-mono text-xs font-black text-amber-500 shrink-0">
                    {p.isBanned || !p.rank ? '-' : `#${p.rank}`}
                  </span>
                  <UserIdentity
                    displayName={p.displayName}
                    username={p.username}
                    country={p.country}
                    monthlyRank={p.monthlyRank}
                    avatarUrl={p.avatarUrl}
                    avatarItem={p.equippedAvatar}
                    rating={p.rating}
                    frame={p.equippedFrame}
                    effect={p.equippedEffect}
                    size="sm"
                    showOnline
                    userId={p.id}
                  />
                </div>
                {p.isBanned && <span className="text-xs font-bold text-rose-500">{t.admin.bannedUsers}</span>}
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
        {results.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] px-3">
            <Pagination
              page={paginate(results, searchPage, 15).page}
              pageCount={paginate(results, searchPage, 15).pageCount}
              onChange={setSearchPage}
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
