import { BioPreview } from '../components/common/BioPreview';
import { CoinAmount } from '../components/common/CoinAmount';
import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FaCoins } from 'react-icons/fa6';
import {
  RiCameraLine,
  RiDownload2Line,
  RiEditLine,
  RiArrowLeftLine,
  RiLogoutBoxRLine,
  RiShieldKeyholeLine,
  RiStore2Fill,
} from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { apiFetch } from '../utils/api';
import useSWR from 'swr';
import { LoadingSkeleton } from '../components/common/LoadingState';
import type { ModeBreakdown, RatingHistoryPoint, UserProfile } from '../types';
import {
  ModeAndColorChart,
  OutcomeBreakdownChart,
  RatingTrajectoryChart,
} from '../components/charts/PortfolioCharts';
import { UserIdentity } from '../components/common/UserIdentity';
import { ColorSwatch } from '../components/common/ColorSwatch';
import { RatingBadge } from '../components/common/RatingBadge';
import { LoginQrScanner } from '../components/common/LoginQrScanner';
import { CountrySelect } from '../components/common/CountrySelect';
import { UsernameFeedback } from '../components/common/UsernameFeedback';
import { BioMarkdown } from '../components/common/BioMarkdown';
import { Pagination, paginate } from '../components/common/Pagination';
import { PlayerStatsTable } from '../components/common/PlayerStatsTable';

const EMPTY_BREAKDOWN: ModeBreakdown = {
  bullet: { games: 0, wins: 0, draws: 0, losses: 0 },
  blitz: { games: 0, wins: 0, draws: 0, losses: 0 },
  rapid: { games: 0, wins: 0, draws: 0, losses: 0 },
  asWhite: { games: 0, wins: 0, draws: 0, losses: 0 },
  asBlack: { games: 0, wins: 0, draws: 0, losses: 0 },
  offlineBot: { games: 0, wins: 0 },
  offlineLocal: { games: 0, wins: 0 },
};

