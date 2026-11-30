import { BackgroundImage } from '../components/common/BackgroundImage';
import { ButtonLoading } from '../components/common/ButtonLoading';
import { CoinAmount } from '../components/common/CoinAmount';
import { formatCoins } from '../utils/coins';
import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FaCoins } from 'react-icons/fa6';
import { RiCheckLine, RiStore2Fill } from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import type { ShopItem, UserProfile } from '../types';
import useSWR from 'swr';
import { apiFetch, resolveAssetUrl } from '../utils/api';
import { cacheImageAssets, getOfflineCache, setOfflineCache } from '../utils/offlineDb';
import { LoadingSkeleton } from '../components/common/LoadingState';
import { AvatarWithFrame, UsernameStyled } from '../components/common/UserIdentity';
import { CustomSelect } from '../components/common/CustomSelect';
import { PurchaseConfirm } from '../components/common/PurchaseConfirm';
import { withEquippedItem } from '../utils/equipShopItem';

export const ShopPage: React.FC = () => {
  const { user, setUserState } = useAuth();
  const { t, isOnline, lang } = useSettings();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [filter, setFilter] = useState<'all' | 'frame' | 'effect' | 'avatar' | 'background'>('all');
  const [sort, setSort] = useState('default');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [confirmItem, setConfirmItem] = useState<ShopItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cachedItems, setCachedItems] = useState<ShopItem[]>([]);
  const { data, error, isLoading, mutate } = useSWR<{ items: ShopItem[] }>('/api/shop');
  const items = data?.items || (cachedItems.length > 0 ? cachedItems : user?.ownedItems || []);
  const visibleItems = items.filter((item) => (filter === 'all' || item.type === filter) && (!ownedOnly || user?.ownedItemIds.includes(item.id))).slice().sort((a, b) => sort === 'asc' ? a.priceCoins - b.priceCoins : sort === 'desc' ? b.priceCoins - a.priceCoins : 0);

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
      navigate('/auth/login', { state: { backgroundLocation: location } });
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
      user.equippedAvatarId === item.id ||
      user.equippedBackgroundId === item.id;

    setBusyId(item.id);
    if (owned) setUserState(withEquippedItem(user, item, !equipped));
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
      if (owned) setUserState(user);
      pushToast(
        err?.message === 'INSUFFICIENT_COINS' ? t.shop.insufficientCoins : err?.message || t.common.error,
        'error'
      );
    } finally {
      setBusyId(null);
      setConfirmItem(null);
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
            <span className="font-mono text-base font-black text-amber-500"><CoinAmount value={user.coins} /></span>
            {!isOnline && <span className="text-[10px] font-semibold text-amber-500">{t.shop.offlineReadOnly}</span>}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 sm:inline-grid sm:grid-cols-5 gap-1 rounded-lg apk-surface p-1">
        {(
          [
            { id: 'all', label: t.shop.all },
            { id: 'frame', label: t.shop.frames },
            { id: 'effect', label: t.shop.effects },
            { id: 'avatar', label: t.shop.avatars },
            { id: 'background', label: lang === 'uz' ? 'Fonlar' : lang === 'ru' ? 'Фоны' : 'Backgrounds' },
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

      <div className="flex flex-wrap items-center gap-2">
        <CustomSelect value={sort} onChange={setSort} label={lang === 'uz' ? 'Narx bo‘yicha saralash' : lang === 'ru' ? 'Сортировка по цене' : 'Sort by price'} options={[
          { value: 'default', label: lang === 'uz' ? 'Odatiy tartib' : lang === 'ru' ? 'По умолчанию' : 'Default order' },
          { value: 'asc', label: lang === 'uz' ? 'Arzondan qimmatga' : lang === 'ru' ? 'Сначала дешевле' : 'Price: low to high' },
          { value: 'desc', label: lang === 'uz' ? 'Qimmatdan arzonga' : lang === 'ru' ? 'Сначала дороже' : 'Price: high to low' },
        ]} />
        <button type="button" aria-pressed={ownedOnly} onClick={() => setOwnedOnly(!ownedOnly)} className={`rounded-lg px-3 py-2 text-sm font-bold ${ownedOnly ? 'bg-[#81B64C] text-white' : 'apk-surface txt-primary'}`}>{lang === 'uz' ? 'Menda bor' : lang === 'ru' ? 'У меня есть' : 'Owned'}</button>
      </div>
      <PurchaseConfirm item={confirmItem} busy={Boolean(busyId)} onClose={() => setConfirmItem(null)} onConfirm={() => { if (confirmItem) void buyOrEquip(confirmItem); }} />
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-3">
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
            user?.equippedAvatarId === item.id ||
            user?.equippedBackgroundId === item.id;

          return (
            <div
              key={item.id}
              className="min-w-0 rounded-xl apk-surface p-2.5 sm:p-4 flex flex-col justify-between gap-2 sm:gap-4 hover:border-[#81B64C]/50 transition"
            >
              <div
                className="cursor-pointer space-y-3"
                onClick={() => navigate(`/shop/${item.id}`, { state: { backgroundLocation: location } })}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-amber-500">
                    <FaCoins className="h-3.5 w-3.5" />
                    <CoinAmount value={item.priceCoins} />
                  </span>
                </div>

                <div className="rounded-lg apk-elevated p-2 sm:p-4 flex flex-col items-center justify-center gap-2 min-h-[96px] sm:min-h-[116px]">
                  {item.type === 'background' ? <BackgroundImage src={resolveAssetUrl(item.imageUrl)} label={lang === 'uz' ? 'Fon' : 'Background'} fit="contain" className="h-20 w-full rounded-lg" /> : item.type === 'frame' ? (
                    <BackgroundImage src={resolveAssetUrl(item.imageUrl)} label={t.shop.frames} className="h-20 w-20" />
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
                        className="inline-block max-w-full text-sm sm:text-xl font-black"
                      />
                    </div>
                  )}
                </div>

              </div>

              <button
                type="button"
                disabled={Boolean(busyId) || !isOnline}
                aria-busy={busyId === item.id}
                onClick={() => { if (!user || owned) void buyOrEquip(item); else setConfirmItem(item); }}
                className={`w-full flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-extrabold transition ${
                  equipped
                    ? 'bg-[#81B64C]/20 border border-[#81B64C] text-[#81B64C]'
                    : owned
                    ? 'btn-chess-primary'
                    : 'bg-amber-400 text-neutral-950 hover:bg-amber-300 border-b-[3px] border-amber-600'
                }`}
              >
                {busyId === item.id ? <ButtonLoading label={t.common.loading} /> : equipped ? (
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
                  `${t.shop.buy} (${formatCoins(item.priceCoins)})`
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
