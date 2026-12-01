import { IS_CHECKERS } from '../utils/product';
import { useChatNotifications } from '../utils/useChatNotifications';
import React, { useEffect, useState } from 'react';
import useSWR from 'swr';
import { useNavigate } from 'react-router-dom';
import { RiNotification3Line, RiSwordFill, RiUserAddLine, RiChat1Line, RiUserHeartLine } from 'react-icons/ri';
import { apiFetch } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import type { ShopItem, MonthlyRank } from '../types';
import { UserIdentity } from '../components/common/UserIdentity';
import { LoadingSkeleton } from '../components/common/LoadingState';
import { FriendsSection } from '../components/common/FriendsSection';
import { FriendsChat } from '../components/social/FriendsChat';

type Friend = { id: string; status: 'pending' | 'accepted'; incoming: boolean; user: { id: string; username: string; displayName: string; avatarUrl: string | null; rating: number; isBanned: boolean; country?: string; monthlyRank?: MonthlyRank; equippedFrame: ShopItem | null; equippedEffect: ShopItem | null; equippedAvatar: ShopItem | null } };
export const FriendsPage: React.FC = () => {
  const { user, loading: authLoading } = useAuth(); const { socket, connected } = useSocket(); const { t, lang } = useSettings(); const { pushToast } = useToast(); const navigate = useNavigate();
  const { unread, unreadConversations } = useChatNotifications();
  const [name, setName] = useState(''); const [busy, setBusy] = useState('');
  const [view, setView] = useState<'friends' | 'chat'>('friends');
  const { data, mutate, error } = useSWR<{ friends: Friend[] }>(user ? (['/api/friends', user.id] as const) : null, { refreshInterval: 120000, keepPreviousData: false });
  useEffect(() => { if (!socket) return; const update = () => { void mutate(); }; socket.on('friends:changed', update); return () => { socket.off('friends:changed', update); }; }, [socket, mutate]);
  const text = lang === 'uz' ? { title: 'Do‘stlar', notifications: 'Bildirishnomalar', add: 'So‘rov yuborish', accept: 'Qabul qilish', remove: 'O‘chirish', challenge: 'O‘yinga chaqirish', waiting: 'Javob kutilmoqda', empty: 'Hali do‘stlar yo‘q', sent: 'So‘rov yuborildi', offline: 'Foydalanuvchi offline yoki o‘yinda', login: 'Do‘stlarni ko‘rish uchun kiring' } : lang === 'ru' ? { title: 'Друзья', notifications: 'Уведомления', add: 'Отправить запрос', accept: 'Принять', remove: 'Удалить', challenge: 'Вызвать на игру', waiting: 'Ожидание ответа', empty: 'Друзей пока нет', sent: 'Запрос отправлен', offline: 'Игрок не в сети или занят', login: 'Войдите, чтобы увидеть друзей' } : { title: 'Friends', notifications: 'Notifications', add: 'Send request', accept: 'Accept', remove: 'Remove', challenge: 'Challenge', waiting: 'Awaiting reply', empty: 'No friends yet', sent: 'Request sent', offline: 'Player is offline or busy', login: 'Sign in to view friends' };
  if (authLoading && !user) return <div role="status" aria-label={t.common.loading} className="space-y-4"><LoadingSkeleton count={3} /></div>;
  if (!user) return <section className="rounded-xl apk-surface p-6 text-center space-y-3"><p>{text.login}</p><button type="button" className="btn-chess-primary rounded-lg px-4 py-2" onClick={() => navigate('/auth/login')}>{t.auth.loginTitle}</button></section>;
  const listLoading = !data && !error;
  const listError = Boolean(error && !data);
  const relations = data?.friends || []; const pending = relations.filter((f) => f.status === 'pending' && f.incoming); const rest = relations.filter((f) => !(f.status === 'pending' && f.incoming));
  const request = async (event: React.FormEvent) => { event.preventDefault(); setBusy('request'); try { await apiFetch('/api/friends/request', { method: 'POST', body: JSON.stringify({ username: name }) }); setName(''); await mutate(); pushToast(text.sent, 'success'); } catch (err: any) { pushToast(err?.message || t.common.error, 'error'); } finally { setBusy(''); } };
  const action = async (friend: Friend, accept: boolean) => { setBusy(friend.id); try { await apiFetch(`/api/friends/${friend.id}${accept ? '/accept' : ''}`, { method: accept ? 'POST' : 'DELETE' }); await mutate(); } catch (err: any) { pushToast(err?.message || t.common.error, 'error'); } finally { setBusy(''); } };
  const challenge = (friend: Friend) => {  if (!socket || !connected) return; setBusy(friend.id); socket.timeout(5000).emit(IS_CHECKERS ? 'checkers:create' : 'challenge:friend', IS_CHECKERS ? { targetUserId: friend.user.id } : { userId: friend.user.id, timeControl: '5+0' }, (err: Error | null, result?: { ok: boolean; reason?: string }) => { setBusy(''); if (err || !result?.ok) pushToast(text.offline, 'error'); else pushToast(text.sent, 'success'); }); };
  const render = (f: Friend) => <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><UserIdentity displayName={f.user.displayName} username={f.user.username} avatarUrl={f.user.avatarUrl} avatarItem={f.user.equippedAvatar} frame={f.user.equippedFrame} effect={f.user.equippedEffect} country={f.user.country} monthlyRank={f.user.monthlyRank} rating={f.user.rating} showOnline userId={f.user.id} onClick={() => navigate(`/players/${encodeURIComponent(f.user.username)}`)} /><div className="flex flex-wrap gap-2">{f.status === 'pending' && f.incoming ? <button type="button" disabled={!!busy || f.user.isBanned} onClick={() => action(f, true)} className="btn-chess-primary rounded-lg px-3 py-2 text-xs font-bold">{text.accept}</button> : f.status === 'accepted' ? <button type="button" disabled={!!busy || !connected || f.user.isBanned} onClick={() => challenge(f)} className="btn-chess-primary inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50"><RiSwordFill />{text.challenge}</button> : <span className="text-xs txt-muted">{text.waiting}</span>}<button type="button" disabled={!!busy} onClick={() => action(f, false)} className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold">{text.remove}</button></div></div>;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-2xl font-black"><RiUserAddLine className="text-[#81B64C]" />{text.title}</h1>
      <div className="grid grid-cols-2 gap-1 rounded-lg apk-surface p-1 text-xs font-bold">
        <button
          type="button"
          onClick={() => setView('friends')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${view === 'friends' ? 'bg-[#81B64C] text-white' : 'txt-muted hover:txt-primary'}`}
        >
          <RiUserHeartLine className="h-3.5 w-3.5" /> {text.title}
        </button>
        <button
          type="button"
          onClick={() => setView('chat')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${view === 'chat' ? 'bg-[#81B64C] text-white' : 'txt-muted hover:txt-primary'}`}
        >
          <RiChat1Line className="h-3.5 w-3.5" /> {t.chat.title}{unread > 0 && ` (${unread})`}
        </button>
      </div>
    </div>
    {view === 'chat' ? <FriendsChat /> : <>
      <form onSubmit={request} className="flex gap-2 rounded-xl apk-surface p-4"><input required maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder={t.auth.username} className="min-w-0 flex-1 rounded-lg apk-input px-3 py-2" /><button type="submit" disabled={!!busy} className="btn-chess-primary rounded-lg px-3 text-xs font-bold">{text.add}</button></form>
      {unreadConversations.length > 0 && <section className="rounded-xl apk-surface p-4 space-y-2"><h2 className="font-bold">{text.notifications} · {t.chat.title} ({unread})</h2>{unreadConversations.map(c => <button type="button" key={c.user.id} onClick={() => setView('chat')} className="block w-full rounded-lg apk-elevated p-3 text-left text-sm"><strong>{c.user.displayName} ({c.unread})</strong><span className="block truncate txt-muted">{c.lastMessage?.text}</span></button>)}</section>}
      <FriendsSection title={<><RiNotification3Line className="text-amber-500" />{text.notifications}{!listLoading && !listError && ` (${pending.length})`}</>} loading={listLoading} error={listError} loadingLabel={t.common.loading} retryLabel={`${t.common.error} · ${t.common.retry}`} emptyLabel="-" onRetry={() => void mutate()}>{pending.map(render)}</FriendsSection>
      <FriendsSection title={text.title} loading={listLoading} error={listError} loadingLabel={t.common.loading} retryLabel={`${t.common.error} · ${t.common.retry}`} emptyLabel={text.empty} onRetry={() => void mutate()}>{rest.map(render)}</FriendsSection>
    </>}
  </div>;
};
