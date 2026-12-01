import { IS_CHECKERS, CHESS_URL, CHECKERS_URL } from '../../utils/product';
import { useChatNotifications } from '../../utils/useChatNotifications';
import { BackgroundImage } from '../common/BackgroundImage';
import React, { useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { FaCoins } from 'react-icons/fa6';
import { LuSwords, LuRadio, LuTrophy, LuUsersRound, LuStore, LuUserRound, LuUserRoundSearch, LuPanelLeftClose, LuPanelLeftOpen, LuMenu, LuBookOpen } from 'react-icons/lu';
import {
  RiCloseLine,
  RiDownload2Line,
  RiMoonFill,
  RiSettings4Line,
  RiShieldKeyholeLine,
  RiSunFill,
  RiUser3Fill,
  RiWifiOffLine,
} from 'react-icons/ri';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useSocket } from '../../context/SocketContext';
import type { Language } from '../../types';
import { AvatarWithFrame } from '../common/UserIdentity';
import { CountryFlag } from '../common/CountryFlag';
import { CustomSelect } from '../common/CustomSelect';
import { RatingBadge } from '../common/RatingBadge';
import { CoinAmount } from '../common/CoinAmount';
import { resolveAssetUrl } from '../../utils/api';
import useSWR from 'swr';
import type { PlayerPortfolioResponse } from '../../types';
import { GameFocusContext } from '../../context/GameFocusContext';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { unread } = useChatNotifications();
  const { t, lang, theme, updateSettings, isOnline, canInstallPwa, promptInstallPwa } = useSettings();
  const { connected, searchingTc } = useSocket();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(() => { try { return localStorage.getItem('farzin_sidebar_open') !== '0'; } catch { return true; } });
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(() => { try { return localStorage.getItem('farzin_sidebar_mobile_open') === '1'; } catch { return false; } });
  const toggleSidebar = () => setSidebarOpen((value) => { try { localStorage.setItem('farzin_sidebar_open', value ? '0' : '1'); } catch {} return !value; });
  const toggleMobileSidebar = (open: boolean) => { setMobileSidebarOpen(open); try { localStorage.setItem('farzin_sidebar_mobile_open', open ? '1' : '0'); } catch {} };


  const navItems = [
    { to: '/', label: t.nav.play, icon: LuSwords, matchExact: true },
    { to: '/watch', label: t.nav.watch, icon: LuRadio },
    { to: '/learn', label: lang === 'uz' ? 'O‘rganish' : lang === 'ru' ? 'Обучение' : 'Learn', icon: LuBookOpen },
    { to: '/leaderboard', label: t.nav.ranks, icon: LuTrophy },
    { to: '/players', label: t.nav.players, icon: LuUserRoundSearch },
    { to: '/friends', label: lang === 'uz' ? 'Do‘stlar' : lang === 'ru' ? 'Друзья' : 'Friends', icon: LuUsersRound },
    { to: '/shop', label: t.nav.shop, icon: LuStore },
    { to: '/profile', label: t.nav.profile, icon: LuUserRound },
  ].filter(item => !IS_CHECKERS || !['/watch', '/learn', '/leaderboard'].includes(item.to));

  const otherClientUrl = IS_CHECKERS ? CHESS_URL : CHECKERS_URL;
  const profileMatch = location.pathname.match(/^\/players\/([^/]+)\/?$/);
  let profileName: string | null = null;
  try { profileName = profileMatch ? decodeURIComponent(profileMatch[1]) : null; } catch { /* Invalid URL encoding: do not load a profile. */ }
  const { data: portfolio } = useSWR<PlayerPortfolioResponse>(profileName ? `/api/players/${encodeURIComponent(profileName)}` : null, { keepPreviousData: false });
  const profile = profileName && portfolio?.player.username.toLowerCase() === profileName.toLowerCase() ? portfolio.player : null;
  const backgroundUrl = resolveAssetUrl(profileName ? profile?.equippedBackground?.imageUrl : user?.equippedBackground?.imageUrl);
  const [gameFocused, setGameFocused] = useState(false);
  const isGameScreen = location.pathname.startsWith('/game/');

  const toggleTheme = () => {
    updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' });
  };

  return (
    <GameFocusContext.Provider value={setGameFocused}><div className={`min-h-[100dvh] flex flex-col md:flex-row ${backgroundUrl ? 'farzin-scene' : ''} ${gameFocused ? 'game-focus' : ''}`} style={backgroundUrl ? { '--scene-image': `url(${JSON.stringify(backgroundUrl)})` } as React.CSSProperties : undefined}>
      {/* Desktop Left Navigation Rail (Chess.com matte charcoal / crisp stone light) */}
      <aside className={`${gameFocused ? '!hidden' : ''} hidden md:flex ${sidebarOpen ? 'w-56' : 'w-[72px]'} shrink-0 flex-col justify-between apk-surface border-t-0 border-b-0 border-l-0 sticky top-0 h-[100dvh] overflow-hidden p-2.5`}>
        <div className="space-y-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5">
          {otherClientUrl && <a href={otherClientUrl} className="block rounded-lg apk-elevated px-2 py-2 text-center text-xs font-bold text-[#81B64C]">{IS_CHECKERS ? '♟ Shaxmat' : '◉ Shashka'} ↗</a>}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-[var(--bg-elevated)] w-full text-left transition"
          >
            <BackgroundImage src="/icons/farzin-icon-192.png" className="h-9 w-9 shrink-0 rounded-md" />
            <div className={`${sidebarOpen ? 'block' : 'hidden'} min-w-0`}>
              <div className="font-black tracking-tight text-lg leading-none txt-primary">
                {IS_CHECKERS ? 'FARZIN · Shashka' : t.appName}
              </div>
              <div className="text-[11px] txt-muted font-medium truncate mt-0.5">
                {IS_CHECKERS ? (lang === 'uz' ? 'Rus shashkasi · 8×8' : lang === 'ru' ? 'Русские шашки · 8×8' : 'Russian draughts · 8×8') : t.tagline}
              </div>
            </div>
          </button>

          <nav className="space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.matchExact}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-bold transition ${
                      isActive
                        ? 'bg-[var(--bg-elevated)] txt-primary border-l-[3px] border-[#81B64C]'
                        : 'txt-muted hover:bg-[var(--bg-elevated)] hover:txt-primary'
                    }`
                  }
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className={sidebarOpen ? 'inline' : 'hidden'}>{item.label}</span>{item.to === '/friends' && unread > 0 && <span className="rounded-full bg-rose-500 px-1 text-[10px] text-white">{unread}</span>}
                </NavLink>
              );
            })}

            {user?.role === 'admin' && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-bold transition ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-500 border-l-[3px] border-amber-500'
                      : 'text-amber-500/80 hover:bg-amber-500/10'
                  }`
                }
              >
                <RiShieldKeyholeLine className="h-5 w-5 shrink-0" />
                <span className={sidebarOpen ? 'inline' : 'hidden'}>{t.nav.admin}</span>
              </NavLink>
            )}
          </nav>
        </div>

        <div className="space-y-2 shrink-0 border-t border-[var(--border-hairline)] pt-2">
          <button
            type="button"
            onClick={toggleSidebar}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            className="w-full flex items-center justify-center rounded-lg apk-elevated py-2 txt-secondary"
          >{sidebarOpen ? <LuPanelLeftClose className="h-5 w-5" /> : <LuPanelLeftOpen className="h-5 w-5" />}</button>
          {canInstallPwa && (
            <button
              type="button"
              onClick={promptInstallPwa}
              className={`w-full flex items-center ${sidebarOpen ? 'justify-start' : 'justify-center'} gap-2 rounded-lg btn-chess-primary px-3 py-2 text-xs font-extrabold`}
            >
              <RiDownload2Line className="h-4 w-4 shrink-0" />
              <span className={sidebarOpen ? 'truncate' : 'hidden'}>{t.status.installApp}</span>
            </button>
          )}

          {/* Direct 1-Tap Dark / Light Theme Switcher */}
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center justify-center lg:justify-between rounded-lg apk-elevated px-3 py-2 text-xs font-bold hover:bg-[var(--bg-hover)] transition"
            title={theme === 'dark' ? t.settings.light : t.settings.dark}
          >
            <span className={sidebarOpen ? 'txt-secondary' : 'hidden'}>
              {theme === 'dark' ? t.settings.dark : t.settings.light}
            </span>
            {theme === 'dark' ? (
              <RiSunFill className="h-4 w-4 text-amber-400" />
            ) : (
              <RiMoonFill className="h-4 w-4 text-slate-700" />
            )}
          </button>

          {/* Language Switch */}
          <div className={`${sidebarOpen ? 'grid' : 'hidden'} grid-cols-3 gap-1 rounded-lg apk-elevated p-1`}>
            {(['uz', 'ru', 'en'] as Language[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => updateSettings({ lang: l })}
                className={`rounded py-1 text-xs font-extrabold uppercase transition ${
                  lang === l
                    ? 'bg-[#81B64C] text-white'
                    : 'txt-muted hover:txt-primary'
                }`}
              >
                {l}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="w-full flex items-center justify-center lg:justify-start gap-3 rounded-lg px-3 py-2 text-sm font-semibold txt-muted hover:bg-[var(--bg-elevated)] hover:txt-primary transition"
          >
            <RiSettings4Line className="h-5 w-5 shrink-0" />
            <span className={sidebarOpen ? 'inline' : 'hidden'}>{t.nav.settings}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="w-full flex items-center gap-2.5 rounded-lg p-2 apk-elevated hover:bg-[var(--bg-hover)] transition text-left"
            >
              <AvatarWithFrame
                avatarUrl={user.avatarUrl}
                avatarItem={user.equippedAvatar}
                displayName={user.displayName}
                frame={user.equippedFrame}
                size="xs"
              />
              <div className={`${sidebarOpen ? 'block' : 'hidden'} min-w-0 flex-1`}>
                <div className="text-xs font-bold truncate txt-primary">{user.displayName}</div>
                <div className="flex items-center gap-1.5 text-[11px] text-amber-500 font-mono font-bold">
                  <FaCoins className="h-3 w-3" />
                  <span><CoinAmount value={user.coins} /></span>
                  <span className="txt-muted">•</span>
                  <RatingBadge rating={user.rating} />
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/auth/login', { state: { backgroundLocation: location } })}
              className="w-full rounded-lg btn-chess-secondary px-3 py-2 text-xs font-bold"
            >
              <span className={sidebarOpen ? 'inline' : 'hidden'}>{t.auth.loginTitle}</span>
              {!sidebarOpen && <RiUser3Fill className="h-4 w-4 mx-auto" />}
            </button>
          )}
        </div>
      </aside>

      {!gameFocused && mobileSidebarOpen && <div className="md:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Navigation">
        <div className="w-64 max-w-[80vw] h-[100dvh] overflow-hidden apk-surface p-3 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => { toggleMobileSidebar(false); navigate('/'); }} className="flex min-w-0 items-center gap-2 text-left">
              <BackgroundImage src="/icons/farzin-icon-192.png" className="h-9 w-9 shrink-0 rounded-md" />
              <span className="min-w-0"><strong className="block truncate txt-primary">{IS_CHECKERS ? 'FARZIN · Shashka' : t.appName}</strong><span className="block truncate text-[11px] txt-muted">{IS_CHECKERS ? (lang === 'uz' ? 'Rus shashkasi · 8×8' : lang === 'ru' ? 'Русские шашки · 8×8' : 'Russian draughts · 8×8') : t.tagline}</span></span>
            </button>
            <button type="button" onClick={() => toggleMobileSidebar(false)} aria-label="Close sidebar" className="shrink-0 rounded-lg p-2 apk-elevated"><RiCloseLine className="h-5 w-5" /></button>
          </div>
          <nav className="space-y-1">{navItems.map((item) => { const Icon = item.icon; return <NavLink key={item.to} to={item.to} end={item.matchExact} onClick={() => toggleMobileSidebar(false)} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-bold ${isActive ? 'apk-elevated text-[#81B64C]' : 'txt-secondary'}`}><Icon className="h-5 w-5" />{item.label}{item.to === '/friends' && unread > 0 && <span className="ml-1 rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{unread}</span>}</NavLink>; })}
          {user?.role === 'admin' && <NavLink to="/admin" onClick={() => toggleMobileSidebar(false)} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-bold text-amber-500"><RiShieldKeyholeLine className="h-5 w-5" />{t.nav.admin}</NavLink>}</nav>
          <div className="mt-auto flex gap-2">
            <button type="button" onClick={() => { toggleMobileSidebar(false); navigate('/settings'); }} className="flex items-center gap-2 rounded-lg apk-elevated px-3 py-2 text-sm font-semibold txt-secondary"><RiSettings4Line className="h-5 w-5" />{t.nav.settings}</button>
            {canInstallPwa && <button type="button" onClick={() => { toggleMobileSidebar(false); void promptInstallPwa(); }} aria-label={t.status.installApp} className="rounded-lg btn-chess-primary p-2"><RiDownload2Line className="h-5 w-5" /></button>}
          </div>
        </div><button type="button" aria-label="Close sidebar" className="flex-1 bg-black/60" onClick={() => toggleMobileSidebar(false)} />
      </div>}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile Top Header */}
        <header className={`${gameFocused ? '!hidden' : ''} md:hidden sticky top-0 z-30 apk-surface border-t-0 border-x-0 px-3 py-2 flex items-center justify-between gap-2 safe-top`}>
          <button type="button" onClick={() => toggleMobileSidebar(true)} className="rounded-lg p-1.5 txt-primary" aria-label="Open sidebar" aria-expanded={mobileSidebarOpen}><LuMenu className="h-5 w-5" /></button>
          <div className="flex items-center gap-1.5">
            {!isOnline ? (
              <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-1 text-[11px] font-bold text-amber-500">
                <RiWifiOffLine className="h-3.5 w-3.5" />
                {t.status.offline}
              </span>
            ) : (
              <span
                className={`h-2 w-2 rounded-full ${connected ? 'bg-[#81B64C]' : 'bg-amber-400 animate-pulse'}`}
                title={connected ? t.status.online : t.status.reconnecting}
              />
            )}

            {user && (
              <button
                type="button"
                onClick={() => navigate('/shop')}
                className="inline-flex max-w-[90px] min-w-0 items-center gap-1 rounded-md apk-elevated px-2 py-1 text-xs font-mono font-bold text-amber-500"
              >
                <FaCoins className="h-3 w-3" />
                <span className="truncate"><CoinAmount value={user.coins} /></span>
              </button>
            )}

            {/* Direct Mobile Sun/Moon Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.settings.light : t.settings.dark}
              className="rounded-md apk-elevated p-1.5"
            >
              {theme === 'dark' ? (
                <RiSunFill className="h-4 w-4 text-amber-400" />
              ) : (
                <RiMoonFill className="h-4 w-4 text-slate-700" />
              )}
            </button>

            <CustomSelect label="Language" value={lang} onChange={(value) => updateSettings({ lang: value as Language })} className="px-2 py-1.5 text-xs" options={[{ value: 'uz', label: 'UZ', icon: <CountryFlag country="UZ" /> }, { value: 'ru', label: 'RU', icon: <CountryFlag country="RU" /> }, { value: 'en', label: 'EN', icon: <CountryFlag country="GB" /> }]} />


          </div>
        </header>

        {!gameFocused && !isOnline && <div role="status" className="bg-amber-500/10 px-4 py-2 text-center text-xs font-semibold text-amber-500">{lang === 'uz' ? 'Internet yo‘q - faqat avval saqlangan ma’lumotlar mavjud, ular eskirgan bo‘lishi mumkin.' : lang === 'ru' ? 'Нет сети - доступны только сохранённые данные, они могут устареть.' : 'Offline - only previously saved data is available and may be out of date.'}</div>}

        {/* Active Matchmaking Floating Bar */}
        {!gameFocused && searchingTc && (
          <div className="bg-[#81B64C]/20 border-b border-[#81B64C]/40 px-4 py-2 flex items-center justify-between text-xs font-bold txt-primary">
            <span>
              {t.playModal.searching} ({searchingTc})
            </span>
            <button
              type="button"
              onClick={() => navigate('/play/new', { state: { backgroundLocation: location } })}
              className="underline font-extrabold text-[#81B64C]"
            >
              {t.playModal.cancelSearch}
            </button>
          </div>
        )}

        <main
          className={`flex-1 w-full max-w-[2100px] mx-auto px-3 sm:px-6 py-4 ${
            gameFocused ? 'game-focus-main !p-2' : isGameScreen ? 'pb-20 md:pb-6' : 'pb-24 md:pb-8'
          }`}
        >
          {children}
        </main>

        {/* Compact footer: legal links stay out of the way of regular navigation. */}
        {!gameFocused && !isGameScreen && (
          <footer className="w-full max-w-[2100px] mx-auto px-3 sm:px-6 pb-6 md:pb-8">
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-[var(--border-hairline)] pt-3 text-[11px] txt-muted">
              <span className="font-black tracking-tight">{IS_CHECKERS ? 'FARZIN · Shashka' : t.appName}</span>
              <Link to="/terms" className="hover:txt-primary transition">{t.legal.terms}</Link>
              <Link to="/privacy" className="hover:txt-primary transition">{t.legal.privacy}</Link>
              <Link to="/about" className="hover:txt-primary transition">{t.legal.about}</Link>
            </div>
          </footer>
        )}
      </div>

      {/* Mobile Native APK Bottom Tab Bar */}
      <nav className={`${gameFocused ? '!hidden' : ''} md:hidden fixed inset-x-0 bottom-0 z-40 apk-surface border-b-0 border-x-0 px-1.5 pt-1.5 safe-bottom`}>
        <div className="grid grid-cols-4 gap-1">
          {navItems.filter((item) => ['/', '/friends', '/leaderboard', '/profile'].includes(item.to)).map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.matchExact}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-bold transition ${
                    isActive ? 'text-[#81B64C] bg-[var(--bg-elevated)]' : 'txt-muted'
                  }`
                }
              >
                <Icon className="h-5 w-5" />
                <span className="truncate max-w-full px-0.5">{item.label}{item.to === '/friends' && unread > 0 && <span className="ml-1 rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{unread}</span>}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div></GameFocusContext.Provider>
  );
};
