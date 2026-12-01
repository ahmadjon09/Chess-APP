import React, { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { apiFetch } from "../../utils/api";
import { useSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";
export function PlayerReportButton({
  gameId,
  opponentId,
}: {
  gameId: string;
  opponentId: string | null;
}) {
  const { lang, t } = useSettings();
  const { pushToast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [category, setCategory] = useState("cheating");
  const [details, setDetails] = useState("");
  const tr = (uz: string, ru: string, en: string) =>
    lang === "uz" ? uz : lang === "ru" ? ru : en;
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!busy) setOpen(value);
      }}
    >
      <Dialog.Trigger asChild>
        <button
          type="button"
          disabled={!opponentId || sent}
          title={
            !opponentId
              ? tr(
                  "Mehmon accountini shikoyat qilib bo‘lmaydi.",
                  "Нельзя пожаловаться на гостевой аккаунт.",
                  "Guest accounts cannot be reported.",
                )
              : undefined
          }
          className="rounded-lg apk-surface px-3 py-2 text-xs font-bold text-amber-500 disabled:opacity-50"
        >
          {sent
            ? tr("Shikoyat yuborildi ✓", "Жалоба отправлена ✓", "Report sent ✓")
            : !opponentId
              ? tr("Raqib — mehmon", "Соперник — гость", "Opponent is a guest")
              : t.game.reportPlayer}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[200] bg-black/70" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[201] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl apk-surface p-5">
          <Dialog.Title className="text-lg font-black">
            {t.game.reportPlayer}
          </Dialog.Title>
          <Dialog.Description className="mt-2 text-xs txt-muted">
            {tr(
              "Sabab va holatni yozing. Shikoyatni admin ko‘rib chiqadi.",
              "Укажите причину и подробности. Администратор рассмотрит жалобу.",
              "Describe the reason and details. An administrator will review your report.",
            )}
          </Dialog.Description>
          <form
            className="mt-4 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || !opponentId) return;
              setBusy(true);
              try {
                await apiFetch("/api/reports", {
                  method: "POST",
                  body: JSON.stringify({
                    reportedUserId: opponentId,
                    gameId,
                    category,
                    details: details.trim(),
                  }),
                });
                setSent(true);
                setOpen(false);
                pushToast(
                  tr(
                    "Shikoyatingiz adminga yuborildi.",
                    "Жалоба отправлена администратору.",
                    "Report sent to the administrator.",
                  ),
                  "success",
                );
              } catch (err: any) {
                pushToast(err?.message || t.common.error, "error");
              } finally {
                setBusy(false);
              }
            }}
          >
            <select
              aria-label={tr("Sabab", "Причина", "Reason")}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="apk-input w-full rounded-lg p-2"
            >
              <option value="cheating">
                {tr("Nohaq o‘yin / bot", "Читерство / бот", "Cheating / bot")}
              </option>
              <option value="harassment">
                {tr("Haqorat", "Оскорбления", "Harassment")}
              </option>
              <option value="stalling">
                {tr("Vaqt cho‘zish", "Затягивание игры", "Stalling")}
              </option>
              <option value="other">{tr("Boshqa", "Другое", "Other")}</option>
            </select>
            <textarea
              aria-label={tr("Tafsilotlar", "Подробности", "Details")}
              required
              minLength={4}
              maxLength={800}
              rows={4}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="apk-input w-full rounded-lg p-2"
            />
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={busy}
                  className="btn-chess-secondary rounded-lg px-3 py-2 text-xs"
                >
                  {t.common.cancel}
                </button>
              </Dialog.Close>
              <button
                disabled={busy || details.trim().length < 4}
                type="submit"
                className="btn-chess-primary rounded-lg px-3 py-2 text-xs disabled:opacity-50"
              >
                {busy ? t.common.loading : tr("Yuborish", "Отправить", "Send")}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
