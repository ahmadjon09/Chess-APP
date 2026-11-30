import React, { Suspense, lazy, useEffect } from 'react';
import { createBrowserRouter, RouterProvider, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider, useSocket } from './context/SocketContext';
import { AppShell } from './components/layout/AppShell';
import { HomePage } from './pages/HomePage';
import { GameScreen } from './pages/GameScreen';
import { LocalGamePage } from './pages/LocalGamePage';
import { BotGamePage } from './pages/BotGamePage';
import { BotSetupModal } from './components/modals/BotSetupModal';
import { LearnPage } from './pages/LearnPage';
import { LocalConnectionModal } from './components/modals/LocalConnectionModal';
import { WatchPage } from './pages/WatchPage';
const ReplayPage = lazy(() => import('./pages/ReplayPage').then((m) => ({ default: m.ReplayPage })));
const LegalPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.LegalPage })));
const OnlineReplayPage = lazy(() => import('./pages/ReplayPage').then((m) => ({ default: m.OnlineReplayPage })));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })));
import { PlayersPage } from './pages/PlayersPage';
import { ShopPage } from './pages/ShopPage';
import { ProfilePage } from './pages/ProfilePage';
import { QrApprovePage } from './pages/QrApprovePage';
import { FriendsPage } from './pages/FriendsPage';
import { ChallengeAlerts } from './components/social/ChallengeAlerts';
import { AdminPage } from './pages/AdminPage';
import { AboutPage } from './pages/AboutPage';
import { OnlineMatchmakingModal } from './components/modals/OnlineMatchmakingModal';
import { SettingsPage } from './pages/SettingsPage';
import { AuthModal } from './components/modals/AuthModal';
import { AvatarCropModal } from './components/modals/AvatarCropModal';
import { ShopItemModal } from './components/modals/ShopItemModal';
import { apiSWRFetcher } from './utils/api';
import { SWRConfig } from 'swr';

const SeoLangSync: React.FC<{ forceLang: 'uz' | 'ru' }> = ({ forceLang }) => {
  const { updateSettings } = useSettings();
  useEffect(() => {
    updateSettings({ lang: forceLang });
  }, [forceLang, updateSettings]);
  return <HomePage />;
};

const AppRoutes: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { matchedGame, clearMatchedGame } = useSocket();

  useEffect(() => {
    if (matchedGame) {
      const targetId = matchedGame.id;
      clearMatchedGame();
      const targetPath = `/game/${targetId}`;
      if (location.pathname !== targetPath) navigate(targetPath, { replace: true });
    }
  }, [matchedGame, clearMatchedGame, navigate, location.pathname]);

  const isModalRoute =
    location.pathname.startsWith('/play/') ||
    location.pathname.startsWith('/auth/') ||
    location.pathname === '/profile/avatar' ||
    (location.pathname.startsWith('/shop/') && location.pathname !== '/shop');

  return (
    <AppShell>
      <ChallengeAlerts />
      <Routes location={isModalRoute && location.state?.backgroundLocation ? location.state.backgroundLocation : location}>
        <Route path="/" element={<HomePage />} />
        <Route path="/uz" element={<SeoLangSync forceLang="uz" />} />
        <Route path="/ru" element={<SeoLangSync forceLang="ru" />} />
        <Route path="/play/bot" element={<HomePage />} />
        <Route path="/play/local" element={<HomePage />} />
        <Route path="/play/*" element={<HomePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/auth/*" element={<ProfilePage />} />
        <Route path="/game/bot" element={<BotGamePage />} />
        <Route path="/game/passplay" element={<Navigate to="/play/new" replace />} />
        <Route path="/game/p2p" element={<LocalGamePage />} />
        <Route path="/game/ble" element={<Navigate to="/play/new" replace />} />
        <Route path="/game/:roomId" element={<GameScreen />} />
        <Route path="/game/:roomId/review" element={<Suspense fallback={null}><OnlineReplayPage /></Suspense>} />
        <Route path="/watch" element={<WatchPage />} />
        <Route path="/learn" element={<LearnPage />} />
        <Route path="/leaderboard" element={<Suspense fallback={null}><LeaderboardPage /></Suspense>} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/players" element={<PlayersPage />} />
        <Route path="/players/:username" element={<PlayersPage />} />
        <Route path="/players/:username/games/:gameId/review" element={<Suspense fallback={null}><ReplayPage /></Suspense>} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/shop/:itemId" element={<ShopPage />} />
        <Route path="/qr/approve" element={<QrApprovePage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/profile/edit" element={<ProfilePage />} />
        <Route path="/profile/avatar" element={<ProfilePage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/:section" element={<AdminPage />} />
        <Route path="/admin/:section/:itemId/edit" element={<AdminPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/terms" element={<Suspense fallback={null}><LegalPage doc="terms" /></Suspense>} />
        <Route path="/privacy" element={<Suspense fallback={null}><LegalPage doc="privacy" /></Suspense>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {isModalRoute && (
        <Routes>
          <Route path="/play/new" element={<OnlineMatchmakingModal initialTab="queue" />} />
          <Route path="/play/local" element={<LocalConnectionModal />} />
          <Route path="/play/bot" element={<BotSetupModal />} />
          <Route path="/play/friend" element={<OnlineMatchmakingModal initialTab="friend" />} />
          <Route path="/auth/login" element={<AuthModal initialMode="login" />} />
          <Route path="/auth/register" element={<AuthModal initialMode="register" />} />
          <Route path="/profile/avatar" element={<AvatarCropModal />} />
          <Route path="/shop/:itemId" element={<ShopItemModal />} />
        </Routes>
      )}
    </AppShell>
  );
};

const router = createBrowserRouter([{ path: '*', element: <AppRoutes /> }]);

export const App: React.FC = () => {
  return (
    <SWRConfig
      value={{
        fetcher: apiSWRFetcher,
        dedupingInterval: 5_000,
        focusThrottleInterval: 30_000,
        keepPreviousData: true,
        revalidateOnFocus: true,
        revalidateOnReconnect: true,
        shouldRetryOnError: false,
      }}
    >
        <ToastProvider>
          <SettingsProvider>
            <AuthProvider>
              <SocketProvider>
                <RouterProvider router={router} />
              </SocketProvider>
            </AuthProvider>
          </SettingsProvider>
        </ToastProvider>
    </SWRConfig>
  );
};

export default App;
