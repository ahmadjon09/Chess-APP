import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { activeLocalP2P } from '../../utils/p2pWebRtc';
import { localSession } from '../../utils/localSession';
import { RouteModal } from '../layout/RouteModal';
import { SignalScanner } from '../common/SignalScanner';

export const LocalConnectionModal: React.FC = () => {
  const { t, lang } = useSettings();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'host' | 'guest'>('host');
  const [color, setColor] = useState<'w' | 'b'>('w');
  const [code, setCode] = useState('');
  const [input, setInput] = useState('');
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const leavingForGame = useRef(false);
  const generation = useRef(0);
  const text = lang === 'uz' ? { title: 'Lokal ulanish', host: 'Xona yaratish', guest: 'Xonaga ulanish', hint: 'Ikkala telefon bir Wi‑Fi yoki hotspotga ulansin. QR kodlarni ikki tomondan skanerlang. Xonalar efirda avtomatik ko‘rinmaydi.', untimed: 'Bu o‘yin vaqt va reytingsiz.', white: 'Oq', black: 'Qora', copy: 'Koddan nusxa olish' } : lang === 'ru' ? { title: 'Локальное соединение', host: 'Создать комнату', guest: 'Войти в комнату', hint: 'Подключите оба телефона к одной сети Wi‑Fi или точке доступа. Отсканируйте оба QR-кода. Комнаты не появляются в эфире автоматически.', untimed: 'Игра без часов и рейтинга.', white: 'Белые', black: 'Чёрные', copy: 'Копировать код' } : { title: 'Local connection', host: 'Create room', guest: 'Join room', hint: 'Connect both phones to the same Wi-Fi or hotspot. Scan both QR codes. Rooms are not automatically listed live.', untimed: 'Untimed, unrated game.', white: 'White', black: 'Black', copy: 'Copy code' };
  useEffect(() => { let cancelled = false; if (!code) { setQr(''); return; } QRCode.toDataURL(code, { errorCorrectionLevel: 'L', margin: 2, width: 320 }).then(data => { if (!cancelled) setQr(data); }).catch(() => { if (!cancelled) setError(t.localModal.invalidSignalCode); }); return () => { cancelled = true; }; }, [code, t.localModal.invalidSignalCode]);
  useEffect(() => () => { generation.current++; activeLocalP2P.onConnected = null; activeLocalP2P.onError = null; if (!leavingForGame.current) activeLocalP2P.close(); }, []);
  const bind = (side: 'w' | 'b', name: string) => {
    activeLocalP2P.onConnected = () => { localSession.side = side; localSession.peerName = name; leavingForGame.current = true; navigate('/game/p2p', { replace: true }); };
    activeLocalP2P.onError = () => { setWaiting(false); setError(t.localModal.iceFailed); };
    if (activeLocalP2P.dc?.readyState === 'open') activeLocalP2P.onConnected();
  };
  const create = async () => {
    const request = generation.current;
    setBusy(true); setError('');
    bind(color, t.status.guest);
    try { const token = await activeLocalP2P.createHostOffer(user?.displayName || t.status.guest, color, 'untimed'); if (request !== generation.current) { activeLocalP2P.close(); return; } bind(color, t.status.guest); setCode(token); }
    catch (err) { setError(err instanceof Error && err.message === 'NO_LOCAL_CANDIDATES' ? (lang === 'uz' ? 'Lokal tarmoq manzili topilmadi. Wi-Fi/hotspotni va brauzerning lokal tarmoq ruxsatini tekshiring; VPNni o‘chiring.' : lang === 'ru' ? 'Нет адреса локальной сети. Проверьте Wi-Fi/точку доступа, разрешение локальной сети и отключите VPN.' : 'No local network candidates. Check Wi-Fi/hotspot and browser local network permission; disable VPN.') : t.localModal.iceFailed); } finally { setBusy(false); }
  };
  const submit = async (value = input) => {
    if (!value.trim() || busy || value.length > 12000) return;
    const request = generation.current;
    setBusy(true); setError('');
    try {
      if (tab === 'guest') { const result = await activeLocalP2P.acceptHostOffer(value.trim()); if (request !== generation.current) { activeLocalP2P.close(); return; } bind(result.hostColor === 'w' ? 'b' : 'w', result.hostName); setCode(result.answerToken); setWaiting(true); }
      else { await activeLocalP2P.finalizeWithAnswer(value.trim()); setWaiting(true); }
    } catch { setError(t.localModal.invalidSignalCode); } finally { setBusy(false); }
  };
  const changeTab = (value: 'host' | 'guest') => { activeLocalP2P.close(); setTab(value); setCode(''); setInput(''); setError(''); setWaiting(false); };
  return <RouteModal title={text.title} fallbackPath="/">
    <div className="space-y-3"><p className="text-sm txt-muted">{text.hint}</p><p className="text-xs txt-muted">{text.untimed}</p>
      <div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy} onClick={() => changeTab('host')} className={`rounded-lg py-2 font-bold ${tab === 'host' ? 'btn-chess-primary' : 'btn-chess-secondary'}`}>{text.host}</button><button type="button" disabled={busy} onClick={() => changeTab('guest')} className={`rounded-lg py-2 font-bold ${tab === 'guest' ? 'btn-chess-primary' : 'btn-chess-secondary'}`}>{text.guest}</button></div>
      {tab === 'host' && !code && <><div className="flex gap-2"><button className="btn-chess-secondary flex-1 rounded-lg py-2" onClick={() => setColor('w')} aria-pressed={color === 'w'}>{color === 'w' ? '✓ ' : ''}{text.white}</button><button className="btn-chess-secondary flex-1 rounded-lg py-2" onClick={() => setColor('b')} aria-pressed={color === 'b'}>{color === 'b' ? '✓ ' : ''}{text.black}</button></div><button type="button" disabled={busy} onClick={create} className="btn-chess-primary w-full rounded-lg py-2">{text.host}</button></>}
      {code && <div className="space-y-2 text-center"><p className="text-sm font-bold">{tab === 'host' ? t.localModal.offerReady : t.localModal.answerReady}</p>{qr && <img src={qr} alt="QR" className="mx-auto w-52 max-w-full rounded-lg bg-white" />}<button type="button" onClick={() => navigator.clipboard?.writeText(code).catch(() => setError(t.common.error))} className="btn-chess-secondary rounded-lg px-3 py-2 text-xs">{text.copy}</button></div>}
      {(tab === 'guest' && !code || tab === 'host' && Boolean(code) && !waiting) && <div className="space-y-2"><SignalScanner label={tab === 'host' ? t.localModal.scanReplyBtn : t.localModal.scanOfferBtn} onScan={value => { setInput(value); void submit(value); }} /><textarea value={input} maxLength={12000} onChange={e => setInput(e.target.value)} placeholder={tab === 'host' ? t.localModal.pasteReplyPlaceholder : t.localModal.pasteOfferPlaceholder} className="apk-input w-full rounded-lg p-2 text-xs" rows={2} /><button type="button" disabled={busy || !input.trim()} onClick={() => void submit()} className="btn-chess-primary w-full rounded-lg py-2">{tab === 'host' ? t.localModal.connectBtn : t.localModal.acceptOfferBtn}</button></div>}
      {waiting && <p role="status" className="text-sm text-[#81B64C]">{t.localModal.connectingPeer}</p>}{busy && <p role="status" className="text-sm txt-muted">{t.localModal.waitingIce}</p>}{error && <p role="alert" className="text-sm text-rose-500">{error}</p>}
    </div>
  </RouteModal>;
};
