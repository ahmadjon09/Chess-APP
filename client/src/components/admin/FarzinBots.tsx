import React, { useState } from "react";
import useSWR from "swr";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";
import { apiFetch } from "../../utils/api";
interface ManagedBot {
  id: string;
  username: string;
  displayName: string;
  bot: true;
  enabled: boolean;
  level: number;
  elo: number | null;
  online: boolean;
  equippedFrameId: string | null;
}
export function FarzinBots({ admin = false }: { admin?: boolean }) {
  const { user } = useAuth();
  const { lang } = useSettings();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const tr = (uz: string, ru: string, en: string) =>
    lang === "uz" ? uz : lang === "ru" ? ru : en;
  const { data, error, mutate } = useSWR<{ bots: ManagedBot[] }>(
    admin
      ? user?.role === "admin"
        ? ["/api/admin/bots", user.id]
        : null
      : "/api/bots",
    { refreshInterval: 15000 },
  );
  const { data: shop } = useSWR<{items:{id:string;name:string;type:string}[]}>(
    admin && user?.role === "admin" ? "/api/shop?type=frame" : null,
  );
  if (admin && user?.role !== "admin") return null;
  if (!admin && data && !data.bots.length) return null;
  return (
    <section className="rounded-xl apk-surface p-4 space-y-3">
      <h2 className="font-black text-[#81B64C]">FARZIN Bots</h2>
      <p className="text-xs txt-muted">
        {tr(
          "Haqiqiy bot accountlari. Bu o‘yinlarda ikkala tomonning reytingi o‘zgarmaydi va coin berilmaydi.",
          "Настоящие аккаунты ботов. Рейтинг обеих сторон не меняется, монеты не выдаются.",
          "Real bot accounts. Neither side gains or loses rating; no coins are awarded.",
        )}
      </p>
      {error && (
        <p role="alert">
          {tr("Yuklab bo‘lmadi", "Ошибка загрузки", "Could not load bots")}
        </p>
      )}
      {!data && !error && <p role="status">…</p>}
      {data?.bots.map((bot) => (
        <div
          key={bot.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg apk-elevated p-3"
        >
          <div>
            <strong>{bot.displayName}</strong>
            <span className="ml-2 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-500">
              BOT · {bot.online ? "Online" : "Offline"}
            </span>
            <p className="text-xs txt-muted">
              @{bot.username} ·{" "}
              {bot.elo ? `≈${bot.elo} Elo · ${tr("taxminiy", "примерно", "approximate")}` : bot.level === 1
                ? tr("Yengil", "Лёгкий", "Easy")
                : tr("Kuchli", "Сильный", "Strong")}
            </p>
          </div>
          {admin && <label className="text-xs">
            {tr("Ramka", "Рамка", "Frame")}
            <select className="ml-2 rounded apk-elevated p-2" value={bot.equippedFrameId || ""} disabled={busy === bot.id}
              onChange={async event => {
                setBusy(bot.id);
                try {
                  await apiFetch(`/api/admin/bots/${bot.id}/frame`, {method:"POST",body:JSON.stringify({frameId:event.target.value || null})});
                  await mutate();
                } catch(err:any) {pushToast(err?.message || "ERROR","error");}
                finally {setBusy(null);}
              }}>
              <option value="">{tr("Ramkasiz", "Без рамки", "No frame")}</option>
              {shop?.items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
          <button
            type="button"
            disabled={busy === bot.id}
            aria-pressed={admin ? bot.enabled : undefined}
            className="btn-chess-primary rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50"
            onClick={async () => {
              if (!user) {
                navigate("/auth/login");
                return;
              }
              setBusy(bot.id);
              try {
                if (admin) {
                  await apiFetch(`/api/admin/bots/${bot.id}`, {
                    method: "POST",
                    body: JSON.stringify({ enabled: !bot.enabled }),
                  });
                  await mutate();
                } else {
                  const result = await apiFetch<{ game: { id: string } }>(
                    `/api/bots/${bot.id}/play`,
                    { method: "POST", body: "{}" },
                  );
                  navigate(`/game/${result.game.id}`);
                }
              } catch (err: any) {
                pushToast(err?.message || "ERROR", "error");
              } finally {
                setBusy(null);
              }
            }}
          >
            {admin
              ? bot.enabled
                ? tr("O‘chirish", "Выключить", "Disable")
                : tr("Yoqish", "Включить", "Enable")
              : tr("O‘ynash", "Играть", "Play")}
          </button>
        </div>
      ))}
    </section>
  );
}
