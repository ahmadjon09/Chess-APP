import { ColorSwatch } from '../common/ColorSwatch';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RiCheckLine, RiFileCopyLine, RiLoader4Line, RiSwordFill, RiUserAddLine } from 'react-icons/ri';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import type { TimeControlKey } from '../../types';
import { RouteModal } from '../layout/RouteModal';

const TC_OPTIONS: Array<{ id: TimeControlKey; tag: string }> = [
  { id: '1+0', tag: 'Bullet' },
  { id: '3+2', tag: 'Blitz' },
  { id: '5+0', tag: 'Blitz' },
  { id: '10+0', tag: 'Rapid' },
  { id: '15+10', tag: 'Classical' },
];

export const OnlineMatchmakingModal: React.FC<{ initialTab?: 'queue' | 'friend' }> = ({
  initialTab = 'queue',
}) => {
  const { t, lang } = useSettings();
  const { user } = useAuth();
  const { socket, connected, searchingTc, setSearchingTc } = useSocket();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'queue' | 'friend'>(initialTab);
  const [tc, setTc] = useState<TimeControlKey>('5+0');
  const [rated, setRated] = useState(Boolean(user));
  const [friendColor, setFriendColor] = useState<'white' | 'black' | 'random'>('random');
  const [createdCode, setCreatedCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!socket) return;
    const onCreated = ({ code }: { code: string }) => {
      setCreatedCode(code);
    };
    socket.on('challenge:created', onCreated);
    return () => {
      socket.off('challenge:created', onCreated);
    };
  }, [socket]);

  const startQueue = () => {
    if (!socket || !connected) {
      pushToast(t.status.reconnecting, 'error');
      return;
    }
    if (rated && !user) {
      pushToast(t.playModal.loginNeededRated, 'info');
      setRated(false);
      return;
    }
    setSearchingTc(tc);
    socket.emit('matchmaking:join', { timeControl: tc, rated });
  };

  const cancelQueue = () => {
    socket?.emit('matchmaking:leave');
    setSearchingTc(null);
  };

  const createChallenge = () => {
    if (!socket || !connected) return pushToast(t.status.reconnecting, 'error');
    socket.emit('challenge:create', { timeControl: tc, color: friendColor, rated: Boolean(user && rated) });
  };

  const acceptChallenge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socket || !connected || !joinCode.trim()) return;
    socket.emit('challenge:accept', { code: joinCode.trim().toUpperCase() });
  };

  const copyRoom = async () => {
    if (!createdCode) return;
    await navigator.clipboard.writeText(createdCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <RouteModal title={t.playModal.title}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-lg apk-elevated p-1">
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`rounded-md py-2 text-xs font-extrabold transition ${
              tab === 'queue' ? 'bg-[#81B64C] text-white' : 'txt-muted hover:txt-primary'
            }`}
          >
            {t.home.playOnline}
          </button>
          <button
            type="button"
            onClick={() => setTab('friend')}
            className={`rounded-md py-2 text-xs font-extrabold transition ${
              tab === 'friend' ? 'bg-[#81B64C] text-white' : 'txt-muted hover:txt-primary'
            }`}
          >
            {t.playModal.friendTab}
          </button>
        </div>

        <div>
          <label className="block text-xs font-bold txt-muted mb-2">
            {t.playModal.timeControl}
          </label>
          <div className="grid grid-cols-5 gap-1.5">
            {TC_OPTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTc(item.id)}
                className={`rounded-lg py-2.5 px-1 text-center border transition ${
                  tc === item.id
                    ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                    : 'apk-elevated txt-secondary'
                }`}
              >
                <div className="font-mono text-sm font-extrabold">{item.id}</div>
                <div className="text-[10px] txt-muted">{item.tag}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              if (!user) {
                pushToast(t.playModal.loginNeededRated, 'info');
                navigate('/auth/login');
                return;
              }
              setRated(true);
            }}
            className={`rounded-lg py-2.5 px-3 text-xs font-bold border transition ${
              rated
                ? 'bg-[#81B64C]/15 border-[#81B64C] text-[#81B64C]'
                : 'apk-elevated txt-muted'
            }`}
          >
            {t.playModal.modeRated}
          </button>
          <button
            type="button"
            onClick={() => setRated(false)}
            className={`rounded-lg py-2.5 px-3 text-xs font-bold border transition ${
              !rated
                ? 'bg-[#81B64C]/15 border-[#81B64C] text-[#81B64C]'
                : 'apk-elevated txt-muted'
            }`}
          >
            {t.playModal.modeCasual}
          </button>
        </div>

        {tab === 'queue' ? (
          searchingTc ? (
            <div role="status" aria-live="polite" className="rounded-xl apk-elevated p-5 text-center space-y-3">
              <RiLoader4Line className="h-8 w-8 text-[#81B64C] animate-spin mx-auto" />
              <p className="text-sm font-bold txt-primary">
                {t.playModal.searching} ({searchingTc})
              </p>
              <button
                type="button"
                onClick={cancelQueue}
                className="rounded-lg bg-rose-500/20 border border-rose-500/40 px-5 py-2 text-xs font-bold text-rose-500"
              >
                {t.playModal.cancelSearch}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={startQueue}
              className="w-full btn-chess-primary flex items-center justify-center gap-2 rounded-lg py-3.5 text-sm font-extrabold"
            >
              <RiSwordFill className="h-5 w-5" />
              {t.playModal.findMatch}
            </button>
          )
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl apk-elevated p-4 space-y-3">
              <div className="grid grid-cols-3 gap-1.5">
                {(['white', 'random', 'black'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c === 'white' ? t.playModal.sideWhite : c === 'black' ? t.playModal.sideBlack : t.playModal.sideRandom}
                    aria-pressed={friendColor === c}
                    onClick={() => setFriendColor(c)}
                    className={`rounded-lg py-1.5 text-xs font-bold border ${
                      friendColor === c
                        ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                        : 'border-[var(--border-hairline)] txt-muted'
                    }`}
                  >
                    <ColorSwatch color={c === 'white' ? 'w' : c === 'black' ? 'b' : 'random'} />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={createChallenge}
                className="w-full btn-chess-primary flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-extrabold"
              >
                <RiUserAddLine className="h-4 w-4" />
                {t.playModal.createRoom}
              </button>
              {createdCode && (
                <div role="status" className="rounded-lg apk-surface p-3 text-center space-y-1.5">
                  <p className="text-sm font-bold text-[#81B64C]">{lang === 'uz' ? 'Raqib kutilmoqda…' : lang === 'ru' ? 'Ожидание соперника…' : 'Waiting for opponent…'}</p>
                  <p className="text-xs txt-muted">{t.playModal.roomCodeHint}</p>
                  <div className="flex items-center justify-center gap-2">
                    <span className="font-mono text-2xl font-black tracking-widest text-amber-500">
                      {createdCode}
                    </span>
                    <button
                      type="button"
                      onClick={copyRoom}
                      className="rounded-lg apk-elevated p-2 txt-primary"
                    >
                      {copied ? <RiCheckLine className="h-4 w-4 text-[#81B64C]" /> : <RiFileCopyLine className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={acceptChallenge} className="flex gap-2">
              <input
                type="text"
                maxLength={8}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder={t.playModal.joinRoomPlaceholder}
                className="flex-1 rounded-lg apk-input px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
              />
              <button
                type="submit"
                className="btn-chess-secondary rounded-lg px-4 py-2.5 text-xs font-extrabold"
              >
                {t.playModal.joinRoomBtn}
              </button>
            </form>
          </div>
        )}
      </div>
    </RouteModal>
  );
};
