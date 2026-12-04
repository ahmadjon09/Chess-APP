import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RiQrScan2Line, RiShieldCheckLine } from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { apiFetch } from '../utils/api';

// QR credentials are in the fragment and never sent to the frontend server.
export const QrApprovePage: React.FC = () => {
  const { user, loading } = useAuth();
  const { t } = useSettings();
  const navigate = useNavigate();
  const [params] = useState(() => new URLSearchParams(window.location.hash.slice(1)));
  const [status, setStatus] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const id = params.get('id');
  const approval = params.get('approval');
  const valid = Boolean(id && approval && /^[a-f0-9]{32}$/.test(id) && /^[a-f0-9]{64}$/.test(approval));
  const approve = async () => {
    setStatus('busy');
    try {
      await apiFetch('/api/auth/qr/approve', { method: 'POST', body: JSON.stringify({ id, approval }) });
      setStatus('done');
      window.history.replaceState(window.history.state, '', window.location.pathname);
    } catch { setStatus('error'); }
  };
  return <section className="mx-auto my-6 max-w-md space-y-4 rounded-xl apk-surface p-6 text-center">
    <RiQrScan2Line className="mx-auto h-10 w-10 text-[#81B64C]" />
    <h1 className="text-xl font-black txt-primary">{t.profile.qrApproveTitle}</h1>
    {loading ? <p className="text-sm txt-muted">{t.common.loading}</p> : status === 'done' ? <p className="text-sm txt-primary">{t.profile.qrDone}</p> : !valid || status === 'error' ? <p className="text-sm text-rose-500">{t.profile.qrExpired}</p> : !user ? <><p className="text-sm txt-muted">{t.profile.qrSignInFirst}</p><button type="button" onClick={() => navigate('/auth/login')} className="btn-chess-primary rounded-lg px-4 py-2">{t.auth.loginTitle}</button></> : <>
      <p className="text-sm txt-muted">{t.profile.qrApproveWarning}</p>
      <p className="font-bold txt-primary">@{user.username}</p>
      <button type="button" disabled={status === 'busy'} onClick={approve} className="btn-chess-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 font-bold disabled:opacity-50"><RiShieldCheckLine />{status === 'busy' ? t.common.loading : t.profile.qrApprove}</button>
    </>}
  </section>;
};
