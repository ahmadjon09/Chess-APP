import React, { useEffect, useState } from "react";
import useSWR from "swr";
import { useNavigate } from "react-router-dom";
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
  const navigate = useNavigate();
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
    <section
      className="rounded-xl apk-surface p-4 space-y-3"
      aria-label="Admin bot mode"
    >
      <h2 className="font-black text-[#81B64C]">
        FARZIN Bot · {tr("Bot rejimi", "Режим бота", "Bot mode")}
      </h2>
      <p className="text-xs txt-muted">
        {tr(
          "Admin test rejimini o‘zi yoqadi. Bot boshqaruvi faqat adminning o‘ziga ko‘rinadi; o‘yin reytingsiz va coin mukofotisiz qoladi. Avtomatik yurish uchun o‘yin sahifasini ochiq tuting. 9999 Elo deb baholanmaydi.",
          "Администратор включает тестовый режим сам; управление ботом видно только ему. Игра остаётся без рейтинга и наград. Для автоматических ходов держите страницу партии открытой. Это не рейтинг 9999 Elo.",
          "Admins can enable test control directly; bot controls and status stay private to the owning admin. The game becomes unrated with no rewards. Keep the game page open for automatic moves. No 9999 Elo claim.",
        )}
      </p>
      {error && (
        <p role="alert" className="text-xs text-rose-500">
          {tr(
            "Yuklab bo‘lmadi.",
            "Не удалось загрузить.",
            "Could not load games.",
          )}
        </p>
      )}
      {!data && !error && <p role="status">…</p>}
      {data && !games.length && (
        <p className="text-xs txt-muted">
          {tr(
            "Faol shaxmat o‘yiningiz yo‘q.",
            "Нет вашей активной шахматной партии.",
            "No active chess game for your account.",
          )}
        </p>
      )}
      {games.map((g) => {
        const side = g.white.userId === user.id ? "w" : "b";
        const enabled = Boolean(g.botControl?.[side]);
        const waiting = g.botOfferBy === side;
        return (
          <div
            key={g.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg apk-elevated p-3 text-xs"
          >
            <button
              onClick={() => navigate(`/game/${g.id}`)}
              className="font-bold"
            >
              {g.white.displayName} — {g.black.displayName} ↗
            </button>
            <button
              type="button"
              disabled={busy === g.id}
              aria-pressed={enabled}
              className="btn-chess-primary rounded-lg px-3 py-2 disabled:opacity-50"
              onClick={async () => {
                setBusy(g.id);
                try {
                  await apiFetch(`/api/admin/bot/games/${g.id}`, {
                    method: "POST",
                    body: JSON.stringify({ enabled: !enabled && !waiting }),
                  });
                  await mutate();
                } catch (err: any) {
                  pushToast(err?.message || "ERROR", "error");
                } finally {
                  setBusy(null);
                }
              }}
            >
              {enabled
                ? tr("O‘chirish", "Выключить", "Disable")
                : waiting
                  ? tr(
                      "So‘rovni bekor qilish",
                      "Отменить запрос",
                      "Cancel request",
                    )
                  : tr(
                      "Bot rejimini yoqish",
                      "Включить бота",
                      "Enable bot mode",
                    )}
            </button>
            {waiting && (
              <span role="status">
                {tr(
                  "Raqib roziligi kutilmoqda…",
                  "Ожидание согласия соперника…",
                  "Waiting for opponent consent…",
                )}
              </span>
            )}
          </div>
        );
      })}
    </section>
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
  const { pushToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [engineError, setEngineError] = useState(false);
  const tr = (uz: string, ru: string, en: string) =>
    lang === "uz" ? uz : lang === "ru" ? ru : en;
  const { data: adminGames } = useSWR<{ games: LiveGameState[] }>(
    user?.role === "admin" ? ["/api/admin/bot/games", user.id] : null,
    { refreshInterval: 3000 },
  );
  const privateGame = adminGames?.games.find(item => item.id === game.id);
  const ownBot = side && user?.role === "admin" ? privateGame?.botControl?.[side] : false;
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
  const respond = (accept: boolean) => {
    setBusy(true);
    socket
      ?.timeout(8000)
      .emit(
        "game:bot_respond",
        { gameId: game.id, accept },
        (err: Error | null, response?: { ok: boolean }) => {
          setBusy(false);
          if (err || !response?.ok) pushToast("Bot request failed", "error");
        },
      );
  };
  return (
    <>
      {game.botPractice && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm font-bold text-amber-500"
        >
          {tr(
            game.white.bot || game.black.bot ? "FARZIN Bot mashg‘uloti — reytingsiz, coin mukofotisiz." : "Test o‘yini — reytingsiz, coin mukofotisiz.",
            game.white.bot || game.black.bot ? "Тренировка с FARZIN Bot — без рейтинга и наград." : "Тестовая игра — без рейтинга и наград.",
            game.white.bot || game.black.bot ? "FARZIN Bot practice — unrated, no coin rewards." : "Test game — unrated, no coin rewards.",
          )}{" "}
          {game.botControl?.w && "⚪ Bot"} {game.botControl?.b && "⚫ Bot"}
        </div>
      )}
      {engineError && (
        <p role="status" className="text-xs text-amber-500">
          {tr(
            "Botni ishga tushirish qayta urinilmoqda. Qo‘lda yurish mumkin.",
            "Повторный запуск бота. Можно ходить вручную.",
            "Retrying the bot. You can move manually.",
          )}
        </p>
      )}
      {game.status === "active" &&
        game.botOfferBy &&
        side &&
        side !== game.botOfferBy && (
          <div className="rounded-lg apk-surface p-4 space-y-3" role="alert">
            <p className="text-sm">
              {tr(
                "Raqib FARZIN Bot botini yoqmoqchi. Qabul qilsangiz, o‘yin reyting va coin bermaydi. Rozimisiz?",
                "Соперник предлагает включить FARZIN Bot. При согласии игра не повлияет на рейтинг и не даст монет. Согласны?",
                "Your opponent requests FARZIN Bot control. Accepting makes this game unrated with no coin rewards. Allow?",
              )}
            </p>
            <button
              disabled={busy || !connected}
              onClick={() => respond(true)}
              className="btn-chess-primary rounded-lg px-3 py-2 text-xs"
            >
              {tr("Roziman", "Согласен", "Accept")}
            </button>{" "}
            <button
              disabled={busy || !connected}
              onClick={() => respond(false)}
              className="btn-chess-secondary rounded-lg px-3 py-2 text-xs"
            >
              {tr("Rad etish", "Отклонить", "Decline")}
            </button>
          </div>
        )}
    </>
  );
}
