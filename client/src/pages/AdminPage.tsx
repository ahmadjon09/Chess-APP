import React, { useEffect, useMemo, useState } from 'react';
import { FaCoins } from 'react-icons/fa6';
import {
  RiAddLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiEditLine,
  RiForbidLine,
  RiImageAddLine,
  RiRefreshLine,
  RiSearchLine,
  RiShieldKeyholeLine,
  RiUserSettingsLine,
} from 'react-icons/ri';
import useSWR from 'swr';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AvatarWithFrame, UserIdentity, UsernameStyled } from '../components/common/UserIdentity';
import { LoadingSkeleton } from '../components/common/LoadingState';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import type { AdminReport, ShopItem } from '../types';
import { apiFetch } from '../utils/api';
import { cacheImageAssets } from '../utils/offlineDb';

interface AdminUserRow {
  id: string;
  username: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  equippedFrame: ShopItem | null;
  equippedEffect: ShopItem | null;
  equippedAvatar?: ShopItem | null;
  role: 'user' | 'admin';
  isBanned: boolean;
  banReason: string | null;
  coins: number;
  rating: number;
  gamesPlayed: number;
  gamesWon: number;
  lastSeenAt: string;
  createdAt: string;
}

interface AdminAnalytics {
  totalUsers: number;
  dau: number;
  wau: number;
  totalGames: number;
  gamesToday: number;
  coinsSpentInShop: number;
  pendingReports: number;
  flaggedGames: number;
  activeLiveGames: number;
  onlineConnections: number;
}

type AdminTab = 'analytics' | 'users' | 'shopMgr' | 'moderation';
type UserFilter = 'all' | 'banned' | 'admins';
type ShopFilter = 'all' | 'frame' | 'effect' | 'avatar' | 'inactive';
type FrameShape = NonNullable<ShopItem['frameShape']>;

interface ShopEditDraft {
  nameEn: string;
  nameUz: string;
  nameRu: string;
  priceCoins: string;
  frameShape: FrameShape;
}

const MAX_FRAME_BYTES = 5 * 1024 * 1024;
const FRAME_MIMES = new Set(['image/png', 'image/apng', 'image/gif', 'image/webp']);
const FRAME_SHAPES: FrameShape[] = ['rectangular', 'chamfered', 'ornate', 'pixel'];

