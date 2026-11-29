import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RiImageAddLine, RiUploadCloud2Line } from 'react-icons/ri';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../utils/api';
import { cacheImageAssets } from '../../utils/offlineDb';
import type { UserProfile } from '../../types';
import { RouteModal } from '../layout/RouteModal';

const MAX_AVATAR_BYTES = 4 * 1024 * 1024;
const SUPPORTED_IMAGE_TYPES = new Set([
  'image/png',
  'image/apng',
  'image/gif',
  'image/jpeg',
  'image/webp',
]);

export const AvatarCropModal: React.FC = () => {
  const { t } = useSettings();
  const { user, setUserState } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const objectUrlRef = useRef('');
  const [src, setSrc] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    e.target.value = '';
    if (!selected) return;

    if (selected.type && !SUPPORTED_IMAGE_TYPES.has(selected.type)) {
      pushToast(t.profile.unsupportedAvatar, 'error');
      return;
    }
    if (selected.size > MAX_AVATAR_BYTES) {
      pushToast(t.profile.uploadTooLarge, 'error');
      return;
    }

    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const previewUrl = URL.createObjectURL(selected);
    objectUrlRef.current = previewUrl;
    setFile(selected);
    setSrc(previewUrl);
  };

  const handleUpload = async () => {
    if (!user) {
      navigate('/auth/login', { replace: true });
      return;
    }
    if (!file) {
      pushToast(t.profile.uploadAvatar, 'info');
      return;
    }

    setUploading(true);
    try {
      // Forward the original File unchanged: no canvas, resize, crop, or format conversion.
      const form = new FormData();
      form.append('avatar', file, file.name || 'avatar');
      const res = await apiFetch<{ user: UserProfile; avatarUrl: string }>('/api/users/me/avatar', {
        method: 'POST',
        body: form,
      });

      setUserState(res.user);
      cacheImageAssets([res.user.avatarUrl, res.avatarUrl]);
      pushToast(t.profile.save, 'success');
      navigate('/profile', { replace: true });
    } catch (err: any) {
      if (err?.status === 401) {
        pushToast(t.auth.loginTitle, 'error');
        navigate('/auth/login', { replace: true });
      } else {
        pushToast(err?.message || t.common.error, 'error');
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <RouteModal title={t.profile.cropTitle} subtitle={t.profile.cropHint} fallbackPath="/profile">
      <div className="space-y-4">
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--border-strong)] apk-elevated p-5 transition hover:border-[#81B64C]">
          <RiImageAddLine className="h-8 w-8 text-[#81B64C]" />
          <span className="text-xs font-bold txt-secondary">{t.profile.uploadAvatar}</span>
          <input
            type="file"
            accept="image/png,image/apng,image/gif,image/jpeg,image/webp"
            onChange={onFileSelect}
            className="hidden"
          />
        </label>

        {src && (
          <div className="flex flex-col items-center gap-4">
            <div className="flex h-56 w-full items-center justify-center overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-black/50 p-2">
              <img src={src} alt="Avatar preview" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="w-full rounded-lg apk-elevated px-3 py-2 text-[11px] txt-muted">
              {file?.name} · {(file ? file.size / 1024 : 0).toFixed(0)} KB
            </div>
            <button
              type="button"
              disabled={uploading || !file}
              onClick={handleUpload}
              className="w-full btn-chess-primary flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-extrabold disabled:opacity-50"
            >
              <RiUploadCloud2Line className="h-5 w-5" />
              {uploading ? t.common.loading : t.profile.uploadBtn}
            </button>
          </div>
        )}
      </div>
    </RouteModal>
  );
};
