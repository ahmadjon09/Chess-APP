import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaCoins } from 'react-icons/fa6';
import { RiCheckLine, RiStore2Fill } from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { getShopItemDesc, getShopItemName } from '../i18n';
import type { ShopItem, UserProfile } from '../types';
import useSWR from 'swr';
import { apiFetch } from '../utils/api';
import { cacheImageAssets, getOfflineCache, setOfflineCache } from '../utils/offlineDb';
import { LoadingSkeleton } from '../components/common/LoadingState';
import { AvatarWithFrame, UsernameStyled } from '../components/common/UserIdentity';

export const ShopPage: React.FC = () => {
  const { user, setUserState } = useAuth();
  const { t, lang, isOnline } = useSettings();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<'all' | 'frame' | 'effect' | 'avatar'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cachedItems, setCachedItems] = useState<ShopItem[]>([]);
  const { data, error, isLoading, mutate } = useSWR<{ items: ShopItem[] }>('/api/shop');
  const items = data?.items || (cachedItems.length > 0 ? cachedItems : user?.ownedItems || []);
  const visibleItems = items.filter((item) => filter === 'all' || item.type === filter);

  useEffect(() => {
    getOfflineCache<ShopItem[]>('shop_items').then((cached) => {
      if (Array.isArray(cached)) setCachedItems(cached);
    });
  }, []);

  useEffect(() => {
    if (data?.items) {
      setCachedItems(data.items);
      setOfflineCache('shop_items', data.items);
      cacheImageAssets(data.items.map((item) => item.imageUrl));
    }
  }, [data]);

  const buyOrEquip = async (item: ShopItem) => {
    if (!user) {
      navigate('/auth/login');
      return;
    }
    if (!isOnline) {
      pushToast(t.shop.offlineReadOnly, 'error');
      return;
    }
    const owned = user.ownedItemIds.includes(item.id);
    const equipped =
      user.equippedFrameId === item.id ||
      user.equippedEffectId === item.id ||
      user.equippedAvatarId === item.id;

    setBusyId(item.id);
    try {
      if (!owned) {
        const res = await apiFetch<{ user: UserProfile }>(`/api/shop/buy/${item.id}`, {
          method: 'POST',
        });
        setUserState(res.user);
        pushToast(t.shop.purchaseSuccess, 'success');
      } else {
        const res = await apiFetch<{ user: UserProfile }>('/api/users/me/equip', {
          method: 'POST',
          body: JSON.stringify({ type: item.type, itemId: equipped ? null : item.id }),
        });
        setUserState(res.user);
      }
    } catch (err: any) {
      pushToast(
        err?.message === 'INSUFFICIENT_COINS' ? t.shop.insufficientCoins : err?.message || t.common.error,
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black flex items-center gap-2 txt-primary">
            <RiStore2Fill className="text-amber-500" />
            {t.shop.title}
          </h1>
          <p className="text-xs txt-muted mt-0.5">{t.shop.subtitle}</p>
        </div>

        {user && (
          <div className="inline-flex items-center gap-2 rounded-lg apk-surface px-4 py-2">
            <FaCoins className="h-4 w-4 text-amber-500" />
            <span className="text-xs txt-muted">{t.status.coins}:</span>
            <span className="font-mono text-base font-black text-amber-500">{user.coins}</span>
            {!isOnline && <span className="text-[10px] font-semibold text-amber-500">{t.shop.offlineReadOnly}</span>}
          </div>
        )}
      </div>

      <div className="inline-grid grid-cols-4 gap-1 rounded-lg apk-surface p-1">
        {(
          [
            { id: 'all', label: t.shop.all },
            { id: 'frame', label: t.shop.frames },
            { id: 'effect', label: t.shop.effects },
            { id: 'avatar', label: t.shop.avatars },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-extrabold transition ${
              filter === tab.id ? 'bg-[#81B64C] text-white' : 'txt-muted hover:txt-primary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {isLoading && !data && items.length === 0 ? (
          <div className="col-span-full"><LoadingSkeleton count={6} variant="cards" /></div>
        ) : error && !data && items.length === 0 ? (
          <button
            type="button"
            onClick={() => mutate()}
            className="col-span-full rounded-xl apk-surface p-8 text-sm txt-muted"
          >
            {t.common.error} · {t.common.retry}
          </button>
        ) : visibleItems.length === 0 ? (
          <div className="col-span-full rounded-xl apk-surface p-8 text-center text-sm txt-muted">
            {t.shop.empty}
          </div>
        ) : visibleItems.map((item) => {
          const owned = Boolean(user?.ownedItemIds.includes(item.id));
          const equipped =
            user?.equippedFrameId === item.id ||
            user?.equippedEffectId === item.id ||
            user?.equippedAvatarId === item.id;

          return (
            <div
              key={item.id}
              className="rounded-xl apk-surface p-4 flex flex-col justify-between gap-4 hover:border-[#81B64C]/50 transition"
            >
              <div
                className="cursor-pointer space-y-3"
                onClick={() => navigate(`/shop/${item.id}`)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded apk-elevated px-2 py-0.5 text-[10px] font-bold uppercase txt-secondary">
                    {item.type === 'frame' ? t.shop.frames : item.type === 'avatar' ? t.shop.avatars : t.shop.effects}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-amber-500">
                    <FaCoins className="h-3.5 w-3.5" />
                    {item.priceCoins}
                  </span>
                </div>

                <div className="rounded-lg apk-elevated p-4 flex flex-col items-center justify-center gap-2.5 min-h-[116px]">
                  {item.type === 'frame' ? (
                    <AvatarWithFrame
                      avatarUrl={user?.avatarUrl}
                      avatarItem={user?.equippedAvatar}
                      displayName={user?.displayName || 'Farzin'}
                      frame={item}
                      size="lg"
                    />
                  ) : item.type === 'avatar' ? (
                    <AvatarWithFrame
                      avatarUrl={item.imageUrl}
                      displayName={user?.displayName || 'Farzin'}
                      frame={user?.equippedFrame}
                      size="lg"
                    />
                  ) : (
                    <div className="text-center py-4">
                      <UsernameStyled
                        displayName={user?.displayName || 'Grandmaster'}
                        effect={item}
                        className="text-xl font-black"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="font-bold text-sm txt-primary">{getShopItemName(item, lang)}</h3>
                  <p className="text-xs txt-muted mt-0.5">{getShopItemDesc(item, lang)}</p>
                </div>
              </div>

              <button
                type="button"
                disabled={busyId === item.id || !isOnline}
                onClick={() => buyOrEquip(item)}
                className={`w-full flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-extrabold transition ${
                  equipped
                    ? 'bg-[#81B64C]/20 border border-[#81B64C] text-[#81B64C]'
                    : owned
                    ? 'btn-chess-primary'
                    : 'bg-amber-400 text-neutral-950 hover:bg-amber-300 border-b-[3px] border-amber-600'
                }`}
              >
                {equipped ? (
                  <>
                    <RiCheckLine className="h-4 w-4" />
                    {t.shop.equipped}
                  </>
                ) : !user ? (
                  t.shop.loginToBuy
                ) : !isOnline ? (
                  t.shop.offlineReadOnly
                ) : owned ? (
                  t.shop.equip
                ) : (
                  `${t.shop.buy} (${item.priceCoins})`
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
