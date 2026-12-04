import React from 'react';
import { useSocket } from '../../context/SocketContext';
import { useSettings } from '../../context/SettingsContext';

/**
 * Small green/gray status dot. Renders nothing until `userId` is known so
 * lists without presence data stay clean.
 */
export const OnlineDot: React.FC<{ userId?: string | null; className?: string }> = ({ userId, className = '' }) => {
  const { onlineUsers, fetchPresence } = useSocket();
  const { t } = useSettings();
  React.useEffect(() => {
    if (!userId) return;
    fetchPresence([userId]);
    const timer = window.setInterval(() => fetchPresence([userId]), 30000);
    return () => window.clearInterval(timer);
  }, [userId, fetchPresence]);
  if (!userId) return null;
  const online = Boolean(onlineUsers[userId]);
  return (
    <span
      role="status"
      aria-label={online ? t.chat.online : t.chat.offline}
      title={online ? t.chat.online : t.chat.offline}
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${online ? 'bg-[#81B64C]' : 'bg-neutral-500'} ${className}`}
    />
  );
};
