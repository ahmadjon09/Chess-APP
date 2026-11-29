import React, { useEffect, useState } from 'react';
import { FaCoins } from 'react-icons/fa6';
import { RiAddLine, RiCheckLine, RiForbidLine, RiShieldKeyholeLine } from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import type { AdminReport, ShopItem } from '../types';
import { apiFetch } from '../utils/api';

interface AdminUserRow {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  isBanned: boolean;
  coins: number;
  rating: number;
  gamesPlayed: number;
  gamesWon: number;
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

export const AdminPage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useSettings();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'analytics' | 'users' | 'shopMgr' | 'moderation'>('analytics');
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [items, setItems] = useState<ShopItem[]>([]);
  const [reports, setReports] = useState<AdminReport[]>([]);

  const [newNameEn, setNewNameEn] = useState('');
  const [newNameUz, setNewNameUz] = useState('');
  const [newType, setNewType] = useState<'frame' | 'effect'>('effect');
  const [newPrice, setNewPrice] = useState(250);
  const [frameImageUrl, setFrameImageUrl] = useState('/frames/registan-gold.png');
  const [uploadingFrame, setUploadingFrame] = useState(false);

  const loadAll = async () => {
    try {
      const [ov, us, sh, rp] = await Promise.all([
        apiFetch<AdminAnalytics>('/api/admin/analytics'),
        apiFetch<{ users: AdminUserRow[] }>('/api/admin/users'),
        apiFetch<{ items: ShopItem[] }>('/api/admin/shop'),
        apiFetch<{ reports: AdminReport[] }>('/api/admin/reports'),
      ]);
      setAnalytics(ov);
      setUsers(us.users || []);
      setItems(sh.items || []);
      setReports(rp.reports || []);
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    }
  };

  useEffect(() => {
    if (user?.role === 'admin') loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-md mx-auto rounded-xl apk-surface p-8 text-center my-8">
        <RiShieldKeyholeLine className="h-10 w-10 text-rose-500 mx-auto mb-3" />
        <h1 className="text-lg font-bold txt-primary">Admin access required</h1>
      </div>
    );
  }

  const updateUser = async (id: string, patch: Record<string, unknown>) => {
    try {
      await apiFetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      pushToast(t.common.save, 'success');
      loadAll();
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    }
  };

  const handlePriceUpdate = async (item: ShopItem, nextPrice: number) => {
    try {
      await apiFetch(`/api/admin/shop/items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ priceCoins: nextPrice }),
      });
      pushToast(t.common.save, 'success');
      loadAll();
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    }
  };

  const handleFrameFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingFrame(true);
    try {
      const bitmap = await createImageBitmap(file);
      const w = Math.min(150, bitmap.width);
      const h = Math.min(150, bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('CANVAS_ERROR');
      ctx.drawImage(bitmap, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob((b) => r(b), 'image/png'));
      if (!blob) throw new Error('ENCODE_ERROR');
      const form = new FormData();
      form.append('frame', blob, 'frame.png');
      const res = await apiFetch<{ url: string }>('/api/admin/shop/upload', {
        method: 'POST',
        body: form,
      });
      setFrameImageUrl(res.url);
      pushToast(t.common.save, 'success');
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    } finally {
      setUploadingFrame(false);
    }
  };

  const createItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/shop/items', {
        method: 'POST',
        body: JSON.stringify({
          type: newType,
          nameEn: newNameEn,
          nameUz: newNameUz || newNameEn,
          nameRu: newNameEn,
          descriptionEn: 'Custom shop cosmetic',
          descriptionUz: 'Maxsus bezak',
          descriptionRu: 'Особое оформление',
          priceCoins: Number(newPrice),
          imageUrl: newType === 'frame' ? frameImageUrl : null,
          frameShape: newType === 'frame' ? 'rectangular' : null,
          cssClass: newType === 'effect' ? 'fx-gold-shimmer' : null,
          cssConfig:
            newType === 'effect'
              ? { animation: 'shimmer' }
              : { borderColor: '#E5B85B', accentColor: '#81B64C' },
        }),
      });
      setNewNameEn('');
      setNewNameUz('');
      pushToast(t.common.save, 'success');
      loadAll();
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    }
  };

  const resolveReport = async (
    rep: AdminReport,
    status: 'dismissed' | 'actioned',
    action: 'none' | 'ban_user'
  ) => {
    try {
      await apiFetch(`/api/admin/reports/${rep.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          action,
          reportedUserId: rep.reportedUserId,
          adminNotes: 'Reviewed by Farzin Admin',
        }),
      });
      loadAll();
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-black flex items-center gap-2 text-amber-500">
          <RiShieldKeyholeLine />
          {t.admin.title}
        </h1>

        <div className="grid grid-cols-4 gap-1 rounded-lg apk-surface p-1 text-xs font-bold">
          {(['analytics', 'users', 'shopMgr', 'moderation'] as const).map((tb) => (
            <button
              key={tb}
              type="button"
              onClick={() => setTab(tb)}
              className={`rounded-md px-2.5 py-1.5 transition ${
                tab === tb ? 'bg-amber-400 text-neutral-950' : 'txt-muted hover:txt-primary'
              }`}
            >
              {t.admin[tb]}
            </button>
          ))}
        </div>
      </div>

