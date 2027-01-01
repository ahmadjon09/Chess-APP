import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  RiCheckLine,
  RiFileCopyLine,
  RiLinkM, RiSwordFill, RiTimeLine, RiUserAddLine,
} from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { ARENA_MODES, DRAFT_TEMPLATES, TC_PRESETS, modeById } from '../arena/modes';
import { fighterById } from '../arena/fighters';
import { FighterSelect } from '../components/arena/FighterSelect';

type Lang = 'uz' | 'ru' | 'en';
const tx = (lang: Lang, uz: string, ru: string, en: string) => (lang === 'uz' ? uz : lang === 'ru' ? ru : en);

interface RoomPreview {
  code: string; variant: string; timeControl: string; color: string; rated: boolean;
  hostName: string; hostUsername: string; hostRating: number;
  fighterW: string | null; draftW: string | null; expiresAt: number;
}

const containerCls = 'mx-auto w-full max-w-3xl space-y-4';
const sectionCls = 'rounded-xl apk-surface p-4 space-y-3';
const labelCls = 'block text-xs font-extrabold uppercase tracking-wider txt-muted mb-2';

export const ChallengePage: React.FC = () => {
  const { code: routeCode } = useParams<{ code?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { lang, fighterId, updateSettings } = useSettings();
  const { user } = useAuth();
  const { socket, connected } = useSocket();
  const { pushToast } = useToast();
  const L = useCallback((uz: string, ru: string, en: string) => tx(lang, uz, ru, en), [lang]);

  // --- Yaratish holati ---
  const [variant, setVariant] = useState<string>(() => {
    const a = searchParams.get('arena');
    return a && ARENA_MODES.some((m) => m.id === a) ? a : a ? 'powerCards' : 'standard';
  });
  const [tcPreset, setTcPreset] = useState<string>('5+0');
  const [customTc, setCustomTc] = useState(false);
  const [customMin, setCustomMin] = useState(7);
  const [customInc, setCustomInc] = useState(3);
  const [color, setColor] = useState<'white' | 'black' | 'random'>('random');
  const [rated, setRated] = useState(Boolean(user));
  const [fighter, setFighter] = useState(fighterId);
  const [draft, setDraft] = useState('balanced');
  const [createdCode, setCreatedCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const timeControl = customTc ? `${Math.max(1, Math.min(180, customMin || 1))}+${Math.max(0, Math.min(60, customInc || 0))}` : tcPreset;
  const meta = modeById(variant);
  const isFun = meta.fun;
  const shareLink = createdCode ? `${window.location.origin}/challenge/${createdCode}` : '';

  useEffect(() => { setFighter(fighterId); }, [fighterId]);

  // Host: yaratilgandan keyin sozlamalar jonli yuboriladi.
  useEffect(() => {
    if (!createdCode || !socket || !connected) return;
    socket.emit('challenge:update', {
      code: createdCode, timeControl, color, variant, fighter, draft,
      rated: Boolean(rated && !isFun),
    });
  }, [createdCode, socket, connected, timeControl, color, variant, fighter, draft, rated, isFun]);

  useEffect(() => {
    if (!socket) return;
    const onCreated = ({ code }: { code: string }) => setCreatedCode(code);
    socket.on('challenge:created', onCreated);
    return () => { socket.off('challenge:created', onCreated); };
  }, [socket]);

  const createRoom = () => {
    if (!socket || !connected) { pushToast(L('Ulanish tiklanmoqda…', 'Соединение восстанавливается…', 'Reconnecting…'), 'error'); return; }
    updateSettings({ fighterId: fighter });
    socket.emit('challenge:create', {
      timeControl, color, variant, fighter, draft,
      rated: Boolean(rated && !isFun && user),
    });
  };

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(shareLink); } catch { /* clipboard bo'lmasa ham kod ko'rinadi */ }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const cancelRoom = () => {
    socket?.emit('challenge:cancel', { code: createdCode });
    setCreatedCode('');
  };

  // --- Mehmon holati ---
  const [room, setRoom] = useState<RoomPreview | null>(null);
  const [roomMissing, setRoomMissing] = useState(false);
  const [guestFighter, setGuestFighter] = useState(fighterId);
  const [guestDraft, setGuestDraft] = useState('balanced');
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    if (!routeCode || !socket || !connected) return;
    let alive = true;
    socket.timeout(6000).emit('challenge:preview', { code: routeCode }, (err: Error | null, res?: { ok: boolean; room?: RoomPreview }) => {
      if (!alive) return;
      if (err || !res?.ok || !res.room) { setRoomMissing(true); return; }
      setRoom(res.room);
    });
    const onUpdated = ({ room: next }: { room: RoomPreview }) => setRoom(next);
    const onExpired = () => { setRoom(null); setRoomMissing(true); };
    socket.on('challenge:updated', onUpdated);
    socket.on('challenge:expired', onExpired);
    return () => { alive = false; socket.off('challenge:updated', onUpdated); socket.off('challenge:expired', onExpired); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeCode, socket, connected]);

  const acceptRoom = () => {
    if (!socket || !connected || !room) return;
    updateSettings({ fighterId: guestFighter });
    setAccepting(true);
    socket.emit('challenge:accept', { code: room.code, fighter: guestFighter, draft: guestDraft });
    window.setTimeout(() => setAccepting(false), 4000);
  };

  const settingsControls = (
    <>
      <div>
        <span className={labelCls}><RiSwordFill className="inline -mt-0.5" /> {L('Rejim', 'Режим', 'Mode')}</span>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
          {ARENA_MODES.map((m) => {
            const active = variant === m.id;
            return (
              <button key={m.id} type="button" onClick={() => setVariant(m.id)} aria-pressed={active}
                className={`rounded-xl p-2.5 text-left border transition ${active ? 'bg-white/10' : 'apk-elevated border-transparent hover:bg-[var(--bg-hover)]'}`}
                style={active ? { borderColor: m.accent } : undefined}>
                {m.art && <img src={m.art} alt="" loading="lazy" className="aspect-square w-full object-cover rounded-lg mb-2" />}
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: m.accent }} />
                  <span className="text-xs font-extrabold txt-primary truncate">{m.name[lang]}</span>
                </span>
                <span className="block text-[10px] txt-muted mt-1 leading-snug">{m.desc[lang]}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 rounded-lg apk-elevated overflow-hidden">
          {meta.art && (
            <div className="flex justify-center bg-[#0A1526]">
              <img src={meta.art} alt="" className="h-52 w-auto max-w-full object-contain" />
            </div>
          )}
          <p className="text-xs txt-secondary leading-relaxed p-2.5">{meta.rules[lang]}</p>
        </div>
      </div>

      <div>
        <span className={labelCls}><RiTimeLine className="inline -mt-0.5" /> {L('Vaqt nazorati', 'Контроль времени', 'Time control')}</span>
        <div className="flex flex-wrap gap-1.5">
          {TC_PRESETS.map((tc) => (
            <button key={tc} type="button" onClick={() => { setTcPreset(tc); setCustomTc(false); }} aria-pressed={!customTc && tcPreset === tc}
              className={`rounded-lg px-3 py-2 text-xs font-extrabold transition ${!customTc && tcPreset === tc ? 'bg-[#81B64C] text-white' : 'apk-elevated txt-secondary'}`}>{tc}</button>
          ))}
          <button type="button" onClick={() => setCustomTc(true)} aria-pressed={customTc}
            className={`rounded-lg px-3 py-2 text-xs font-extrabold transition ${customTc ? 'bg-[#81B64C] text-white' : 'apk-elevated txt-secondary'}`}>
            {L('O‘z vaqtim', 'Своё время', 'Custom')}
          </button>
        </div>
        {customTc && (
          <div className="mt-2 flex items-center gap-2 text-xs font-bold txt-secondary">
            <label className="flex items-center gap-1.5">{L('Minut', 'Минут', 'Minutes')}
              <input type="number" min={1} max={180} value={customMin} onChange={(e) => setCustomMin(Number(e.target.value))} className="apk-input w-20 rounded-lg px-2 py-1.5 text-sm" />
            </label>
            <span>+</span>
            <label className="flex items-center gap-1.5">{L('Qo‘shimcha (son.)', 'Добавка (сек.)', 'Increment (s)')}
              <input type="number" min={0} max={60} value={customInc} onChange={(e) => setCustomInc(Number(e.target.value))} className="apk-input w-20 rounded-lg px-2 py-1.5 text-sm" />
            </label>
            <span className="font-mono">= {timeControl}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <span className={labelCls}>{L('Rang', 'Цвет', 'Color')}</span>
          <div className="grid grid-cols-3 gap-1 rounded-lg apk-elevated p-1">
            {(['white', 'black', 'random'] as const).map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)} aria-pressed={color === c}
                className={`rounded-md py-2 text-xs font-extrabold transition ${color === c ? 'bg-[#81B64C] text-white' : 'txt-muted'}`}>
                {c === 'white' ? L('Oq', 'Белые', 'White') : c === 'black' ? L('Qora', 'Чёрные', 'Black') : L('Tasodifiy', 'Случайно', 'Random')}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className={labelCls}>{L('Turi', 'Тип', 'Type')}</span>
          <button type="button" disabled={isFun || !user} onClick={() => setRated((v) => !v)} aria-pressed={rated && !isFun}
            className={`w-full rounded-lg px-3 py-2.5 text-xs font-extrabold transition ${rated && !isFun ? 'bg-[#81B64C] text-white' : 'apk-elevated txt-secondary'} disabled:opacity-50`}>
            {isFun ? L('Oddiy (reytingsiz)', 'Обычная партия', 'Casual') : rated ? L('Reytingli', 'Рейтинговая', 'Rated') : L('Oddiy (reytingsiz)', 'Обычная партия', 'Casual')}
          </button>
          <p className="text-[11px] txt-muted mt-1">
            {isFun ? L('Fun Arena rejimlari har doim reytingsiz.', 'Режимы Fun Arena всегда без рейтинга.', 'Fun Arena modes are always casual.')
              : !user ? L('Reyting uchun tizimga kiring.', 'Войдите для рейтинговых игр.', 'Sign in for rated games.')
              : L('Reyting faqat klassik shaxmatda.', 'Рейтинг только в классических шахматах.', 'Rated only in standard chess.')}
          </p>
        </div>
      </div>

      <FighterSelect value={fighter} onChange={setFighter} label={L('Sizning jangchingiz', 'Ваш боец', 'Your fighter')} />

      {variant === 'draftArmy' && (
        <div>
          <span className={labelCls}>{L('Armiya shabloni', 'Шаблон армии', 'Army template')}</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {DRAFT_TEMPLATES.map((t) => (
              <button key={t.id} type="button" onClick={() => setDraft(t.id)} aria-pressed={draft === t.id}
                className={`rounded-xl p-2.5 text-left border transition ${draft === t.id ? 'border-[#81B64C] bg-[#81B64C]/15' : 'apk-elevated border-transparent'}`}>
                <span className="block text-xs font-extrabold txt-primary">{t.name[lang]}</span>
                <span className="block text-[10px] txt-muted mt-0.5">{t.desc[lang]} · {t.cost} ochko</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );

  // ===== Mehmon ko'rinishi =====
  if (routeCode) {
    if (roomMissing || !room) {
      return (
        <div className={containerCls}>
          <div className={`${sectionCls} text-center space-y-3`} role="alert">
            <p className="font-extrabold txt-primary">{L('Taklif topilmadi yoki muddati tugagan', 'Приглашение не найдено или истекло', 'Invitation not found or expired')}</p>
            <button type="button" onClick={() => navigate('/challenge/new')} className="btn-chess-primary rounded-lg px-4 py-2 text-sm font-extrabold">
              {L('Yangi o‘yin yaratish', 'Создать новую партию', 'Create a new game')}
            </button>
          </div>
        </div>
      );
    }
    const roomMeta = modeById(room.variant);
    const hostFighter = room.fighterW ? fighterById(room.fighterW) : null;
    return (
      <div className={containerCls}>
        <div className={sectionCls}>
          <div className="flex items-center gap-2">
            <RiUserAddLine className="text-[#81B64C] h-5 w-5" />
            <h1 className="text-lg font-black txt-primary">{L('O‘yinga taklif', 'Приглашение в партию', 'Game invitation')}</h1>
          </div>
          <p className="text-sm txt-secondary">
            <b className="txt-primary">{room.hostName}</b> ({room.hostRating}) {L('sizni o‘yinga taklif qiladi:', 'приглашает вас в партию:', 'invites you to a game:')}
          </p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div className="apk-elevated rounded-lg p-2.5"><dt className="text-[11px] txt-muted font-bold">{L('Rejim', 'Режим', 'Mode')}</dt><dd className="font-extrabold txt-primary">{roomMeta.name[lang]}</dd></div>
            <div className="apk-elevated rounded-lg p-2.5"><dt className="text-[11px] txt-muted font-bold">{L('Vaqt', 'Время', 'Time')}</dt><dd className="font-extrabold txt-primary font-mono">{room.timeControl}</dd></div>
            <div className="apk-elevated rounded-lg p-2.5"><dt className="text-[11px] txt-muted font-bold">{L('Sizning rang', 'Ваш цвет', 'Your color')}</dt><dd className="font-extrabold txt-primary">{room.color === 'white' ? L('Oq', 'Белые', 'White') : room.color === 'black' ? L('Qora', 'Чёрные', 'Black') : L('Tasodifiy', 'Случайно', 'Random')}</dd></div>
            <div className="apk-elevated rounded-lg p-2.5"><dt className="text-[11px] txt-muted font-bold">{L('Turi', 'Тип', 'Type')}</dt><dd className="font-extrabold txt-primary">{room.rated ? L('Reytingli', 'Рейтинговая', 'Rated') : L('Oddiy', 'Обычная', 'Casual')}</dd></div>
          </dl>
          <p className="text-xs txt-secondary leading-relaxed rounded-lg apk-elevated p-2.5">{roomMeta.rules[lang]}</p>
          {hostFighter && (
            <p className="text-xs txt-secondary">
              {L('Raqib jangchisi:', 'Боец соперника:', 'Opponent fighter:')} <b className="txt-primary">{hostFighter.name[lang]}</b> — {hostFighter.ultimate[lang]}
            </p>
          )}
          <FighterSelect value={guestFighter} onChange={setGuestFighter} label={L('Sizning jangchingiz', 'Ваш боец', 'Your fighter')} />
          {room.variant === 'draftArmy' && (
            <div>
              <span className={labelCls}>{L('Armiya shabloni', 'Шаблон армии', 'Army template')}</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DRAFT_TEMPLATES.map((t) => (
                  <button key={t.id} type="button" onClick={() => setGuestDraft(t.id)} aria-pressed={guestDraft === t.id}
                    className={`rounded-xl p-2.5 text-left border transition ${guestDraft === t.id ? 'border-[#81B64C] bg-[#81B64C]/15' : 'apk-elevated border-transparent'}`}>
                    <span className="block text-xs font-extrabold txt-primary">{t.name[lang]}</span>
                    <span className="block text-[10px] txt-muted mt-0.5">{t.desc[lang]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex gap-2 pt-1">
            <button type="button" disabled={accepting || !connected} onClick={acceptRoom} className="btn-chess-primary flex-1 rounded-lg py-3 text-sm font-extrabold disabled:opacity-50">
              {accepting ? L('Ulanish…', 'Подключение…', 'Connecting…') : L('Qabul qilish va o‘ynash', 'Принять и играть', 'Accept and play')}
            </button>
            <button type="button" onClick={() => navigate('/')} className="btn-chess-secondary rounded-lg px-4 py-3 text-sm font-extrabold">
              {L('Rad etish', 'Отклонить', 'Decline')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== Yaratish / kutilish ko'rinishi =====
  const waiting = Boolean(createdCode);
  return (
    <div className={`${containerCls} ${waiting ? 'pb-76 sm:pb-0' : 'pb-28 sm:pb-0'}`}>
      <div>
        <h1 className="text-2xl font-black txt-primary flex items-center gap-2">
          <RiLinkM className="text-[#81B64C]" />
          {waiting ? L('Taklif tayyor — do‘stni kuting', 'Приглашение готово — ждём друга', 'Invite ready — waiting for a friend') : L('O‘yin yaratish', 'Создать партию', 'Create a game')}
        </h1>
        <p className="text-sm txt-muted mt-1">
          {waiting
            ? L('Havolani yuboring. Sozlamalarni mehmon kelguncha o‘zgartirishingiz mumkin — ular jonli yangilanadi.', 'Отправьте ссылку. Настройки можно менять до прихода гостя — они обновляются в реальном времени.', 'Share the link. You can tweak settings until your guest arrives — they update live.')
            : L('Rejim, vaqt va rangni tanlang — havola olasiz.', 'Выберите режим, время и цвет — получите ссылку.', 'Pick a mode, time and color — get a link.')}
        </p>
      </div>

      {waiting && (
        <section aria-live="polite"
          className="apk-surface fixed inset-x-0 bottom-0 z-[60] space-y-3 rounded-t-3xl border-t-2 border-x-0 border-b-0 border-[#81B64C]/60 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:static sm:rounded-xl sm:border sm:border-[#81B64C]/50 sm:p-4 sm:shadow-none">
          <div className="flex items-center gap-2 text-sm font-extrabold txt-primary">
            <span className="h-2.5 w-2.5 rounded-full bg-[#81B64C] animate-pulse" />
            {L('Mehmon kutilmoqda…', 'Ожидание гостя…', 'Waiting for guest…')}
            <span className="ml-auto font-mono text-base font-black tracking-widest text-[#81B64C]">{createdCode}</span>
          </div>
          <div className="flex gap-2">
            <input readOnly value={shareLink} aria-label={L('Taklif havolasi', 'Ссылка приглашения', 'Invite link')} className="apk-input flex-1 min-w-0 rounded-lg px-3 py-2.5 text-xs font-mono" />
            <button type="button" onClick={copyLink} className="btn-chess-primary rounded-lg px-3.5 py-2.5 text-xs font-extrabold inline-flex items-center gap-1.5">
              {copied ? <RiCheckLine /> : <RiFileCopyLine />} {copied ? L('Nusxa olindi', 'Скопировано', 'Copied') : L('Nusxa', 'Копировать', 'Copy')}
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={cancelRoom} className="btn-chess-secondary flex-1 rounded-lg py-2.5 text-xs font-extrabold">
              {L('Bekor qilish', 'Отменить', 'Cancel')}
            </button>
            <button type="button" onClick={() => navigate('/')} className="btn-chess-secondary flex-1 rounded-lg py-2.5 text-xs font-extrabold">
              {L('Bosh sahifa', 'На главную', 'Home')}
            </button>
          </div>
        </section>
      )}

      <section className={sectionCls}>{settingsControls}</section>

      {!waiting && (
        <>
          <div className="fixed inset-x-0 bottom-14 z-30 bg-black/45 px-3 pb-2 pt-2 backdrop-blur-md sm:static sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
            <button type="button" onClick={createRoom} disabled={!connected} className="btn-chess-primary w-full rounded-xl py-3.5 text-sm font-extrabold disabled:opacity-50">
              {L('Taklif havolasini yaratish', 'Создать ссылку приглашения', 'Create invite link')}
            </button>
          </div>
          <section className={sectionCls}>
            <span className={labelCls}>{L('Kod bilan qo‘shilish', 'Присоединиться по коду', 'Join with a code')}</span>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const c = joinCode.trim().toUpperCase(); if (c) navigate(`/challenge/${encodeURIComponent(c)}`); }}>
              <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="ABC123" aria-label={L('Taklif kodi', 'Код приглашения', 'Invite code')}
                className="apk-input flex-1 min-w-0 rounded-lg px-3 py-2.5 text-sm font-mono uppercase" />
              <button type="submit" className="btn-chess-secondary rounded-lg px-4 py-2.5 text-xs font-extrabold">{L('Kirish', 'Войти', 'Join')}</button>
            </form>
          </section>
        </>
      )}
    </div>
  );
};
