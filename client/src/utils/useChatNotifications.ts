import { useEffect } from 'react';
import useSWR from 'swr';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';

interface ChatSummary {
  user: { id: string; displayName: string };
  unread: number;
  lastMessage: { text: string } | null;
}

/** Shared cache keeps sidebar, notifications and the conversation list in sync. */
export function useChatNotifications() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { data, mutate } = useSWR<{ conversations: ChatSummary[] }>(user ? ['/api/chats?limit=30', user.id] : null, { refreshInterval: 30000 });
  useEffect(() => {
    if (!socket) return;
    const update = () => { void mutate(); };
    socket.on('chat:message', update);
    socket.on('chat:read', update);
    socket.on('chat:updated', update);
    socket.on('connect', update);
    return () => {
      socket.off('chat:message', update);
      socket.off('chat:read', update);
      socket.off('chat:updated', update);
      socket.off('connect', update);
    };
  }, [socket, mutate]);
  const unreadConversations = (data?.conversations || []).filter(c => c.unread > 0);
  return { unread: unreadConversations.reduce((sum, c) => sum + c.unread, 0), unreadConversations };
}