      {tab === 'analytics' && analytics && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: t.admin.dau, val: analytics.dau },
            { label: t.admin.wau, val: analytics.wau },
            { label: t.admin.liveGames, val: analytics.activeLiveGames },
            { label: t.admin.shopSpend, val: analytics.coinsSpentInShop },
            { label: t.admin.flaggedGames, val: analytics.flaggedGames },
          ].map((k) => (
            <div key={k.label} className="rounded-xl apk-surface p-4">
              <div className="text-[11px] txt-muted">{k.label}</div>
              <div className="font-mono text-2xl font-black text-[#81B64C] mt-1">{k.val}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-xl apk-surface divide-y divide-[var(--border-hairline)]">
          {users.map((u) => (
            <div
              key={u.id}
              className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div>
                <div className="font-bold flex items-center gap-2 txt-primary">
                  {u.displayName} (@{u.username})
                  {u.isBanned && (
                    <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-500">
                      BANNED
                    </span>
                  )}
                </div>
                <div className="txt-muted font-mono mt-0.5">
                  Rating: {u.rating} • Coins: {u.coins} • Role: {u.role}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => updateUser(u.id, { coinsDelta: 100 })}
                  className="rounded-md bg-amber-500/15 px-2.5 py-1 font-bold text-amber-500 inline-flex items-center gap-1"
                >
                  <FaCoins className="h-3 w-3" /> {t.admin.grantCoins}
                </button>
                <button
                  type="button"
                  onClick={() => updateUser(u.id, { rating: Math.max(400, u.rating - 50) })}
                  className="rounded-md apk-elevated px-2.5 py-1 font-bold txt-primary"
                >
                  -50 Elo
                </button>
                <button
                  type="button"
                  onClick={() => updateUser(u.id, { isBanned: !u.isBanned })}
                  className={`rounded-md px-2.5 py-1 font-bold inline-flex items-center gap-1 ${
                    u.isBanned
                      ? 'bg-[#81B64C]/20 text-[#81B64C]'
                      : 'bg-rose-500/20 text-rose-500'
                  }`}
                >
                  <RiForbidLine className="h-3.5 w-3.5" />
                  {u.isBanned ? t.admin.unban : t.admin.ban}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'shopMgr' && (
        <div className="space-y-4">
          <form
            onSubmit={createItem}
            className="rounded-xl apk-surface p-4 grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs"
          >
            <input
              required
              placeholder="Name (EN)"
              value={newNameEn}
              onChange={(e) => setNewNameEn(e.target.value)}
              className="rounded-lg apk-input px-3 py-2"
            />
            <input
              placeholder="Name (UZ)"
              value={newNameUz}
              onChange={(e) => setNewNameUz(e.target.value)}
              className="rounded-lg apk-input px-3 py-2"
            />
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as 'frame' | 'effect')}
              className="rounded-lg apk-input px-3 py-2"
            >
              <option value="effect">Username CSS</option>
              <option value="frame">Avatar Frame (≤150px)</option>
            </select>
            <input
              type="number"
              min={0}
              value={newPrice}
              onChange={(e) => setNewPrice(Number(e.target.value))}
              className="rounded-lg apk-input px-3 py-2 font-mono"
            />
            {newType === 'frame' && (
              <label className="btn-chess-secondary rounded-lg px-3 py-2 font-bold text-center cursor-pointer truncate">
                {uploadingFrame ? t.common.loading : 'Upload Frame PNG'}
                <input type="file" accept="image/*" onChange={handleFrameFile} className="hidden" />
              </label>
            )}
            <button
              type="submit"
              className={`btn-chess-primary rounded-lg font-extrabold px-3 py-2 inline-flex items-center justify-center gap-1 ${
                newType === 'effect' ? 'sm:col-span-2' : ''
              }`}
            >
              <RiAddLine className="h-4 w-4" /> {t.admin.addItem}
            </button>
          </form>

          <div className="rounded-xl apk-surface divide-y divide-[var(--border-hairline)]">
            {items.map((item) => (
              <div key={item.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold txt-primary">{item.nameEn}</div>
                  <div className="txt-muted">
                    {item.type} • {item.slug}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePriceUpdate(item, item.priceCoins + 50)}
                    className="rounded-md apk-elevated px-2.5 py-1 font-mono txt-primary"
                  >
                    +50 ({item.priceCoins})
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePriceUpdate(item, Math.max(10, item.priceCoins - 50))}
                    className="rounded-md apk-elevated px-2.5 py-1 font-mono txt-primary"
                  >
                    -50
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'moderation' && (
        <div className="rounded-xl apk-surface divide-y divide-[var(--border-hairline)]">
          {reports.length === 0 ? (
            <p className="p-6 text-center text-xs txt-muted">No reports</p>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-bold txt-primary">
                    @{r.reportedUsername} — <span className="text-amber-500">{r.category}</span>
                  </div>
                  <div className="txt-muted mt-0.5">
                    {r.status} • {r.details}
                  </div>
                </div>
                {r.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => resolveReport(r, 'dismissed', 'none')}
                      className="rounded-md apk-elevated px-3 py-1.5 font-bold txt-primary inline-flex items-center gap-1"
                    >
                      <RiCheckLine /> {t.admin.dismiss}
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveReport(r, 'actioned', 'ban_user')}
                      className="rounded-md bg-rose-500/20 text-rose-500 px-3 py-1.5 font-bold inline-flex items-center gap-1"
                    >
                      <RiForbidLine /> {t.admin.banCheater}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
