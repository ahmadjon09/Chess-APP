import { BackgroundImage } from '../common/BackgroundImage';
import { ButtonLoading } from '../common/ButtonLoading';
import { CoinAmount } from '../common/CoinAmount';
import { formatCoins } from '../../utils/coins';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FaCoins } from 'react-icons/fa6';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import type { ShopItem, UserProfile } from '../../types';
import useSWR from 'swr';
import { apiFetch, resolveAssetUrl } from '../../utils/api';
import { getOfflineCache, setOfflineCache } from '../../utils/offlineDb';
import { LoadingState } from '../common/LoadingState';
import { UserIdentity } from '../common/UserIdentity';
import { RouteModal } from '../layout/RouteModal';
import { PurchaseConfirm } from '../common/PurchaseConfirm';
import { withEquippedItem } from '../../utils/equipShopItem';

export const ShopItemModal: React.FC = () => {
  const { itemId } = useParams<{ itemId: string }>();
  const { user, setUserState } = useAuth();
  const { t, isOnline } = useSettings();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [cachedItems, setCachedItems] = useState<ShopItem[]>([]);
  const { data: shopData, error, isLoading, mutate } = useSWR<{ items: ShopItem[] }>('/api/shop');
  const items = shopData?.items || (cachedItems.length > 0 ? cachedItems : user?.ownedItems || []);
  const item = items.find((shopItem) => shopItem.id === itemId) || null;

  useEffect(() => {
    getOfflineCache<ShopItem[]>('shop_items').then((cached) => {
      if (Array.isArray(cached)) setCachedItems(cached);
    });
  }, []);

  useEffect(() => {
    if (shopData?.items) {
      setCachedItems(shopData.items);
      setOfflineCache('shop_items', shopData.items);
    }
  }, [shopData]);

  if (!item) {
    return (
      <RouteModal title={t.shop.title} fallbackPath="/shop">
        {isLoading && !shopData && items.length === 0 ? (
          <LoadingState label={t.common.loading} />
        ) : error && items.length === 0 ? (
          <button
            type="button"
            onClick={() => mutate()}
            className="w-full py-8 text-center text-sm txt-muted"
          >
            {t.common.error} · {t.common.retry}
          </button>
        ) : (
          <p className="py-8 text-center text-sm txt-muted">{t.shop.empty}</p>
        )}
      </RouteModal>
    );
  }

  const isOwned = Boolean(user?.ownedItemIds.includes(item.id));
  const isEquipped =
    user?.equippedFrameId === item.id ||
    user?.equippedEffectId === item.id ||
    user?.equippedAvatarId === item.id ||
    user?.equippedBackgroundId === item.id;

  const handleBuy = async () => {
    if (!user) {
      navigate('/auth/login');
      return;
    }
    if (!isOnline) {
      pushToast(t.shop.offlineReadOnly, 'error');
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
      setConfirming(false);
    }
  };

  const handleEquip = async (equip: boolean) => {
    if (!user || !isOnline) return;
    setBusy(true);
    setUserState(withEquippedItem(user, item, equip));
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/users/me/equip', {
        method: 'POST',
        body: JSON.stringify({ type: item.type, itemId: equip ? item.id : null }),
      });
      setUserState(res.user);
    } catch (err: any) {
      setUserState(user);
      pushToast(err?.message || t.common.error, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <RouteModal
      title={t.shop.title}
      fallbackPath="/shop"
    >
      <PurchaseConfirm item={confirming ? item : null} busy={busy} onClose={() => setConfirming(false)} onConfirm={handleBuy} />
      <div className="space-y-5">
        <div className="rounded-xl apk-elevated p-5 flex flex-col items-center gap-3">
          <span className="text-[11px] uppercase tracking-wider font-extrabold txt-muted">
            {t.shop.previewTitle}
          </span>
          {item.type === 'background' ? <BackgroundImage src={resolveAssetUrl(item.imageUrl)} label={t.shop.previewTitle} fit="contain" className="h-36 w-full rounded-lg" /> : item.type === 'frame' ? (
            <BackgroundImage src={resolveAssetUrl(item.imageUrl)} label={t.shop.frames} className="h-20 w-20" />
          ) : <UserIdentity
            displayName={user?.displayName || 'Farzin Grandmaster'}
            username={user?.username || 'farzin_pro'}
            avatarUrl={item.type === 'avatar' ? item.imageUrl : user?.avatarUrl}
            avatarItem={item.type === 'avatar' ? null : user?.equippedAvatar}
            rating={user?.rating || 1850}
            frame={user?.equippedFrame}
            effect={item.type === 'effect' ? item : user?.equippedEffect}
            size="lg"
          />}
        </div>

        <div className="flex items-center justify-between rounded-lg apk-elevated px-4 py-3">

          <span className="inline-flex items-center gap-1.5 font-mono text-base font-extrabold text-amber-500">
            <FaCoins className="h-4 w-4" />
            <CoinAmount value={item.priceCoins} />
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
            disabled={busy || !isOnline}
            aria-busy={busy}
            onClick={() => handleEquip(false)}
            className="w-full btn-chess-secondary rounded-lg py-3 text-sm font-bold"
          >
            {busy ? <ButtonLoading label={t.common.loading} /> : isOnline ? t.shop.unequip : t.shop.offlineReadOnly}
          </button>
        ) : isOwned ? (
          <button
            type="button"
            disabled={busy || !isOnline}
            aria-busy={busy}
            onClick={() => handleEquip(true)}
            className="w-full btn-chess-primary rounded-lg py-3 text-sm font-extrabold"
          >
            {busy ? <ButtonLoading label={t.common.loading} /> : isOnline ? t.shop.equip : t.shop.offlineReadOnly}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || !isOnline || user.coins < item.priceCoins}
            onClick={() => setConfirming(true)}
            className="w-full rounded-lg bg-amber-400 hover:bg-amber-300 border-b-[3px] border-amber-600 disabled:opacity-45 py-3 text-sm font-extrabold text-neutral-950"
          >
            {!isOnline
              ? t.shop.offlineReadOnly
              : user.coins < item.priceCoins
                ? t.shop.insufficientCoins
                : `${t.shop.buy} (${formatCoins(item.priceCoins)})`}
          </button>
        )}
      </div>
    </RouteModal>
  );
};
