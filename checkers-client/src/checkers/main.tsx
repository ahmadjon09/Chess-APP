import { CheckersInvitations } from "./Invitations";
import React from "react";
import ReactDOM from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  Routes,
  Route,
  useLocation,
  Navigate,
} from "react-router-dom";
import { SWRConfig } from "swr";
import { ToastProvider } from "../context/ToastContext";
import { SettingsProvider } from "../context/SettingsContext";
import { AuthProvider } from "../context/AuthContext";
import { SocketProvider } from "../context/SocketContext";
import { AppShell } from "../components/layout/AppShell";
import { AuthModal } from "../components/modals/AuthModal";
import { AvatarCropModal } from "../components/modals/AvatarCropModal";
import { ShopItemModal } from "../components/modals/ShopItemModal";
import { ShopPage } from "../pages/ShopPage";
import { ProfilePage } from "../pages/ProfilePage";
import { PlayersPage } from "../pages/PlayersPage";
import { FriendsPage } from "../pages/FriendsPage";
import { SettingsPage } from "../pages/SettingsPage";
import { AdminPage } from "../pages/AdminPage";
import { QrApprovePage } from "../pages/QrApprovePage";
import { LegalPage } from "../pages/LegalPage";
import { CheckersPage } from "./CheckersPage";
import { apiSWRFetcher } from "../utils/api";
import "../index.css";

function RoutesView() {
  const location = useLocation();
  const modal =
    location.pathname.startsWith("/auth/") ||
    location.pathname.startsWith("/shop/") ||
    location.pathname === "/profile/avatar";
  return (
    <AppShell>
      <CheckersInvitations />
      <Routes
        location={
          modal
            ? location.state?.backgroundLocation || {
                ...location,
                pathname: location.pathname.startsWith("/shop/")
                  ? "/shop"
                  : "/profile",
              }
            : location
        }
      >
        <Route path="/" element={<CheckersPage />} />
        <Route path="/play/:mode" element={<CheckersPage />} />
        <Route path="/game/:id" element={<CheckersPage />} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/players" element={<PlayersPage />} />
        <Route path="/players/:username" element={<PlayersPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/qr/approve" element={<QrApprovePage />} />
        <Route path="/admin/*" element={<AdminPage />} />
        <Route path="/terms" element={<LegalPage doc="terms" />} />
        <Route path="/privacy" element={<LegalPage doc="privacy" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {modal && (
        <Routes>
          <Route
            path="/auth/login"
            element={<AuthModal initialMode="login" />}
          />
          <Route
            path="/auth/register"
            element={<AuthModal initialMode="register" />}
          />
          <Route path="/profile/avatar" element={<AvatarCropModal />} />
          <Route path="/shop/:itemId" element={<ShopItemModal />} />
        </Routes>
      )}
    </AppShell>
  );
}
const router = createBrowserRouter([{ path: "*", element: <RoutesView /> }]);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SWRConfig
      value={{
        fetcher: apiSWRFetcher,
        keepPreviousData: false,
        revalidateOnFocus: true,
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
  </React.StrictMode>,
);
