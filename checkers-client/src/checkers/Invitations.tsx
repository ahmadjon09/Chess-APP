import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useSocket } from "../context/SocketContext";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { useToast } from "../context/ToastContext";
import type { DraughtsGame, Player } from "./types";
interface Invite {
  code: string;
  from: Player;
  expiresAt: number;
}
/** Global so invites accepted from shop/profile/chat also open the game. */
export function CheckersInvitations() {
  const { socket } = useSocket();
  const { user } = useAuth();
  const { lang } = useSettings();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!socket) return;
    const receive = (value: Invite) => setInvite(value);
    const start = (g: DraughtsGame) => {
      if (
        g.status === "active" &&
        (g.white.id === user?.id || g.black.id === user?.id)
      ) {
        setInvite(null);
        if (location.pathname !== `/game/${g.id}`) navigate(`/game/${g.id}`);
      }
    };
    socket.on("checkers:incoming", receive);
    socket.on("checkers:matched", start);
    return () => {
      socket.off("checkers:incoming", receive);
      socket.off("checkers:matched", start);
    };
  }, [socket, user?.id, navigate, location.pathname]);
  useEffect(() => {
    if (!invite) return;
    const timer = setTimeout(
      () => setInvite(null),
      Math.max(0, invite.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [invite]);
  if (!invite) return null;
  const tr = (uz: string, ru: string, en: string) =>
    lang === "uz" ? uz : lang === "ru" ? ru : en;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Draughts invitation"
    >
      <div className="w-full max-w-sm space-y-4 rounded-2xl apk-surface p-6 text-center shadow-xl">
        <h2 className="text-xl font-black">
          {tr(
            "Shashkaga taklif!",
            "Приглашение в шашки!",
            "Draughts invitation!",
          )}
        </h2>
        <p>{invite.from.displayName} · 5+0</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={busy}
            className="btn-chess-secondary rounded-lg p-3 font-bold"
            onClick={() => setInvite(null)}
          >
            {tr("Rad etish", "Отклонить", "Decline")}
          </button>
          <button
            disabled={busy}
            className="btn-chess-primary rounded-lg p-3 font-bold"
            onClick={() => {
              setBusy(true);
              socket
                ?.timeout(5000)
                .emit(
                  "checkers:join",
                  { code: invite.code },
                  (err: Error | null, res: any) => {
                    setBusy(false);
                    setInvite(null);
                    if (err || !res?.ok)
                      pushToast(
                        tr(
                          "Taklif eskirgan yoki raqib band.",
                          "Приглашение истекло или соперник занят.",
                          "Invitation expired or opponent busy.",
                        ),
                        "error",
                      );
                    else navigate(`/game/${res.game.id}`);
                  },
                );
            }}
          >
            {tr("Qabul qilish", "Принять", "Accept")}
          </button>
        </div>
      </div>
    </div>
  );
}
