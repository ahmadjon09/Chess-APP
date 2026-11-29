import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FaCoins } from 'react-icons/fa6';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { getShopItemDesc, getShopItemName } from '../../i18n';
import type { ShopItem, UserProfile } from '../../types';
import { apiFetch } from '../../utils/api';
import { UserIdentity } from '../common/UserIdentity';
import { RouteModal } from '../layout/RouteModal';

export const ShopItemModal: React.FC = () => {
  const { itemId } = useParams<{ itemId: string }>();
  const { user, setUserState } = useAuth();
  const { t, lang } = useSettings();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [item, setItem] = useState<ShopItem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch<{ items: ShopItem[] }>('/api/shop', { skipAuth: true })
      .then((res) => {
        setItem(res.items.find((i) => i.id === itemId) || null);
      })
      .catch(() => {});
  }, [itemId]);

  if (!item) {
    return (
      <RouteModal title={t.shop.title} fallbackPath="/shop">
        <p className="text-sm txt-muted py-8 text-center">{t.common.loading}</p>
      </RouteModal>
    );
  }

  const isOwned = Boolean(user?.ownedItemIds.includes(item.id));
  const isEquipped =
    user?.equippedFrameId === item.id || user?.equippedEffectId === item.id;

  const handleBuy = async () => {
    if (!user) {
      navigate('/auth/login');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>(`/api/shop/buy/${item.id}`, {
        method: 'POST',
      });
      setUserState(res.user);
      pushToast(t.shop.purchaseSuccess, 'success');
    } catch (err: any) {
      pushToast(
        err?.message === 'INSUFFICIENT_COINS' ? t.shop.insufficientCoins : err?.message || t.common.error,
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleEquip = async (equip: boolean) => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/users/me/equip', {
        method: 'POST',
        body: JSON.stringify({ type: item.type, itemId: equip ? item.id : null }),
      });
      setUserState(res.user);
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <RouteModal
      title={getShopItemName(item, lang)}
      subtitle={getShopItemDesc(item, lang)}
      fallbackPath="/shop"
    >
      <div className="space-y-5">
        <div className="rounded-xl apk-elevated p-5 flex flex-col items-center gap-3">
          <span className="text-[11px] uppercase tracking-wider font-extrabold txt-muted">
            {t.shop.previewTitle}
          </span>
          <UserIdentity
            displayName={user?.displayName || 'Farzin Grandmaster'}
            username={user?.username || 'farzin_pro'}
            avatarUrl={user?.avatarUrl}
            rating={user?.rating || 1850}
            frame={item.type === 'frame' ? item : user?.equippedFrame}
            effect={item.type === 'effect' ? item : user?.equippedEffect}
            size="lg"
          />
        </div>

        <div className="flex items-center justify-between rounded-lg apk-elevated px-4 py-3">
          <span className="text-xs font-bold txt-muted">
            {item.type === 'frame' ? t.shop.frames : t.shop.effects}
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-base font-extrabold text-amber-500">
            <FaCoins className="h-4 w-4" />
            {item.priceCoins}
          </span>
        </div>

        {!user ? (
          <button
            type="button"
            onClick={() => navigate('/auth/login')}
            className="w-full btn-chess-primary rounded-lg py-3 text-sm font-extrabold"
          >
            {t.shop.loginToBuy}
          </button>
        ) : isEquipped ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => handleEquip(false)}
            className="w-full btn-chess-secondary rounded-lg py-3 text-sm font-bold"
          >
            {t.shop.unequip}
          </button>
        ) : isOwned ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => handleEquip(true)}
            className="w-full btn-chess-primary rounded-lg py-3 text-sm font-extrabold"
          >
            {t.shop.equip}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || user.coins < item.priceCoins}
            onClick={handleBuy}
            className="w-full rounded-lg bg-amber-400 hover:bg-amber-300 border-b-[3px] border-amber-600 disabled:opacity-45 py-3 text-sm font-extrabold text-neutral-950"
          >
            {user.coins < item.priceCoins ? t.shop.insufficientCoins : `${t.shop.buy} (${item.priceCoins})`}
          </button>
        )}
      </div>
    </RouteModal>
  );
};
