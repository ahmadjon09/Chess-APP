import { BioPreview } from "../common/BioPreview";
import React, { useState } from "react";
import useSWR from "swr";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";
import { AvatarWithFrame } from "../common/UserIdentity";
import { CustomSelect } from "../common/CustomSelect";
import type { ShopItem } from "../../types";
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
  equippedAvatarId: string | null;
  equippedEffectId: string | null;
  equippedBackgroundId: string | null;
  bio: string;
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
  const { data: shop } = useSWR<{ items: ShopItem[] }>(
    admin && user?.role === "admin" ? "/api/shop" : null,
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
          className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-3 rounded-lg apk-elevated p-3"
        >
          <div className="min-w-0 max-w-full break-words">
            <strong>{bot.displayName}</strong>
            <span className="ml-2 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-500">
              BOT · {bot.online ? "Online" : "Offline"}
            </span>
            <p className="break-all text-xs txt-muted">
              @{bot.username} ·{" "}
              {bot.elo
                ? `≈${bot.elo} Elo · ${tr("taxminiy", "примерно", "approximate")}`
                : bot.level === 1
                  ? tr("Yengil", "Лёгкий", "Easy")
                  : tr("Kuchli", "Сильный", "Strong")}
            </p>
          </div>
          {admin && (
            <BotEditor
              key={bot.id}
              bot={bot}
              items={shop?.items || []}
              onSaved={async () => {
                await mutate();
              }}
            />
          )}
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

function BotEditor({
  bot,
  items,
  onSaved,
}: {
  bot: ManagedBot;
  items: ShopItem[];
  onSaved: () => Promise<void>;
}) {
  const { lang } = useSettings();
  const { pushToast } = useToast();
  const tr = (uz: string, ru: string, en: string) =>
    lang === "uz" ? uz : lang === "ru" ? ru : en;
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const initial = () => ({
    displayName: bot.displayName,
    bio: bot.bio || "",
    equippedFrameId: bot.equippedFrameId || null,
    equippedAvatarId: bot.equippedAvatarId || null,
    equippedEffectId: bot.equippedEffectId || null,
    equippedBackgroundId: bot.equippedBackgroundId || null,
    strength: bot.elo ? String(bot.elo) : bot.level === 1 ? "easy" : "strong",
  });
  const [draft, setDraft] = useState(initial);
  const label = (item: ShopItem) =>
    lang === "uz" ? item.nameUz : lang === "ru" ? item.nameRu : item.nameEn;
  const fields = [
    ["equippedFrameId", "frame", tr("Ramka", "Рамка", "Frame")],
    ["equippedAvatarId", "avatar", tr("Avatar", "Аватар", "Avatar")],
    ["equippedEffectId", "effect", tr("Effekt", "Эффект", "Effect")],
    ["equippedBackgroundId", "background", tr("Fon", "Фон", "Background")],
  ] as const;
  return (
    <div className="w-full min-w-0">
      <button
        type="button"
        aria-expanded={open}
        className="rounded-lg apk-input px-3 py-2 text-xs font-bold"
        onClick={() => {
          if (!open) setDraft(initial());
          setOpen(!open);
        }}
      >
        {tr("Boshqarish", "Управление", "Manage")} {open ? "▴" : "▾"}
      </button>
      {open && (
        <form
          className="mt-3 min-w-0 space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            setSaving(true);
            try {
              await apiFetch(`/api/admin/bots/${bot.id}`, {
                method: "PATCH",
                body: JSON.stringify(draft),
              });
              await onSaved();
              setOpen(false);
            } catch (err: any) {
              pushToast(err?.message || "ERROR", "error");
            } finally {
              setSaving(false);
            }
          }}
        >
          <fieldset disabled={saving} className="min-w-0 space-y-3">
            <label className="block text-xs">
              {tr("Ism", "Имя", "Name")}
              <input
                required
                minLength={2}
                maxLength={40}
                value={draft.displayName}
                onChange={(e) =>
                  setDraft({ ...draft, displayName: e.target.value })
                }
                className="mt-1 block w-full min-w-0 rounded-lg apk-input p-2"
              />
            </label>
            <label className="block text-xs">
              Bio
              <textarea
                maxLength={500}
                rows={4}
                value={draft.bio}
                onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                className="mt-1 block w-full min-w-0 resize-y rounded-lg apk-input p-2"
              />
              <span className="block text-right txt-muted">
                {draft.bio.length}/500
              </span>
            </label>
            <BioPreview value={draft.bio} lang={lang} />
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              {fields.map(([field, type, title]) => (
                <div key={field} className="min-w-0 space-y-1">
                  <span className="block text-xs">{title}</span>
                  <CustomSelect
                    className="w-full max-w-full"
                    label={title}
                    value={draft[field] || ""}
                    onChange={(value) =>
                      setDraft({ ...draft, [field]: value || null })
                    }
                    options={[
                      {
                        value: "",
                        label: tr("Tanlanmagan", "Не выбрано", "None"),
                      },
                      ...items
                        .filter((item) => item.type === type)
                        .map((item) => ({
                          value: item.id,
                          label: label(item),
                          icon: (type === "frame" || type === "avatar") ? <AvatarWithFrame size="xs" displayName={label(item)}
                            frame={type === "frame" ? item : undefined}
                            avatarItem={type === "avatar" ? item : items.find(other => other.id === draft.equippedAvatarId)} /> : undefined,
                        })),
                    ]}
                  />
                </div>
              ))}
              <div className="min-w-0 space-y-1">
                <span className="block text-xs">
                  {tr("Kuch", "Сила", "Strength")}
                </span>
                <CustomSelect
                  className="w-full max-w-full"
                  label={tr("Kuch", "Сила", "Strength")}
                  value={draft.strength}
                  onChange={(strength) => setDraft({ ...draft, strength })}
                  options={[
                    { value: "easy", label: tr("Yengil", "Лёгкий", "Easy") },
                    {
                      value: "strong",
                      label: tr("Kuchli", "Сильный", "Strong"),
                    },
                    ...[1000, 2000, 3000].map((elo) => ({
                      value: String(elo),
                      label: `≈${elo} Elo`,
                    })),
                  ]}
                />
              </div>
            </div>
            <p className="text-[11px] txt-muted">
              {tr(
                "Kuch taxminiy. O‘zgarishlar yangi o‘yinlarda qo‘llanadi.",
                "Сила приблизительная. Изменения применяются в новых партиях.",
                "Approximate strength. Changes apply to new games.",
              )}
            </p>
            <button
              type="submit"
              className="btn-chess-primary rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50"
            >
              {saving ? "…" : tr("Saqlash", "Сохранить", "Save")}
            </button>
          </fieldset>
        </form>
      )}
    </div>
  );
}
