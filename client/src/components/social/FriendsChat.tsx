import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { RiSendPlaneFill, RiArrowLeftLine, RiChat1Line } from 'react-icons/ri';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useSettings } from '../../context/SettingsContext';
import { apiFetch } from '../../utils/api';
import { UserIdentity } from '../common/UserIdentity';
import { LoadingSkeleton } from '../common/LoadingState';
import type { ShopItem } from '../../types';

export interface ChatUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  rating: number;
  isBanned?: boolean;
  equippedFrame: ShopItem | null;
  equippedEffect: ShopItem | null;
  equippedAvatar: ShopItem | null;
}

interface Conversation {
  user: ChatUser;
  online: boolean;
  unread: number;
  lastMessage: { text: string; ts: number; from: string } | null;
}

interface ChatMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  ts: number;
  clientId?: string;
  read?: boolean;
}

const PAGE_SIZE = 30;

const timeLabel = (ts: number, lang: string) => {
  const d = new Date(ts);
  const hm = d.toLocaleTimeString(lang === 'uz' ? 'uz-UZ' : lang === 'ru' ? 'ru-RU' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  if (sameDay) return hm;
  return `${d.toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { day: '2-digit', month: '2-digit' })} ${hm}`;
};

/**
 * Telegram-style friend chat: the conversation list plus one open thread.
 * Only the visible thread is fetched (paged from the tail), older messages
 * load on demand as the user scrolls to the top.
 */
export const FriendsChat: React.FC = () => {
  const { t, lang } = useSettings();
  const { user } = useAuth();
  const { socket, connected } = useSocket();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mobileThread, setMobileThread] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [onlineMap, setOnlineMap] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef('');
  draftRef.current = draft;
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  // Lazy conversations: one page at a time, never the whole address book.
  const { data, mutate, error } = useSWR<{ conversations: Conversation[] }>(user ? ['/api/chats?limit=30', user.id] : null, {
    refreshInterval: 30000,
    keepPreviousData: false,
  });
  const conversations = useMemo(() => data?.conversations || [], [data]);

  // Seed online state from the conversation payload, then keep it fresh.
  useEffect(() => {
    if (!conversations.length) return;
    setOnlineMap((prev) => {
      const next = { ...prev };
      for (const c of conversations) next[c.user.id] = c.online;
      return next;
    });
  }, [conversations]);

  const loadOlder = useCallback(async () => {
    if (!activeIdRef.current || loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    try {
      const oldest = messages[0]?.ts;
      const res = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/chats/${encodeURIComponent(activeIdRef.current)}/messages?limit=${PAGE_SIZE}${oldest ? `&before=${oldest}` : ''}`
      );
      const older = res.messages || [];
      setHasMore(older.length >= PAGE_SIZE);
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...older.filter((m) => !seen.has(m.id)), ...prev];
      });
    } catch {
      // keep the current window on failure
    } finally {
      setLoadingOlder(false);
    }
  }, [hasMore, loadingOlder, messages]);

  // Open a thread: fetch only that conversation's visible window.
  const openThread = useCallback(async (userId: string) => {
    setActiveId(userId);
    setMobileThread(true);
    setMessages([]);
    setHasMore(false);
    setPeerTyping(false);
    try {
      const res = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/chats/${encodeURIComponent(userId)}/messages?limit=${PAGE_SIZE}`
      );
      // Guard against switching threads mid-flight.
      if (activeIdRef.current !== userId) return;
      setMessages(res.messages || []);
      setHasMore((res.messages || []).length >= PAGE_SIZE);
      if (document.visibilityState === 'visible') void apiFetch(`/api/chats/${encodeURIComponent(userId)}/read`, { method: 'POST' }).catch(() => {});
      void mutate();
    } catch {
      // errors surface through the empty-state message
    }
  }, [mutate]);

  const closeThread = useCallback(() => {
    setMobileThread(false);
    setActiveId(null);
    setMessages([]);
    setPeerTyping(false);
  }, []);

  // Realtime: incoming messages, read receipts, typing and presence.
  useEffect(() => {
    if (!socket) return;
    const onMessage = (msg: ChatMessage) => {
      const active = activeIdRef.current;
      const inActiveThread = active && (msg.from === active || msg.to === active);
      if (inActiveThread) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.from === active && document.visibilityState === 'visible') void apiFetch(`/api/chats/${encodeURIComponent(active)}/read`, { method: 'POST' }).catch(() => {});
      }
      // Always refresh badges for background conversations.
      void mutate();
    };
    const onTyping = ({ from }: { from: string }) => {
      if (from !== activeIdRef.current) return;
      setPeerTyping(true);
      window.setTimeout(() => setPeerTyping((v) => (from === activeIdRef.current ? false : v)), 2500);
    };
    const onPresence = ({ userId, online }: { userId: string; online: boolean }) => {
      setOnlineMap((prev) => ({ ...prev, [userId]: online }));
    };
    const onUpdated = () => { void mutate(); };
    const onRead = ({ by, through }: { by: string; through: number }) => {
      setMessages(prev => prev.map(m => m.to === by && m.ts <= through ? { ...m, read: true } : m));
      void mutate();
    };
    socket.on('chat:message', onMessage);
    socket.on('chat:typing', onTyping);
    socket.on('presence:update', onPresence);
    socket.on('chat:read', onRead);
    socket.on('chat:updated', onUpdated);
    return () => {
      socket.off('chat:message', onMessage);
      socket.off('chat:typing', onTyping);
      socket.off('presence:update', onPresence);
      socket.off('chat:read', onRead);
      socket.off('chat:updated', onUpdated);
    };
  }, [socket, mutate]);

  useEffect(() => {
    const markVisibleRead = () => {
      const active = activeIdRef.current;
      if (active && document.visibilityState === 'visible') {
        void apiFetch(`/api/chats/${encodeURIComponent(active)}/read`, { method: 'POST' }).then(() => mutate()).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', markVisibleRead);
    return () => document.removeEventListener('visibilitychange', markVisibleRead);
  }, [mutate]);

  // Keep the newest message in view.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, activeId]);

  // Infinite scroll upward: load the previous page when the top row is visible.
  useEffect(() => {
    const node = topSentinelRef.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadOlder();
      },
      { rootMargin: '80px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadOlder, activeId]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !activeId || sending) return;
    const target = activeId;
    setSending(true);
    setDraft('');
    try {
      try {
        await apiFetch(`/api/chats/${encodeURIComponent(target)}/messages`, {
          method: 'POST',
          body: JSON.stringify({ text }),
        });
      } catch {
        // REST unavailable: fall back to the realtime socket path.
        if (!socket || !connected) throw new Error('offline');
        await new Promise<void>((resolve, reject) => {
          socket.timeout(5000).emit('chat:send', { toUserId: target, text }, (err: Error | null, res?: { ok: boolean }) => {
            if (err || !res?.ok) reject(err || new Error('send'));
            else resolve();
          });
        });
      }
      void mutate();
    } catch {
      setDraft((v) => v || text);
    } finally {
      setSending(false);
    }
  };

  const notifyTyping = () => {
    if (!socket || !activeId) return;
    socket.emit('chat:typing', { toUserId: activeId });
  };

  const active = conversations.find((c) => c.user.id === activeId) || null;

  if (error && !data) {
    return (
      <section className="rounded-xl apk-surface p-6 text-center">
        <button type="button" onClick={() => void mutate()} className="text-sm txt-muted hover:txt-primary">
          {t.common.error} · {t.common.retry}
        </button>
      </section>
    );
  }

  return (
    <section className="rounded-xl apk-surface overflow-hidden" aria-label={t.chat.title}>
      <div className="flex h-[min(70vh,640px)] min-h-[380px]">
        {/* Conversation list */}
        <div className={`w-full sm:w-72 shrink-0 border-r border-[var(--border-hairline)] flex flex-col ${mobileThread && activeId ? 'hidden sm:flex' : 'flex'}`}>
          <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
            <RiChat1Line className="h-5 w-5 text-[#81B64C]" />
            <h2 className="font-black txt-primary">{t.chat.title}</h2>
            <span className="ml-auto text-[11px] txt-muted">{conversations.length}</span>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain">
            {!data ? (
              <div className="p-3"><LoadingSkeleton count={3} /></div>
            ) : conversations.length === 0 ? (
              <p className="p-4 text-sm txt-muted">{t.chat.noChats}</p>
            ) : (
              conversations.map((c) => {
                const online = onlineMap[c.user.id] ?? c.online;
                return (
                  <button
                    key={c.user.id}
                    type="button"
                    onClick={() => void openThread(c.user.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left transition border-b border-[var(--border-hairline)]/60 ${
                      activeId === c.user.id ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-elevated)]/60'
                    }`}
                  >
                    <span className="relative shrink-0">
                      <UserIdentity
                        displayName={c.user.displayName}
                        username={c.user.username}
                        avatarUrl={c.user.avatarUrl}
                        avatarItem={c.user.equippedAvatar}
                        frame={c.user.equippedFrame}
                        effect={c.user.equippedEffect}
                        rating={c.user.rating}
                        size="sm"
                        showRating={false}
                      />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-surface)] ${
                          online ? 'bg-[#81B64C]' : 'bg-neutral-500'
                        }`}
                        title={online ? t.chat.online : t.chat.offline}
                        aria-label={online ? t.chat.online : t.chat.offline}
                        role="status"
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold txt-primary">{c.user.displayName}</span>
                        {c.lastMessage && (
                          <span className="shrink-0 font-mono text-[10px] txt-muted">{timeLabel(c.lastMessage.ts, lang)}</span>
                        )}
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs txt-muted">
                          {c.lastMessage ? (c.lastMessage.from === c.user.id ? c.lastMessage.text : `✓ ${c.lastMessage.text}`) : t.chat.noMessages}
                        </span>
                        {c.unread > 0 && (
                          <span className="shrink-0 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#81B64C] px-1 text-[10px] font-black text-white">
                            {c.unread}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Message thread */}
        <div className={`flex-1 min-w-0 flex flex-col ${!activeId ? 'hidden sm:flex' : 'flex'}`}>
          {!activeId ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 p-6 text-center">
              <RiChat1Line className="h-8 w-8 txt-muted" />
              <p className="text-sm txt-muted">{t.chat.noChats}</p>
            </div>
          ) : (
            <>
              <header className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-3 py-2.5">
                <button type="button" onClick={closeThread} className="rounded-lg p-1.5 txt-secondary hover:txt-primary sm:hidden" aria-label={t.legal.back}>
                  <RiArrowLeftLine className="h-5 w-5" />
                </button>
                <UserIdentity
                  displayName={active?.user.displayName || ''}
                  username={active?.user.username}
                  avatarUrl={active?.user.avatarUrl}
                  avatarItem={active?.user.equippedAvatar}
                  frame={active?.user.equippedFrame}
                  effect={active?.user.equippedEffect}
                  rating={active?.user.rating}
                  size="sm"
                  showRating={false}
                />
                <span className="ml-auto flex items-center gap-1.5 text-[11px] font-bold">
                  <span
                    className={`h-2 w-2 rounded-full ${(onlineMap[activeId] ?? active?.online) ? 'bg-[#81B64C]' : 'bg-neutral-500'}`}
                    role="status"
                  />
                  <span className={(onlineMap[activeId] ?? active?.online) ? 'text-[#81B64C]' : 'txt-muted'}>
                    {(onlineMap[activeId] ?? active?.online) ? t.chat.online : t.chat.offline}
                  </span>
                </span>
              </header>

              <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-2" aria-live="polite">
                {hasMore && (
                  <div ref={topSentinelRef} className="py-1 text-center">
                    <button
                      type="button"
                      onClick={() => void loadOlder()}
                      disabled={loadingOlder}
                      className="rounded-lg apk-elevated px-3 py-1.5 text-xs font-bold txt-secondary disabled:opacity-50"
                    >
                      {loadingOlder ? t.common.loading : t.chat.loadEarlier}
                    </button>
                  </div>
                )}
                {!hasMore && <div ref={topSentinelRef} />}
                {messages.length === 0 && <p className="py-6 text-center text-sm txt-muted">{t.chat.noMessages}</p>}
                {messages.map((m) => {
                  const mine = m.from !== activeId;
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-2xl px-3 py-2 text-sm leading-snug break-words ${
                          mine ? 'bg-[#81B64C] text-white rounded-br-md' : 'apk-elevated txt-primary rounded-bl-md'
                        }`}
                      >
                        <span className="whitespace-pre-wrap">{m.text}</span>
                        <span className={`mt-1 block text-right font-mono text-[9px] ${mine ? 'text-white/70' : 'txt-muted'}`}>
                          {timeLabel(m.ts, lang)} {mine && <span aria-label={m.read ? 'Read' : 'Sent'} className={m.read ? 'text-sky-200' : 'text-white/70'}>{m.read ? '✓✓' : '✓'}</span>}
                        </span>
                      </div>
                    </div>
                  );
                })}
                {peerTyping && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl rounded-bl-md apk-elevated px-3 py-2 text-xs txt-muted animate-pulse">{t.chat.typing}</div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={send} className="flex items-center gap-2 border-t border-[var(--border-hairline)] p-2.5">
                <input
                  value={draft}
                  onChange={(e) => { setDraft(e.target.value); notifyTyping(); }}
                  maxLength={500}
                  placeholder={t.chat.placeholder}
                  aria-label={t.chat.placeholder}
                  className="min-w-0 flex-1 rounded-full apk-input px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="btn-chess-primary inline-flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-50"
                  aria-label={t.chat.send}
                >
                  <RiSendPlaneFill className="h-4 w-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
