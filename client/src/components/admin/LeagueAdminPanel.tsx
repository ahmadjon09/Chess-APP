import React, { useEffect, useState } from 'react';
import useSWR from 'swr';
import { RiAddLine, RiDeleteBinLine, RiSave3Line, RiTrophyLine } from 'react-icons/ri';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../utils/api';
import type { LeagueTierConfig } from '../common/LeagueModal';

interface DraftTier {
  key: string;
  points: string;
  uz: string;
  ru: string;
  en: string;
}

const toDraft = (t: LeagueTierConfig): DraftTier => ({
  key: t.key, points: String(t.points), uz: t.names.uz, ru: t.names.ru, en: t.names.en,
});

// Admin: oylik liga pog'onalarini (ochkolar va 3 tildagi nomlar) tahrirlash.
export const LeagueAdminPanel: React.FC = () => {
  const { lang } = useSettings();
  const { pushToast } = useToast();
  const L = (uz: string, ru: string, en: string) => (lang === 'uz' ? uz : lang === 'ru' ? ru : en);
  const { data, mutate } = useSWR<{ tiers: LeagueTierConfig[] }>('/api/leagues');
  const [rows, setRows] = useState<DraftTier[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data?.tiers?.length) setRows(data.tiers.map(toDraft));
  }, [data]);

  const patchRow = (i: number, field: keyof DraftTier, value: string) =>
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)));

  const addTier = () => {
    if (rows.length >= 8) return;
    const last = rows.length ? Number(rows[rows.length - 1].points) || 0 : 0;
    setRows((rs) => [...rs, { key: `tier${rs.length + 1}`, points: String(last + 10), uz: 'Yangi', ru: 'Новый', en: 'New' }]);
  };

  const removeTier = (i: number) => {
    if (rows.length <= 2) return;
    setRows((rs) => rs.filter((_, idx) => idx !== i));
  };

  const save = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/admin/leagues', {
        method: 'PATCH',
        body: JSON.stringify({
          tiers: rows.map((r) => ({ key: r.key.trim(), points: Number(r.points), names: { uz: r.uz.trim(), ru: r.ru.trim(), en: r.en.trim() } })),
        }),
      });
      await mutate();
      pushToast(L('Oylik liga saqlandi', 'Месячная лига сохранена', 'Monthly league saved'));
    } catch (e) {
      pushToast(e instanceof Error ? e.message : L('Xato', 'Ошибка', 'Error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl apk-surface p-4 space-y-3">
      <h2 className="font-black txt-primary flex items-center gap-2">
        <span className="rounded-lg bg-amber-500/15 p-1.5 text-amber-400"><RiTrophyLine className="h-5 w-5" /></span>
        {L('Oylik liga pog‘onalari', 'Уровни месячной лиги', 'Monthly league tiers')}
      </h2>
      <p className="text-xs txt-muted">
        {L('Ochko chegaralari kung‘ngacha o‘sib borishi kerak; birinchi pog‘ona 0 dan boshlanadi. O‘zgarish darhol barcha o‘yinchilarga ta’sir qiladi.',
          'Пороги очков должны возрастать; первый уровень начинается с 0. Изменения сразу применяются ко всем игрокам.',
          'Point thresholds must increase; the first tier starts at 0. Changes apply to all players immediately.')}
      </p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-2 md:grid-cols-[1fr_90px_1fr_1fr_1fr_auto] gap-2 items-center rounded-lg apk-elevated p-2">
            <input value={r.key} onChange={(e) => patchRow(i, 'key', e.target.value)} disabled={i === 0}
              aria-label={L('Kalit', 'Ключ', 'Key')} className="apk-input rounded-lg px-2 py-1.5 text-xs font-mono disabled:opacity-60" />
            <input value={r.points} onChange={(e) => patchRow(i, 'points', e.target.value.replace(/[^0-9]/g, ''))} disabled={i === 0}
              inputMode="numeric" aria-label={L('Ochko', 'Очки', 'Points')} className="apk-input rounded-lg px-2 py-1.5 text-xs font-bold disabled:opacity-60" />
            <input value={r.uz} onChange={(e) => patchRow(i, 'uz', e.target.value)} aria-label="UZ" className="apk-input rounded-lg px-2 py-1.5 text-xs" placeholder="UZ" />
            <input value={r.ru} onChange={(e) => patchRow(i, 'ru', e.target.value)} aria-label="RU" className="apk-input rounded-lg px-2 py-1.5 text-xs" placeholder="RU" />
            <input value={r.en} onChange={(e) => patchRow(i, 'en', e.target.value)} aria-label="EN" className="apk-input rounded-lg px-2 py-1.5 text-xs" placeholder="EN" />
            <button type="button" onClick={() => removeTier(i)} disabled={rows.length <= 2 || i === 0}
              aria-label={L('O‘chirish', 'Удалить', 'Delete')} className="rounded-lg p-2 text-rose-400 hover:bg-[var(--bg-hover)] disabled:opacity-40">
              <RiDeleteBinLine className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={addTier} disabled={rows.length >= 8}
          className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50">
          <RiAddLine /> {L('Pog‘ona qo‘shish', 'Добавить уровень', 'Add tier')}
        </button>
        <button type="button" onClick={save} disabled={saving || !rows.length}
          className="btn-chess-primary rounded-lg px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50">
          <RiSave3Line /> {saving ? L('Saqlanmoqda…', 'Сохранение…', 'Saving…') : L('Saqlash', 'Сохранить', 'Save')}
        </button>
      </div>
    </section>
  );
};