export const AdminPage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useSettings();
  const { pushToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const { section, itemId } = useParams<{ section?: string; itemId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const tab: AdminTab = section === 'users' ? 'users' : section === 'shop' ? 'shopMgr' : section === 'moderation' ? 'moderation' : 'analytics';
  const setTab = (next: AdminTab) => navigate(`/admin/${next === 'shopMgr' ? 'shop' : next}`);
  const [userSearch, setUserSearch] = useState('');
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [shopFilter, setShopFilter] = useState<ShopFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingShopItem, setEditingShopItem] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ShopEditDraft | null>(null);

  const [newNameEn, setNewNameEn] = useState('');
  const [newNameUz, setNewNameUz] = useState('');
  const [newNameRu, setNewNameRu] = useState('');
  const [newType, setNewType] = useState<'frame' | 'effect' | 'avatar'>('effect');
  const [newPrice, setNewPrice] = useState(250);
  const [newFrameShape, setNewFrameShape] = useState<FrameShape>('rectangular');
  const [newSortOrder, setNewSortOrder] = useState(99);
  const [frameImageUrl, setFrameImageUrl] = useState('/frames/registan-gold.png');
  const [uploadingFrame, setUploadingFrame] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedUserSearch(userSearch.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [userSearch]);

  const userKey = isAdmin
    ? `/api/admin/users?q=${encodeURIComponent(debouncedUserSearch)}`
    : null;
  const {
    data: usersData,
    error: usersError,
    isLoading: usersLoading,
    mutate: mutateUsers,
  } = useSWR<{ users: AdminUserRow[] }>(userKey);
  const {
    data: analytics,
    error: analyticsError,
    isLoading: analyticsLoading,
    mutate: mutateAnalytics,
  } = useSWR<AdminAnalytics>(isAdmin ? '/api/admin/analytics' : null);
  const {
    data: shopData,
    error: shopError,
    isLoading: shopLoading,
    mutate: mutateShop,
  } = useSWR<{ items: ShopItem[] }>(isAdmin ? '/api/admin/shop' : null);
  const {
    data: reportsData,
    error: reportsError,
    isLoading: reportsLoading,
    mutate: mutateReports,
  } = useSWR<{ reports: AdminReport[] }>(isAdmin ? '/api/admin/reports' : null);

  const users = usersData?.users || [];
  const items = shopData?.items || [];
  const reports = reportsData?.reports || [];

  useEffect(() => {
    if (!itemId || section !== 'shop') {
      setEditingShopItem(null);
      setEditDraft(null);
      return;
    }
    if (editingShopItem === itemId) return;
    const item = shopData?.items.find((entry) => entry.id === itemId);
    if (!item) return;
    setShopFilter('all');
    setEditingShopItem(item.id);
    setEditDraft({ nameEn: item.nameEn, nameUz: item.nameUz, nameRu: item.nameRu, priceCoins: String(item.priceCoins), frameShape: item.frameShape || 'rectangular' });
  }, [itemId, section, shopData, editingShopItem]);

  const closeItemEditor = () => {
    if (location.state?.fromShop && window.history.state?.idx > 0) navigate(-1);
    else navigate('/admin/shop', { replace: true });
  };

  const filteredUsers = useMemo(
    () =>
      users.filter((item) =>
        userFilter === 'banned'
          ? item.isBanned
          : userFilter === 'admins'
            ? item.role === 'admin'
            : true
      ),
    [users, userFilter]
  );
  const filteredItems = useMemo(
    () =>
      items.filter((item) =>
        shopFilter === 'frame' || shopFilter === 'effect' || shopFilter === 'avatar'
          ? item.type === shopFilter
          : shopFilter === 'inactive'
            ? !item.isActive
            : true
      ),
    [items, shopFilter]
  );

  useEffect(() => {
    if (usersData?.users) {
      cacheImageAssets(
        usersData.users.flatMap((item) => [
          item.avatarUrl,
          item.equippedAvatar?.imageUrl,
          item.equippedFrame?.imageUrl,
          item.equippedEffect?.imageUrl,
        ])
      );
    }
  }, [usersData]);

  useEffect(() => {
    if (shopData?.items) cacheImageAssets(shopData.items.map((item) => item.imageUrl));
  }, [shopData]);

  const refreshAll = async () => {
    await Promise.all([mutateAnalytics(), mutateUsers(), mutateShop(), mutateReports()]);
  };

  const updateUser = async (id: string, patch: Record<string, unknown>) => {
    setBusyId(`user:${id}`);
    try {
      await apiFetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      pushToast(t.common.save, 'success');
      await Promise.all([mutateUsers(), mutateAnalytics()]);
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const updateShopItem = async (
    id: string,
    patch: Record<string, unknown>,
    success = t.common.save
  ): Promise<boolean> => {
    setBusyId(`shop:${id}`);
    try {
      await apiFetch(`/api/admin/shop/items/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      pushToast(success, 'success');
      await Promise.all([mutateShop(), mutateUsers()]);
      return true;
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleCosmeticFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
    itemId?: string
  ) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const isAvatarUpload = itemId
      ? items.find((item) => item.id === itemId)?.type === 'avatar'
      : newType === 'avatar';
    if (file.size > MAX_FRAME_BYTES) {
      pushToast(isAvatarUpload ? t.admin.avatarTooLarge : t.admin.frameTooLarge, 'error');
      return;
    }
    if (isAvatarUpload ? file.type && file.type !== 'image/gif' : file.type && !FRAME_MIMES.has(file.type)) {
      pushToast(isAvatarUpload ? t.admin.unsupportedShopAvatar : t.admin.unsupportedFrame, 'error');
      return;
    }

    setUploadingFrame(true);
    setBusyId(itemId ? `shop:${itemId}` : 'new-frame');
    try {
      // Send the original file bytes unchanged; the server enforces GIF/150x150 for shop avatars.
      const form = new FormData();
      form.append(isAvatarUpload ? 'avatar' : 'frame', file, file.name || (isAvatarUpload ? 'avatar.gif' : 'frame'));
      const uploadPath = isAvatarUpload ? '/api/admin/shop/upload-avatar' : '/api/admin/shop/upload';
      const uploaded = await apiFetch<{ url: string }>(uploadPath, {
        method: 'POST',
        body: form,
      });
      const successMessage = isAvatarUpload ? t.admin.avatarUploadSuccess : t.admin.frameUploadSuccess;

      if (itemId) {
        await apiFetch(`/api/admin/shop/items/${itemId}`, {
          method: 'PATCH',
          body: JSON.stringify({ imageUrl: uploaded.url }),
        });
        await mutateShop();
        pushToast(successMessage, 'success');
      } else {
        setFrameImageUrl(uploaded.url);
        pushToast(successMessage, 'success');
      }
    } catch (err: any) {
      const message =
        err?.message === 'FRAME_DIMENSIONS_INVALID'
          ? t.admin.frameDimensionsError
          : err?.message === 'AVATAR_DIMENSIONS_INVALID'
            ? t.admin.avatarDimensionsError
            : err?.message === 'AVATAR_GIF_REQUIRED'
              ? t.admin.unsupportedShopAvatar
              : err?.message === 'AVATAR_GIF_NOT_ANIMATED'
                ? t.admin.avatarMustAnimate
                : err?.message === 'LIMIT_FILE_SIZE'
                ? isAvatarUpload ? t.admin.avatarTooLarge : t.admin.frameTooLarge
                : err?.message || t.common.error;
      pushToast(message, 'error');
    } finally {
      setUploadingFrame(false);
      setBusyId(null);
    }
  };

  const createItem = async (event: React.FormEvent) => {
    event.preventDefault();
    if ((newType === 'frame' || newType === 'avatar') && !frameImageUrl) {
      pushToast(newType === 'avatar' ? t.admin.avatarDimensionsError : t.admin.frameDimensionsError, 'error');
      return;
    }
    setBusyId('new-item');
    try {
      await apiFetch('/api/admin/shop/items', {
        method: 'POST',
        body: JSON.stringify({
          type: newType,
          nameEn: newNameEn.trim(),
          nameUz: newNameUz.trim() || newNameEn.trim(),
          nameRu: newNameRu.trim() || newNameEn.trim(),
          descriptionEn: 'Custom shop cosmetic',
          descriptionUz: 'Maxsus bezak',
          descriptionRu: 'Особое оформление',
          priceCoins: Number(newPrice),
          imageUrl: newType === 'frame' || newType === 'avatar' ? frameImageUrl : null,
          frameShape: newType === 'frame' ? newFrameShape : null,
          cssClass: newType === 'effect' ? 'fx-gold-shimmer' : newType === 'avatar' ? 'avatar-custom' : null,
          cssConfig: newType === 'effect' ? { animation: 'shimmer' } : {},
          sortOrder: Number(newSortOrder),
        }),
      });
      setNewNameEn('');
      setNewNameUz('');
      setNewNameRu('');
      pushToast(t.common.save, 'success');
      await Promise.all([mutateShop(), mutateAnalytics()]);
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const startEditingItem = (item: ShopItem) => {
    navigate(`/admin/shop/${encodeURIComponent(item.id)}/edit`, { state: { fromShop: true } });
  };

  const saveItemDraft = async (item: ShopItem) => {
    if (!editDraft) return;
    const priceCoins = Number(editDraft.priceCoins);
    if (!Number.isInteger(priceCoins) || priceCoins < 0 || priceCoins > 1_000_000) {
      pushToast(t.common.error, 'error');
      return;
    }
    const saved = await updateShopItem(
      item.id,
      {
        nameEn: editDraft.nameEn.trim(),
        nameUz: editDraft.nameUz.trim(),
        nameRu: editDraft.nameRu.trim(),
        priceCoins,
        ...(item.type === 'frame' ? { frameShape: editDraft.frameShape } : {}),
      },
      t.common.save
    );
    if (saved) {
      closeItemEditor();
    }
  };

  const deleteItem = async (item: ShopItem) => {
    if (!window.confirm(`${t.admin.deleteConfirm} (${item.nameEn})`)) return;
    setBusyId(`shop:${item.id}`);
    try {
      await apiFetch(`/api/admin/shop/items/${item.id}`, { method: 'DELETE' });
      pushToast(t.common.delete, 'success');
      if (itemId === item.id) closeItemEditor();
      await Promise.all([mutateShop(), mutateUsers()]);
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const resolveReport = async (
    report: AdminReport,
    status: 'dismissed' | 'actioned',
    action: 'none' | 'ban_user'
  ) => {
    setBusyId(`report:${report.id}`);
    try {
      await apiFetch(`/api/admin/reports/${report.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          action,
          reportedUserId: report.reportedUserId,
          adminNotes: 'Reviewed by Farzin Admin',
        }),
      });
      pushToast(t.admin.resolve, 'success');
      await Promise.all([mutateReports(), mutateAnalytics(), mutateUsers()]);
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (!user || !isAdmin) {
    return (
      <div className="max-w-md mx-auto rounded-xl apk-surface p-8 text-center my-8">
        <RiShieldKeyholeLine className="h-10 w-10 text-rose-500 mx-auto mb-3" />
        <h1 className="text-lg font-bold txt-primary">Admin access required</h1>
      </div>
    );
  }

  const tabs: AdminTab[] = ['analytics', 'users', 'shopMgr', 'moderation'];
  const metrics = analytics
    ? [
        { label: t.admin.totalUsers, value: analytics.totalUsers },
        { label: t.admin.dau, value: analytics.dau },
        { label: t.admin.wau, value: analytics.wau },
        { label: t.admin.totalGames, value: analytics.totalGames },
        { label: t.admin.gamesToday, value: analytics.gamesToday },
        { label: t.admin.liveGames, value: analytics.activeLiveGames },
        { label: t.admin.onlineConnections, value: analytics.onlineConnections },
        { label: t.admin.shopSpend, value: analytics.coinsSpentInShop },
        { label: t.admin.pendingReports, value: analytics.pendingReports },
        { label: t.admin.flaggedGames, value: analytics.flaggedGames },
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="flex items-center gap-2 text-2xl font-black text-amber-500">
          <RiShieldKeyholeLine />
          {t.admin.title}
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => refreshAll().catch(() => pushToast(t.common.error, 'error'))}
            className="inline-flex items-center gap-1.5 rounded-lg apk-surface px-3 py-2 text-xs font-bold txt-secondary hover:txt-primary"
          >
            <RiRefreshLine className="h-4 w-4" /> {t.admin.refresh}
          </button>
          <nav className="flex max-w-full gap-1 overflow-x-auto rounded-lg apk-surface p-1 text-xs font-bold">
            {tabs.map((adminTab) => (
              <button
                key={adminTab}
                type="button"
                onClick={() => setTab(adminTab)}
                className={`shrink-0 rounded-md px-3 py-1.5 transition ${
                  tab === adminTab ? 'bg-amber-400 text-neutral-950' : 'txt-muted hover:txt-primary'
                }`}
              >
                {t.admin[adminTab]}
              </button>
            ))}
          </nav>
        </div>
      </div>

      {tab === 'analytics' && (
        analyticsLoading && !analytics ? (
          <LoadingSkeleton count={5} variant="cards" />
        ) : analyticsError && !analytics ? (
          <button
            type="button"
            onClick={() => mutateAnalytics()}
            className="w-full rounded-xl apk-surface p-8 text-sm txt-muted"
          >
            {t.common.error}
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {metrics.map((metric) => (
              <div key={metric.label} className="rounded-xl apk-surface p-4">
                <div className="text-[11px] txt-muted">{metric.label}</div>
                <div className="mt-1 font-mono text-2xl font-black text-[#81B64C]">
                  {metric.value ?? 0}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'users' && (
        <section className="overflow-hidden rounded-xl apk-surface">
          <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] p-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="relative block w-full sm:max-w-sm">
              <RiSearchLine className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 txt-muted" />
              <input
                type="search"
                value={userSearch}
                onChange={(event) => setUserSearch(event.target.value)}
                placeholder={t.admin.searchUsers}
                className="w-full rounded-lg apk-input py-2 pl-9 pr-3 text-xs"
              />
            </label>
            <div className="flex gap-1 overflow-x-auto rounded-lg apk-elevated p-1 text-[11px] font-bold">
              {(
                [
                  ['all', t.admin.allUsers],
                  ['banned', t.admin.bannedUsers],
                  ['admins', t.admin.adminsOnly],
                ] as const
              ).map(([filter, label]) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setUserFilter(filter)}
                  className={`shrink-0 rounded-md px-2.5 py-1.5 ${
                    userFilter === filter ? 'bg-[#81B64C] text-white' : 'txt-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {usersLoading && !usersData ? (
            <div className="p-3"><LoadingSkeleton count={5} /></div>
          ) : usersError && !usersData ? (
            <button
              type="button"
              onClick={() => mutateUsers()}
              className="w-full p-8 text-sm txt-muted"
            >
              {t.common.error}
            </button>
          ) : filteredUsers.length === 0 ? (
            <p className="p-8 text-center text-sm txt-muted">{t.admin.noUsers}</p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {filteredUsers.map((adminUser) => {
                const rowBusy = busyId === `user:${adminUser.id}`;
                return (
                  <div
                    key={adminUser.id}
                    className="flex flex-col gap-3 p-3.5 text-xs lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                      <UserIdentity
                        displayName={adminUser.displayName}
                        username={adminUser.username}
                        avatarUrl={adminUser.avatarUrl}
                        avatarItem={adminUser.equippedAvatar}
                        rating={adminUser.rating}
                        frame={adminUser.equippedFrame}
                        effect={adminUser.equippedEffect}
                        size="md"
                      />
                      <div className="min-w-0 sm:pl-2">
                        <div className="truncate txt-muted">
                          {t.admin.email}: {adminUser.email}
                        </div>
                        <div className="mt-0.5 font-mono txt-muted">
                          {t.admin.gamesPlayed}: {adminUser.gamesPlayed} • {t.status.coins}: {adminUser.coins} • {adminUser.role}
                        </div>
                        {adminUser.banReason && adminUser.isBanned && (
                          <div className="mt-0.5 truncate text-rose-400">{adminUser.banReason}</div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 lg:justify-end">
                      {adminUser.isBanned && (
                        <span className="inline-flex items-center rounded bg-rose-500/20 px-2 py-1 font-bold text-rose-500">
                          BANNED
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => updateUser(adminUser.id, { coinsDelta: 100 })}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 font-bold text-amber-500 disabled:opacity-50"
                      >
                        <FaCoins className="h-3 w-3" /> {t.admin.grantCoins}
                      </button>
                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => updateUser(adminUser.id, { rating: Math.max(400, adminUser.rating - 50) })}
                        className="rounded-md apk-elevated px-2.5 py-1 font-bold txt-primary disabled:opacity-50"
                      >
                        -50 Elo
                      </button>
                      <button
                        type="button"
                        disabled={rowBusy || adminUser.id === user.id}
                        onClick={() => updateUser(adminUser.id, { role: adminUser.role === 'admin' ? 'user' : 'admin' })}
                        className="inline-flex items-center gap-1 rounded-md apk-elevated px-2.5 py-1 font-bold txt-primary disabled:opacity-50"
                      >
                        <RiUserSettingsLine className="h-3.5 w-3.5" />
                        {adminUser.role === 'admin' ? t.admin.removeAdmin : t.admin.makeAdmin}
                      </button>
                      <button
                        type="button"
                        disabled={rowBusy || adminUser.id === user.id}
                        onClick={() => updateUser(adminUser.id, { isBanned: !adminUser.isBanned })}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold disabled:opacity-50 ${
                          adminUser.isBanned
                            ? 'bg-[#81B64C]/20 text-[#81B64C]'
                            : 'bg-rose-500/20 text-rose-500'
                        }`}
                      >
                        <RiForbidLine className="h-3.5 w-3.5" />
                        {adminUser.isBanned ? t.admin.unban : t.admin.ban}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'shopMgr' && (
        <div className="space-y-4">
          <form
            onSubmit={createItem}
            className="grid grid-cols-1 gap-2 rounded-xl apk-surface p-4 text-xs sm:grid-cols-2 xl:grid-cols-6"
          >
            <input
              required
              minLength={2}
              maxLength={80}
              placeholder="Name (EN)"
              value={newNameEn}
              onChange={(event) => setNewNameEn(event.target.value)}
              className="rounded-lg apk-input px-3 py-2"
            />
            <input
              minLength={2}
              maxLength={80}
              placeholder="Name (UZ)"
              value={newNameUz}
              onChange={(event) => setNewNameUz(event.target.value)}
              className="rounded-lg apk-input px-3 py-2"
            />
            <input
              minLength={2}
              maxLength={80}
              placeholder="Name (RU)"
              value={newNameRu}
              onChange={(event) => setNewNameRu(event.target.value)}
              className="rounded-lg apk-input px-3 py-2"
            />
            <select
              value={newType}
              onChange={(event) => {
                const type = event.target.value as 'frame' | 'effect' | 'avatar';
                setNewType(type);
                setFrameImageUrl(type === 'frame' ? '/frames/registan-gold.png' : '');
              }}
              className="rounded-lg apk-input px-3 py-2"
            >
              <option value="effect">Username effect</option>
              <option value="frame">Avatar frame</option>
              <option value="avatar">Animated avatar</option>
            </select>
            <label className="flex items-center gap-2 rounded-lg apk-input px-3 py-2">
              <span className="shrink-0">{t.status.coins}</span>
              <input
                type="number"
                min={0}
                max={1_000_000}
                value={newPrice}
                onChange={(event) => setNewPrice(Number(event.target.value))}
                className="min-w-0 w-full bg-transparent font-mono outline-none"
              />
            </label>
            <label className="flex items-center gap-2 rounded-lg apk-input px-3 py-2">
              <span className="shrink-0">#</span>
              <input
                type="number"
                min={0}
                value={newSortOrder}
                onChange={(event) => setNewSortOrder(Number(event.target.value))}
                aria-label={t.admin.sortOrder}
                className="min-w-0 w-full bg-transparent font-mono outline-none"
              />
            </label>

            {(newType === 'frame' || newType === 'avatar') && (
              <div className="flex flex-col gap-2 sm:col-span-2 xl:col-span-3">
                <div className="flex flex-wrap items-center gap-2">
                  {newType === 'frame' && (
                    <select
                      value={newFrameShape}
                      onChange={(event) => setNewFrameShape(event.target.value as FrameShape)}
                      aria-label={t.admin.frameShape}
                      className="min-w-0 flex-1 rounded-lg apk-input px-3 py-2"
                    >
                      {FRAME_SHAPES.map((shape) => <option key={shape} value={shape}>{shape}</option>)}
                    </select>
                  )}
                  <label className="btn-chess-secondary inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 font-bold">
                    <RiImageAddLine className="h-4 w-4" />
                    {uploadingFrame && !busyId?.startsWith('shop:')
                      ? t.common.loading
                      : newType === 'avatar' ? t.admin.uploadAvatar150 : t.admin.uploadFrame150}
                    <input
                      type="file"
                      accept={newType === 'avatar' ? 'image/gif,.gif' : 'image/png,image/apng,image/gif,image/webp'}
                      onChange={(event) => handleCosmeticFile(event)}
                      className="hidden"
                    />
                  </label>
                  <span className="text-[10px] txt-muted">
                    {newType === 'avatar' ? t.admin.avatarUploadHint : t.admin.frameUploadHint}
                  </span>
                </div>
                {frameImageUrl && (
                  <div className="flex items-center gap-3 rounded-lg apk-elevated p-2">
                    {newType === 'frame' ? (
                      <AvatarWithFrame
                        avatarUrl={user.avatarUrl}
                        avatarItem={user.equippedAvatar}
                        displayName={user.displayName}
                        frame={{
                          id: 'new-frame-preview',
                          slug: 'new-frame-preview',
                          type: 'frame',
                          nameEn: newNameEn || 'Preview',
                          nameUz: newNameUz || 'Preview',
                          nameRu: newNameRu || 'Preview',
                          descriptionEn: '', descriptionUz: '', descriptionRu: '',
                          priceCoins: newPrice,
                          imageUrl: frameImageUrl,
                          frameShape: newFrameShape,
                          cssClass: null, cssConfig: {}, isActive: true, sortOrder: newSortOrder,
                        }}
                        size="sm"
                      />
                    ) : (
                      <AvatarWithFrame
                        avatarUrl={frameImageUrl}
                        displayName={user.displayName}
                        frame={user.equippedFrame}
                        size="sm"
                      />
                    )}
                    <span className="min-w-0 truncate text-[10px] txt-muted">{frameImageUrl}</span>
                  </div>
                )}
              </div>
            )}
            <button
              type="submit"
              disabled={busyId === 'new-item' || ((newType === 'frame' || newType === 'avatar') && !frameImageUrl)}
              className="btn-chess-primary inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 font-extrabold disabled:opacity-50"
            >
              <RiAddLine className="h-4 w-4" />
              {busyId === 'new-item' ? t.common.loading : t.admin.addItem}
            </button>
          </form>

          <section className="overflow-hidden rounded-xl apk-surface">
            <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] p-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-sm font-extrabold txt-primary">{t.admin.shopMgr} ({items.length})</h2>
              <div className="flex gap-1 overflow-x-auto rounded-lg apk-elevated p-1 text-[11px] font-bold">
                {(
                  [
                    ['all', t.admin.allItems],
                    ['frame', t.admin.framesOnly],
                    ['effect', t.admin.effectsOnly],
                    ['avatar', t.admin.avatarsOnly],
                    ['inactive', t.admin.inactiveOnly],
                  ] as const
                ).map(([filter, label]) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setShopFilter(filter)}
                    className={`shrink-0 rounded-md px-2.5 py-1.5 ${
                      shopFilter === filter ? 'bg-[#81B64C] text-white' : 'txt-muted'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {shopLoading && !shopData ? (
              <div className="p-3"><LoadingSkeleton count={4} /></div>
            ) : shopError && !shopData ? (
              <button type="button" onClick={() => mutateShop()} className="w-full p-8 text-sm txt-muted">
                {t.common.error}
              </button>
            ) : filteredItems.length === 0 ? (
              <p className="p-8 text-center text-sm txt-muted">{t.admin.noItems}</p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {filteredItems.map((item) => {
                  const rowBusy = busyId === `shop:${item.id}`;
                  const editing = editingShopItem === item.id && editDraft;
                  return (
                    <article key={item.id} className="p-3.5">
                      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div className="flex min-w-0 items-center gap-3">
                          {item.type === 'frame' ? (
                            <AvatarWithFrame
                              avatarUrl={user.avatarUrl}
                              avatarItem={user.equippedAvatar}
                              displayName={user.displayName}
                              frame={item}
                              size="md"
                            />
                          ) : item.type === 'avatar' ? (
                            <AvatarWithFrame
                              avatarUrl={item.imageUrl}
                              displayName={item.nameEn}
                              frame={user.equippedFrame}
                              size="md"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg apk-elevated">
                              <UsernameStyled displayName={user.displayName || 'Farzin'} effect={item} className="max-w-10 text-[10px]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 font-bold txt-primary">
                              <span>{item.nameEn}</span>
                              <span className={`rounded px-1.5 py-0.5 text-[9px] uppercase ${item.isActive ? 'bg-[#81B64C]/20 text-[#81B64C]' : 'bg-neutral-500/20 txt-muted'}`}>
                                {item.isActive ? t.admin.active : t.admin.inactive}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10px] txt-muted">
                              {item.type} • {item.slug} • {item.priceCoins} {t.status.coins}
                            </div>
                            {(item.type === 'frame' || item.type === 'avatar') && item.imageUrl && (
                              <div className="mt-0.5 max-w-full truncate text-[10px] txt-muted">{item.imageUrl}</div>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 md:justify-end">
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => {
                              if (editing) {
                                closeItemEditor();
                              } else startEditingItem(item);
                            }}
                            className="inline-flex items-center gap-1 rounded-md apk-elevated px-2.5 py-1.5 font-bold txt-primary disabled:opacity-50"
                          >
                            <RiEditLine className="h-3.5 w-3.5" /> {editing ? t.common.cancel : t.admin.edit}
                          </button>
                          {(item.type === 'frame' || item.type === 'avatar') && (
                            <label className={`inline-flex cursor-pointer items-center gap-1 rounded-md apk-elevated px-2.5 py-1.5 font-bold txt-primary ${rowBusy ? 'pointer-events-none opacity-50' : ''}`}>
                              <RiImageAddLine className="h-3.5 w-3.5" />{' '}
                              {uploadingFrame && busyId === `shop:${item.id}`
                                ? t.common.loading
                                : item.type === 'avatar' ? t.admin.uploadAvatar150 : t.admin.uploadFrame150}
                              <input
                                type="file"
                                accept={item.type === 'avatar' ? 'image/gif,.gif' : 'image/png,image/apng,image/gif,image/webp'}
                                onChange={(event) => handleCosmeticFile(event, item.id)}
                                className="hidden"
                                disabled={rowBusy}
                              />
                            </label>
                          )}
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => updateShopItem(item.id, { isActive: !item.isActive }, item.isActive ? t.admin.deactivate : t.admin.activate)}
                            className={`rounded-md px-2.5 py-1.5 font-bold disabled:opacity-50 ${item.isActive ? 'bg-amber-500/15 text-amber-500' : 'bg-[#81B64C]/20 text-[#81B64C]'}`}
                          >
                            {item.isActive ? t.admin.deactivate : t.admin.activate}
                          </button>
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => deleteItem(item)}
                            className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2.5 py-1.5 font-bold text-rose-500 disabled:opacity-50"
                          >
                            <RiDeleteBinLine className="h-3.5 w-3.5" /> {t.common.delete}
                          </button>
                        </div>
                      </div>

                      {editing && editDraft && (
                        <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg apk-elevated p-3 sm:grid-cols-2 xl:grid-cols-5">
                          <input
                            value={editDraft.nameEn}
                            onChange={(event) => setEditDraft({ ...editDraft, nameEn: event.target.value })}
                            aria-label="Name (EN)"
                            className="rounded-md apk-input px-2.5 py-2 text-xs"
                          />
                          <input
                            value={editDraft.nameUz}
                            onChange={(event) => setEditDraft({ ...editDraft, nameUz: event.target.value })}
                            aria-label="Name (UZ)"
                            className="rounded-md apk-input px-2.5 py-2 text-xs"
                          />
                          <input
                            value={editDraft.nameRu}
                            onChange={(event) => setEditDraft({ ...editDraft, nameRu: event.target.value })}
                            aria-label="Name (RU)"
                            className="rounded-md apk-input px-2.5 py-2 text-xs"
                          />
                          <input
                            type="number"
                            min={0}
                            max={1_000_000}
                            value={editDraft.priceCoins}
                            onChange={(event) => setEditDraft({ ...editDraft, priceCoins: event.target.value })}
                            aria-label={t.status.coins}
                            className="rounded-md apk-input px-2.5 py-2 font-mono text-xs"
                          />
                          {item.type === 'frame' && (
                            <select
                              value={editDraft.frameShape}
                              onChange={(event) => setEditDraft({ ...editDraft, frameShape: event.target.value as FrameShape })}
                              aria-label={t.admin.frameShape}
                              className="rounded-md apk-input px-2.5 py-2 text-xs"
                            >
                              {FRAME_SHAPES.map((shape) => <option key={shape} value={shape}>{shape}</option>)}
                            </select>
                          )}
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => saveItemDraft(item)}
                            className="btn-chess-primary rounded-md px-3 py-2 text-xs font-extrabold disabled:opacity-50"
                          >
                            {rowBusy ? t.common.loading : t.common.save}
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'moderation' && (
        <section className="overflow-hidden rounded-xl apk-surface divide-y divide-[var(--border-hairline)]">
          {reportsLoading && !reportsData ? (
            <div className="p-3"><LoadingSkeleton count={4} /></div>
          ) : reportsError && !reportsData ? (
            <button type="button" onClick={() => mutateReports()} className="w-full p-8 text-sm txt-muted">
              {t.common.error}
            </button>
          ) : reports.length === 0 ? (
            <p className="p-8 text-center text-sm txt-muted">{t.admin.noReports}</p>
          ) : (
            reports.map((report) => {
              const reportBusy = busyId === `report:${report.id}`;
              return (
                <div
                  key={report.id}
                  className="flex flex-col gap-3 p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="font-bold txt-primary">
                      @{report.reportedUsername} — <span className="text-amber-500">{report.category}</span>
                    </div>
                    <div className="mt-0.5 break-words txt-muted">
                      {report.status} • {report.details}
                    </div>
                    <div className="mt-1 font-mono text-[10px] txt-muted">
                      {report.reporterUsername} · {new Date(report.createdAt).toLocaleString()}
                    </div>
                  </div>
                  {report.status === 'pending' && (
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        disabled={reportBusy}
                        onClick={() => resolveReport(report, 'dismissed', 'none')}
                        className="inline-flex items-center gap-1 rounded-md apk-elevated px-3 py-1.5 font-bold txt-primary disabled:opacity-50"
                      >
                        <RiCheckLine /> {t.admin.dismiss}
                      </button>
                      <button
                        type="button"
                        disabled={reportBusy}
                        onClick={() => resolveReport(report, 'actioned', 'ban_user')}
                        className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 px-3 py-1.5 font-bold text-rose-500 disabled:opacity-50"
                      >
                        <RiForbidLine /> {t.admin.banCheater}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}
    </div>
  );
};
