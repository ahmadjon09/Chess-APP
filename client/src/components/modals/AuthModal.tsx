import { BackgroundImage } from '../common/BackgroundImage';
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useNavigate } from 'react-router-dom';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import { RiLockPasswordLine, RiMailLine, RiUserLine } from 'react-icons/ri';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../utils/api';
import type { UserProfile } from '../../types';
import { RouteModal } from '../layout/RouteModal';
import { LoginQrScanner } from '../common/LoginQrScanner';
import { CountrySelect } from '../common/CountrySelect';
import { CountryFlag } from '../common/CountryFlag';
import { UsernameFeedback } from '../common/UsernameFeedback';
import countries from 'i18n-iso-countries';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

export const AuthModal: React.FC<{ initialMode?: 'login' | 'register' }> = ({
  initialMode = 'login',
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [step, setStep] = useState(0);
  const [country, setCountry] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const { login, register, loginWithGoogle, applySession } = useAuth();
  const [qrMode, setQrMode] = useState(false);
  const [pendingGoogle, setPendingGoogle] = useState<string | null>(null);
  const [qr, setQr] = useState<{ id: string; poll: string; expiresAt: number; image: string } | null>(null);
  const [qrError, setQrError] = useState(false);
  const { t, lang, theme } = useSettings();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (mode !== 'register' && !pendingGoogle) return;
    const controller = new AbortController();
    // Cloudflare's same-origin trace is a best-effort IP country hint. It may
    // not exist in development or other hosting; manual choice is always possible.
    fetch('/cdn-cgi/trace', { signal: controller.signal, cache: 'no-store' }).then((res) => res.ok ? res.text() : '').then((text) => {
      const detected = /^loc=([A-Z]{2})$/m.exec(text)?.[1];
      if (detected && countries.isValid(detected)) setCountry((current) => current || detected);
    }).catch(() => {});
    return () => controller.abort();
  }, [mode, pendingGoogle]);

  const startQr = async () => {
    setQrError(false); setQr(null); setBusy(true);
    try {
      const request = await apiFetch<{ id: string; approval: string; poll: string; expiresAt: number }>('/api/auth/qr/start', { method: 'POST', skipAuth: true });
      const url = `${window.location.origin}/qr/approve#${new URLSearchParams({ id: request.id, approval: request.approval })}`;
      setQr({ id: request.id, poll: request.poll, expiresAt: request.expiresAt, image: await QRCode.toDataURL(url, { margin: 2, width: 280 }) });
    } catch { setQrError(true); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (!qr || !qrMode) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (Date.now() >= qr.expiresAt) { if (!stopped) { setQr(null); setQrError(true); } return; }
      try {
        const result = await apiFetch<{ status: 'pending' | 'approved'; accessToken?: string; refreshToken?: string; user?: UserProfile }>('/api/auth/qr/poll', { method: 'POST', skipAuth: true, body: JSON.stringify({ id: qr.id, poll: qr.poll }) });
        if (stopped) return;
        if (result.status === 'approved' && result.accessToken && result.user) {
          applySession({ accessToken: result.accessToken, refreshToken: result.refreshToken, user: result.user });
          navigate('/profile', { replace: true });
          return;
        }
        timer = setTimeout(poll, 2000);
      } catch { if (!stopped) { setQr(null); setQrError(true); } }
    };
    timer = setTimeout(poll, 2000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [qr, qrMode, applySession, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'register' && step < 2) { setStep(step + 1); return; }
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
          country,
        });
      }
      pushToast(mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle, 'success');
      const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
      navigate(mode === 'register' && submitter?.value === 'avatar' ? '/profile/avatar' : '/profile', { replace: true });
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
      {qrMode ? <div className="space-y-4 text-center">
        <p className="text-sm txt-muted">{t.profile.qrInstructions}</p>
        {qr && <BackgroundImage src={qr.image} label={t.profile.qrLogin} className="mx-auto aspect-square w-full max-w-[280px] rounded-xl bg-white" />}
        {qrError && <p className="text-sm text-rose-500">{t.profile.qrExpired}</p>}
        {!qr && <button type="button" disabled={busy} onClick={startQr} className="btn-chess-primary w-full rounded-lg py-3 font-bold">{busy ? t.common.loading : t.profile.qrRefresh}</button>}
        <button type="button" onClick={() => { setQrMode(false); setQr(null); }} className="btn-chess-secondary w-full rounded-lg py-3">{t.common.cancel}</button>
      </div> : pendingGoogle ? <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault(); setBusy(true);
        try { await loginWithGoogle(pendingGoogle, lang, country); setPendingGoogle(null); navigate('/profile', { replace: true }); }
        catch (err: any) { pushToast(err?.message || t.common.error, 'error'); }
        finally { setBusy(false); }
      }}><CountrySelect value={country} onChange={setCountry} required /><button type="submit" disabled={busy} className="btn-chess-primary w-full rounded-lg py-3 font-bold">{busy ? t.common.loading : t.auth.submitRegister}</button><button type="button" onClick={() => setPendingGoogle(null)} className="btn-chess-secondary w-full rounded-lg py-3">{t.common.cancel}</button></form> : <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === 'register' && <div className="flex items-center gap-2 text-xs font-bold txt-muted">{[0, 1, 2].map((number) => <span key={number} className={`rounded-full px-3 py-1 ${step === number ? 'bg-[#81B64C] text-white' : 'apk-elevated'}`}>{number + 1}</span>)}</div>}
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
        ) : step === 0 ? (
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
                    minLength={4}
                    maxLength={20}
                    pattern="[a-zA-Z0-9_]+"
                    autoComplete="username"
                    aria-describedby="register-username-rules"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="shaxmatchi_uz"
                    className="w-full rounded-lg apk-input pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
                  />
                </div>
                <UsernameFeedback id="register-username-rules" value={username} enabled={mode === 'register' && step === 0} />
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
        ) : step === 1 ? (
          <div className="space-y-3"><CountrySelect value={country} onChange={setCountry} required /><p className="text-xs txt-muted">{lang === 'uz' ? 'Davlat IP bo‘yicha taxmin qilinishi mumkin; tekshirib o‘zgartiring.' : lang === 'ru' ? 'Страна может определяться по IP; проверьте и измените её.' : 'Country may be estimated from your IP; verify or change it.'}</p></div>
        ) : (
          <div className="rounded-xl apk-elevated p-5 text-center space-y-3"><div className="mx-auto flex h-16 w-16 items-center justify-center rounded-xl bg-[#81B64C]/20 text-3xl font-black text-[#81B64C]">{displayName.slice(0, 1).toUpperCase() || username.slice(0, 1).toUpperCase()}</div><div className="font-bold txt-primary">{displayName || username} <CountryFlag country={country} /></div><p className="text-xs txt-muted">{lang === 'uz' ? 'Ro‘yxatdan keyin avatarni kesib yuklashingiz mumkin.' : lang === 'ru' ? 'После регистрации можно обрезать и загрузить аватар.' : 'You can crop and upload an avatar after registering.'}</p></div>
        )}

        {(mode === 'login' || step === 0) && <div>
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
        </div>}

        <button
          type="submit"
          value="skip"
          disabled={busy}
          className="w-full btn-chess-primary rounded-lg disabled:opacity-50 py-3 text-sm font-extrabold"
        >
          {busy ? t.common.loading : mode === 'login' ? t.auth.submitLogin : step < 2 ? (lang === 'uz' ? 'Davom etish' : lang === 'ru' ? 'Продолжить' : 'Continue') : t.auth.submitRegister}
        </button>

        {mode === 'register' && step === 2 && <button type="submit" value="avatar" disabled={busy} className="btn-chess-secondary w-full rounded-lg py-3 text-sm font-bold">{t.auth.submitRegister} · {t.profile.uploadAvatar}</button>}
        {mode === 'register' && step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="w-full text-xs font-bold txt-muted">{lang === 'uz' ? 'Orqaga' : lang === 'ru' ? 'Назад' : 'Back'}</button>}
        {mode === 'login' && <LoginQrScanner />}
        {mode === 'login' && <button type="button" onClick={() => { setQrMode(true); void startQr(); }} className="btn-chess-secondary w-full rounded-lg py-3 text-sm font-bold">{t.profile.qrLogin}</button>}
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
                      if (err?.message === 'COUNTRY_REQUIRED') setPendingGoogle(cred.credential);
                      else pushToast(err?.message || t.common.error, 'error');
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
          onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setStep(0); }}
          className="w-full text-center text-xs font-bold text-[#81B64C] hover:underline pt-1"
        >
          {mode === 'login' ? t.auth.switchRegister : t.auth.switchLogin}
        </button>
      </form>}
    </RouteModal>
  );
};