export const ProfilePage: React.FC = () => {
  const {
    user,
    setUserState,
    applySession,
    logout,
  } = useAuth();
  const { t, lang, isOnline } = useSettings();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [country, setCountry] = useState(user?.country || '');
  const [saving, setSaving] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);

  const { data: rankData } = useSWR<{ monthlyRank?: import('../types').MonthlyRank }>(user && isOnline ? (['/api/users/me/monthly-rank', user.id] as const) : null);
  const profileGamesKey = user && isOnline ? (['/api/users/me/games', user.id] as const) : null;
  const {
    data: profileGames,
    error: profileGamesError,
    isLoading: profileGamesLoading,
    mutate: mutateProfileGames,
  } = useSWR<{
    games: any[];
    ratingHistory: RatingHistoryPoint[];
    modeBreakdown: ModeBreakdown;
  }>(profileGamesKey);
  const recentGames = profileGames?.games || [];
  const ratingHistory = profileGames?.ratingHistory || [];
  const modeBreakdown = profileGames?.modeBreakdown || EMPTY_BREAKDOWN;

  useEffect(() => {
    setUsername(user?.username || '');
    setEmail(user?.email || '');
    setDisplayName(user?.displayName || '');
    setBio(user?.bio || '');
    setCountry(user?.country || '');
  }, [user?.username, user?.email, user?.displayName, user?.bio, user?.country]);

  // Offline rejimlar olib tashlandi — faqat onlayn tarix.
  const mergedBreakdown: ModeBreakdown = modeBreakdown;

  if (!user) {
    return (
      <div className="max-w-md mx-auto rounded-xl apk-surface p-6 text-center space-y-4 my-6">
        <h1 className="text-xl font-black txt-primary">{t.profile.title}</h1>
        <p className="text-xs txt-muted leading-relaxed">{t.profile.signInPrompt}</p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/auth/login', { state: { backgroundLocation: location } })}
            className="btn-chess-primary rounded-lg py-3 text-sm font-extrabold"
          >
            {t.auth.loginTitle}
          </button>
          <button
            type="button"
            onClick={() => navigate('/auth/register', { state: { backgroundLocation: location } })}
            className="btn-chess-secondary rounded-lg py-3 text-sm font-bold"
          >
            {t.auth.registerTitle}
          </button>
        </div>
      </div>
    );
  }

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          ...(username.trim() !== user.username ? { username: username.trim() } : {}),
          email: email.trim(),
          displayName: displayName.trim(),
          ...(bio !== (user.bio || '') ? { bio: bio.trim() } : {}),
          preferredLang: lang,
          ...(country ? { country } : {}),
        }),
      });
      setUserState(res.user);
      pushToast(t.profile.save, 'success');
      navigate('/profile');
    } catch (err: any) {
      const message =
        err?.message === 'USERNAME_EXISTS'
          ? t.profile.usernameExists
          : err?.message === 'EMAIL_EXISTS'
            ? t.profile.emailExists
            : err?.message || t.common.error;
      pushToast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordSaving(true);
    try {
      const session = await apiFetch<{ accessToken: string; refreshToken?: string; user: UserProfile }>('/api/auth/change-password', {
        method: 'POST', body: JSON.stringify({ currentPassword, newPassword }),
      });
      applySession(session);
      setCurrentPassword(''); setNewPassword('');
      pushToast(t.profile.passwordChanged, 'success');
    } catch (err: any) {
      pushToast(err?.message === 'INVALID_CURRENT_PASSWORD' ? t.profile.wrongPassword : err?.message === 'PASSWORD_NOT_SET' ? t.profile.passwordNotSet : t.common.error, 'error');
    } finally { setPasswordSaving(false); }
  };

  const downloadPgn = (pgn: string, id: string) => {
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `farzin-${id}.pgn`;
    a.click();
  };

  if (location.pathname === '/profile/edit') {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate('/profile')} className="btn-chess-secondary rounded-lg p-2" aria-label={t.common.cancel}><RiArrowLeftLine className="h-5 w-5" /></button>
          <h1 className="text-xl font-black txt-primary">{t.profile.editProfile}</h1>
        </div>
        <button type="button" onClick={() => navigate('/profile/avatar', { state: { backgroundLocation: location } })} className="btn-chess-secondary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold"><RiCameraLine />{t.profile.uploadAvatar}</button>
        <form onSubmit={saveProfile} className="rounded-xl apk-surface p-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="profile-username" className="block text-[11px] font-bold txt-muted">{t.profile.username}</label>
              <input
                type="text"
                required
                minLength={username === user.username ? 1 : 4}
                maxLength={20}
                pattern="[a-zA-Z0-9_]+"
                autoComplete="username"
                id="profile-username"
                aria-describedby="profile-username-rules"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={!isOnline || saving}
                className="w-full rounded-lg apk-input px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50 disabled:opacity-60"
              />
              <UsernameFeedback id="profile-username-rules" value={username} original={user.username} enabled={location.pathname === '/profile/edit'} />
            </div>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold txt-muted">{t.profile.email}</span>
              <input
                type="email"
                required
                maxLength={255}
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={!isOnline || saving}
                className="w-full rounded-lg apk-input px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50 disabled:opacity-60"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="block text-[11px] font-bold txt-muted">{t.profile.editName}</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={40}
                autoComplete="name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                disabled={!isOnline || saving}
                className="w-full rounded-lg apk-input px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50 disabled:opacity-60"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="block text-[11px] font-bold txt-muted">{t.profile.bio}</span>
              <textarea
                rows={3}
                maxLength={500}
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                disabled={!isOnline || saving}
                placeholder={t.profile.bioPlaceholder}
                className="w-full resize-y rounded-lg apk-input px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50 disabled:opacity-60"
              />
              <span className="block text-[10px] txt-muted">Markdown: **bold**, *italic*, [link](https://...)</span><span className="block text-right text-[10px] txt-muted">{bio.length}/500</span>
            </label>
          </div>
          <BioPreview value={bio} lang={lang} />
          <CountrySelect value={country} onChange={setCountry} />
          {!isOnline && <p className="text-xs font-semibold text-amber-500">{t.profile.offlineReadOnly}</p>}
          <button
            type="submit"
            disabled={!isOnline || saving}
            className="btn-chess-primary rounded-lg px-5 py-2.5 text-xs font-extrabold disabled:opacity-50"
          >
            {saving ? t.common.loading : t.profile.save}
          </button>
        </form>
        <form onSubmit={changePassword} className="rounded-xl apk-surface p-4 space-y-3">
          <h2 className="font-bold txt-primary">{t.profile.changePassword}</h2>
          <label className="block text-xs font-bold txt-muted">{t.profile.currentPassword}<input type="password" required maxLength={128} autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="mt-1 w-full rounded-lg apk-input px-3.5 py-2.5 text-sm" /></label>
          <label className="block text-xs font-bold txt-muted">{t.profile.newPassword}<input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="mt-1 w-full rounded-lg apk-input px-3.5 py-2.5 text-sm" /></label>
          <button type="submit" disabled={!isOnline || passwordSaving} className="btn-chess-secondary rounded-lg px-5 py-2.5 text-xs font-bold disabled:opacity-50">{passwordSaving ? t.common.loading : t.profile.changePassword}</button>
        </form>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4">
      <section className="profile-hero rounded-xl apk-surface p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <UserIdentity
            displayName={user.displayName}
            username={user.username}
            country={user.country}
            monthlyRank={rankData?.monthlyRank || user.monthlyRank}
            avatarUrl={user.avatarUrl}
            avatarItem={user.equippedAvatar}
            rating={user.rating}
            frame={user.equippedFrame}
            effect={user.equippedEffect}
            size="profile"
            onClick={() => navigate('/profile/avatar', { state: { backgroundLocation: location } })}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate('/profile/edit')} className="btn-chess-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold"><RiEditLine className="h-4 w-4" />{t.profile.editProfile}</button>
            <button
              type="button"
              onClick={() => navigate('/profile/avatar', { state: { backgroundLocation: location } })}
              className="btn-chess-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold"
            >
              <RiCameraLine className="h-4 w-4 text-[#81B64C]" />
              {t.profile.uploadAvatar}
            </button>
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 px-3.5 py-2 text-xs font-bold text-amber-500"
              >
                <RiShieldKeyholeLine className="h-4 w-4" />
                {t.nav.admin}
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-500"
            >
              <RiLogoutBoxRLine className="h-4 w-4" />
              {t.profile.logout}
            </button>
          </div>
        </div>

        {user.bio && <BioMarkdown value={user.bio} />}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="profile-stat rounded-lg apk-elevated p-3 text-center">
            <div className="text-[11px] txt-muted">{t.status.rating}</div>
            <div className="mt-1"><RatingBadge rating={user.rating} large /></div>
          </div>
          <div className="profile-stat rounded-lg apk-elevated p-3 text-center">
            <div className="text-[11px] txt-muted">{t.status.coins}</div>
            <div className="font-mono text-lg font-black text-amber-500 flex items-center justify-center gap-1">
              <FaCoins className="h-4 w-4" /> <CoinAmount value={user.coins} />
            </div>
          </div>
          <div className="profile-stat rounded-lg apk-elevated p-3 text-center">
            <div className="text-[11px] txt-muted">{t.players.onlineStats}</div>
            <div className="font-mono text-lg font-black txt-primary">
              {user.gamesPlayed}{' '}
              <span className="text-xs text-[#81B64C]">({user.gamesWon}W)</span>
            </div>
          </div>
          <div className="profile-stat rounded-lg apk-elevated p-3 text-center">
            <div className="text-[11px] txt-muted">{t.players.combinedWins}</div>
            <div className="font-mono text-lg font-black text-amber-500">
              {user.gamesWon}
              <span className="text-xs text-[#81B64C]"> ({user.gamesDrawn}D)</span>
            </div>
          </div>
        </div>

        <LoginQrScanner />

      </section>

      {/* Portfolio Charts */}
      {profileGamesLoading && !profileGames ? (
        <LoadingSkeleton count={2} variant="cards" />
      ) : profileGamesError && !profileGames ? (
        <button
          type="button"
          onClick={() => mutateProfileGames()}
          className="w-full rounded-xl apk-surface p-8 text-sm txt-muted"
        >
          {t.common.error}
        </button>
      ) : (
        <>
          <RatingTrajectoryChart
            points={
              ratingHistory.length > 0
                ? ratingHistory
                : [
                    {
                      gameId: 'self',
                      date: user.createdAt,
                      rating: user.rating,
                      delta: 0,
                      result: '*',
                      opponent: '-',
                      timeControl: '5+0',
                    },
                  ]
            }
          />

          <PlayerStatsTable rating={user.rating} breakdown={modeBreakdown} history={ratingHistory} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <OutcomeBreakdownChart
              online={{
                games: user.gamesPlayed,
                wins: user.gamesWon,
                draws: user.gamesDrawn,
                losses: user.gamesLost,
              }}
              offline={{ games: 0, wins: 0, draws: 0, losses: 0 }}
            />
            <ModeAndColorChart breakdown={mergedBreakdown} />
          </div>
        </>
      )}

      {/* Edit Profile & Inventory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">


        <div className="lg:col-span-12 rounded-xl apk-surface p-4 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm txt-primary">{t.profile.inventory}</h2>
            <p className="text-xs txt-muted">{user.ownedItemIds.length} items</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-neutral-950"
          >
            <RiStore2Fill className="h-4 w-4" />
            {t.nav.shop}
          </button>
        </div>
      </div>

      {/* Onlayn o'yinlar tarixi */}
      <section className="rounded-xl apk-surface overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hairline)]">
          <h2 className="font-extrabold text-sm txt-primary">{t.profile.history}</h2>
        </div>
        {profileGamesLoading && !profileGames ? (
          <div className="p-3"><LoadingSkeleton count={4} /></div>
        ) : profileGamesError && !profileGames ? (
          <button
            type="button"
            onClick={() => mutateProfileGames()}
            className="w-full p-8 text-center text-sm txt-muted"
          >
            {t.common.error}
          </button>
        ) : (
          recentGames.length === 0 ? (
            <p className="text-xs txt-muted p-6 text-center">{t.players.noGamesYet}</p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {paginate(recentGames, historyPage, 15).pageItems.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between px-4 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-bold txt-primary">
                      <span className="inline-flex items-center gap-1"><ColorSwatch color="w" />{g.whiteName} <span className="txt-muted">vs</span> <ColorSwatch color="b" />{g.blackName}</span>
                    </div>
                    <div className="txt-muted font-mono">
                      {g.result} ({g.termination}) • {g.timeControl}
                    </div>
                  </div>
                  {g.pgn && (
                    <button
                      type="button"
                      onClick={() => downloadPgn(g.pgn, g.id)}
                      className="rounded-md apk-elevated p-1.5 txt-secondary hover:txt-primary"
                    >
                      <RiDownload2Line className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )
        )}
        {recentGames.length > 15 && (
          <div className="border-t border-[var(--border-hairline)] px-3">
            <Pagination
              page={paginate(recentGames, historyPage, 15).page}
              pageCount={paginate(recentGames, historyPage, 15).pageCount}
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
};
