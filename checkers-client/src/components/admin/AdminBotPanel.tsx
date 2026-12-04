import React, { useEffect, useState } from "react";
import useSWR from "swr";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import { useSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";
import { apiFetch } from "../../utils/api";
import type { LiveGameState } from "../../types";

export function AdminBotPanel({ gameId }: { gameId?: string }) {
  const { user } = useAuth();
  const { lang } = useSettings();
  const { pushToast } = useToast();
  const tr = (uz: string, ru: string, en: string) =>
    lang === "uz" ? uz : lang === "ru" ? ru : en;
  const { data, mutate, error } = useSWR<{ games: LiveGameState[] }>(
    user?.role === "admin" ? ["/api/admin/bot/games", user.id] : null,
    { refreshInterval: 5000 },
  );
  const [busy, setBusy] = useState<string | null>(null);
  if (user?.role !== "admin") return null;
  const games = (data?.games || []).filter((g) => !gameId || g.id === gameId);
  return (
    <div
      className="flex min-w-0 max-w-full flex-wrap gap-2"
      aria-label="Admin bot mode"
    >
      {error && (
        <span role="alert" className="text-xs text-rose-500">
          {tr("Xato", "Ошибка", "Error")}
        </span>
      )}
      {games.map((g) => {
        const side = g.white.userId === user.id ? "w" : "b";
        const enabled = Boolean(g.botControl?.[side]);
        const label = enabled
          ? tr("Botni o‘chirish", "Выключить бота", "Disable bot")
          : tr("Botni yoqish", "Включить бота", "Enable bot");
        return (
          <button
            key={g.id}
            type="button"
            disabled={busy === g.id}
            aria-label={label}
            title={label}
            aria-pressed={enabled}
            className={`shrink-0 rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50 ${enabled ? "bg-[#81B64C] text-white" : "apk-elevated txt-muted"}`}
            onClick={async () => {
              setBusy(g.id);
              try {
                await apiFetch(`/api/admin/bot/games/${g.id}`, {
                  method: "POST",
                  body: JSON.stringify({ enabled: !enabled }),
                });
                await mutate();
              } catch (err: any) {
                pushToast(err?.message || "ERROR", "error");
              } finally {
                setBusy(null);
              }
            }}
          >
            🤖 {enabled ? "ON" : "OFF"}
          </button>
        );
      })}
    </div>
  );
}

export function PracticeBotStatus({
  game,
  side,
}: {
  game: LiveGameState;
  side: "w" | "b" | null;
}) {
  const { user } = useAuth();
  const { socket, connected } = useSocket();
  const { lang } = useSettings();
  const [retry, setRetry] = useState(0);
  const [engineError, setEngineError] = useState(false);
  const tr = (uz: string, ru: string, en: string) =>
    lang === "uz" ? uz : lang === "ru" ? ru : en;
  const { data: adminGames } = useSWR<{ games: LiveGameState[] }>(
    user?.role === "admin" ? ["/api/admin/bot/games", user.id] : null,
    { refreshInterval: 3000 },
  );
  const privateGame = adminGames?.games.find((item) => item.id === game.id);
  const ownBot =
    side && user?.role === "admin" ? privateGame?.botControl?.[side] : false;
  useEffect(() => {
    if (
      !socket ||
      !connected ||
      user?.role !== "admin" ||
      !side ||
      !ownBot ||
      game.status !== "active" ||
      game.turn !== side
    )
      return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setEngineError(false);
    socket
      .timeout(10000)
      .emit(
        "game:admin_bot_step",
        { gameId: game.id },
        (err: Error | null, response?: { ok: boolean; reason?: string }) => {
          if (cancelled) return;
          if (err || !response?.ok) {
            setEngineError(true);
            timer = setTimeout(() => setRetry((n) => n + 1), 3000);
          }
        },
      );
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    socket,
    connected,
    user?.role,
    side,
    ownBot,
    game.status,
    game.turn,
    game.fen,
    game.id,
    retry,
  ]);
  // Keep automatic admin moves running without taking vertical board space.
  return engineError && user?.role === "admin" && ownBot ? (
    <span
      role="status"
      className="text-xs text-amber-500"
      title={tr("Qayta urinish", "Повторная попытка", "Retrying")}
    >
      🤖 ↻
    </span>
  ) : null;
}
