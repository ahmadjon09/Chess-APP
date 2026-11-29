import React, { useEffect, useState } from 'react';
import { RiNotification3Line, RiSwordFill } from 'react-icons/ri';
import { useSocket } from '../../context/SocketContext';
import { useSettings } from '../../context/SettingsContext';

type Invite = { code: string; from: { username: string; displayName: string }; timeControl: string; expiresAt: number };
export const ChallengeAlerts: React.FC = () => {
  const { socket } = useSocket();
  const { lang } = useSettings();
  const [invite, setInvite] = useState<Invite | null>(null);
  useEffect(() => {
    if (!socket) return;
    const receive = (next: Invite) => setInvite(next);
    const expired = ({ code }: { code: string }) => setInvite((current) => current?.code === code ? null : current);
    const clear = () => setInvite(null);
    socket.on('challenge:incoming', receive); socket.on('challenge:expired', expired); socket.on('match:found', clear);
    return () => { socket.off('challenge:incoming', receive); socket.off('challenge:expired', expired); socket.off('match:found', clear); };
  }, [socket]);
  useEffect(() => {
    if (!invite) return;
    const timer = window.setTimeout(() => setInvite(null), Math.max(0, invite.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [invite]);
  if (!invite) return null;
  const title = lang === 'uz' ? 'O‘yinga taklif!' : lang === 'ru' ? 'Приглашение к игре!' : 'Game challenge!';
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={title}>
    <div className="w-full max-w-sm space-y-4 rounded-2xl apk-surface p-6 text-center shadow-xl">
      <RiNotification3Line className="mx-auto h-10 w-10 text-amber-500" />
      <h2 className="text-xl font-black txt-primary">{title}</h2><p className="txt-secondary"><strong>{invite.from.displayName}</strong> (@{invite.from.username}) · {invite.timeControl}</p>
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => { socket?.emit('challenge:decline', { code: invite.code }); setInvite(null); }} className="btn-chess-secondary rounded-lg px-3 py-3 font-bold">{lang === 'uz' ? 'Rad etish' : lang === 'ru' ? 'Отклонить' : 'Decline'}</button><button type="button" onClick={() => { socket?.emit('challenge:accept', { code: invite.code }); setInvite(null); }} className="btn-chess-primary inline-flex items-center justify-center gap-2 rounded-lg px-3 py-3 font-bold"><RiSwordFill />{lang === 'uz' ? 'Qabul qilish' : lang === 'ru' ? 'Принять' : 'Accept'}</button></div>
    </div>
  </div>;
};
