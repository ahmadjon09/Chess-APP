import { ButtonLoading } from './ButtonLoading';
import { CoinAmount } from './CoinAmount';
import { exactCoins } from '../../utils/coins';
import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { FaCoins } from 'react-icons/fa6';
import { useSettings } from '../../context/SettingsContext';
import type { ShopItem } from '../../types';

export const PurchaseActionButton: React.FC<{ busy: boolean; label: string; loadingLabel: string; onConfirm: () => void }> = ({ busy, label, loadingLabel, onConfirm }) => (
  <button type="button" disabled={busy} aria-busy={busy} onClick={onConfirm} className="btn-chess-primary flex-1 rounded-lg py-2 disabled:opacity-70">{busy ? <ButtonLoading label={loadingLabel} /> : label}</button>
);

export const PurchaseConfirm: React.FC<{ item: ShopItem | null; busy: boolean; onClose: () => void; onConfirm: () => void }> = ({ item, busy, onClose, onConfirm }) => {
  const { lang, t } = useSettings();
  const title = lang === 'uz' ? 'Xaridni tasdiqlang' : lang === 'ru' ? 'Подтвердите покупку' : 'Confirm purchase';
  const description = lang === 'uz' ? 'Ushbu buyumni sotib olasizmi?' : lang === 'ru' ? 'Купить этот предмет?' : 'Buy this item?';
  return <Dialog.Root open={Boolean(item)} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[200] bg-black/70" /><Dialog.Content onEscapeKeyDown={(event) => event.stopPropagation()} className="fixed left-1/2 top-1/2 z-[201] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl apk-surface p-5 shadow-2xl focus:outline-none">
      <Dialog.Title className="text-lg font-black txt-primary">{title}</Dialog.Title>
      <Dialog.Description className="mt-2 text-sm txt-muted">{description}</Dialog.Description>
      <div className="mt-4 flex items-center gap-2 font-black text-amber-500"><FaCoins /> {item && <><CoinAmount value={item.priceCoins} /> {item.priceCoins >= 10000 && <span className="text-xs txt-muted">({exactCoins(item.priceCoins)})</span>}</>}</div>
      <div className="mt-5 flex gap-2"><button type="button" disabled={busy} onClick={onClose} className="btn-chess-secondary flex-1 rounded-lg py-2">{t.common.cancel}</button><PurchaseActionButton busy={busy} label={t.shop.buy} loadingLabel={t.common.loading} onConfirm={onConfirm} /></div>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
};
