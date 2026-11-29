import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import { RiLockPasswordLine, RiMailLine, RiUserLine } from 'react-icons/ri';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { RouteModal } from '../layout/RouteModal';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

export const AuthModal: React.FC<{ initialMode?: 'login' | 'register' }> = ({
  initialMode = 'login',
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const { login, register, loginWithGoogle } = useAuth();
  const { t, lang, theme } = useSettings();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(identifier, password);
      } else {
        await register({
          username,
          email,
          password,
          displayName: displayName || username,
          preferredLang: lang,
        });
      }
      pushToast(mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle, 'success');
      navigate('/profile', { replace: true });
    } catch (err: any) {
      const message =
        err?.message === 'EMAIL_EXISTS'
          ? t.auth.emailExists
          : err?.message === 'USERNAME_EXISTS'
            ? t.auth.usernameExists
            : err?.message === 'VALIDATION_ERROR'
              ? t.auth.invalidForm
              : err?.message === 'AUTH_RATE_LIMITED'
                ? t.auth.tooManyAttempts
                : err?.message || t.common.error;
      pushToast(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <RouteModal title={mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === 'login' ? (
          <div>
            <label className="block text-xs font-bold txt-muted mb-1">
              {t.auth.identifier}
            </label>
            <div className="relative">
              <RiUserLine className="absolute left-3 top-3 h-4 w-4 txt-muted" />
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="nodir_uz / nodir@farzin.uz"
                className="w-full rounded-lg apk-input pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
              />
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold txt-muted mb-1">
                  {t.auth.username}
                </label>
                <div className="relative">
                  <RiUserLine className="absolute left-3 top-3 h-4 w-4 txt-muted" />
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={20}
                    pattern="[a-zA-Z0-9_]+"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="shaxmatchi_uz"
                    className="w-full rounded-lg apk-input pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold txt-muted mb-1">
                  {t.auth.displayName}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Azizbek"
                  className="w-full rounded-lg apk-input px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold txt-muted mb-1">
                {t.auth.email}
              </label>
              <div className="relative">
                <RiMailLine className="absolute left-3 top-3 h-4 w-4 txt-muted" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.uz"
                  className="w-full rounded-lg apk-input pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
                />
              </div>
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-bold txt-muted mb-1">
            {t.auth.password}
          </label>
          <div className="relative">
            <RiLockPasswordLine className="absolute left-3 top-3 h-4 w-4 txt-muted" />
            <input
              type="password"
              required
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg apk-input pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full btn-chess-primary rounded-lg disabled:opacity-50 py-3 text-sm font-extrabold"
        >
          {busy ? t.common.loading : mode === 'login' ? t.auth.submitLogin : t.auth.submitRegister}
        </button>

        {GOOGLE_CLIENT_ID && (
          <>
            <div className="relative flex items-center py-2">
              <div className="flex-grow border-t border-[var(--border-hairline)]" />
              <span className="mx-3 shrink-0 text-xs txt-muted">{t.auth.orGoogle}</span>
              <div className="flex-grow border-t border-[var(--border-hairline)]" />
            </div>

            <div className="flex justify-center">
              <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
                <GoogleLogin
                  onSuccess={async (cred) => {
                    if (!cred.credential) return;
                    try {
                      await loginWithGoogle(cred.credential, lang);
                      navigate('/profile', { replace: true });
                    } catch (err: any) {
                      pushToast(err?.message || t.common.error, 'error');
                    }
                  }}
                  onError={() => pushToast('Google Auth failed', 'error')}
                  theme={theme === 'dark' ? 'filled_black' : 'outline'}
                  shape="pill"
                />
              </GoogleOAuthProvider>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          className="w-full text-center text-xs font-bold text-[#81B64C] hover:underline pt-1"
        >
          {mode === 'login' ? t.auth.switchRegister : t.auth.switchLogin}
        </button>
      </form>
    </RouteModal>
  );
};
