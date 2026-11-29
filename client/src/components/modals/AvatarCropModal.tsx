import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactCrop, {
  centerCrop,
  convertToPixelCrop,
  makeAspectCrop,
  type Crop,
  type PixelCrop,
} from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { RiImageAddLine, RiUploadCloud2Line } from 'react-icons/ri';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../utils/api';
import { cacheImageAssets } from '../../utils/offlineDb';
import type { UserProfile } from '../../types';
import { RouteModal } from '../layout/RouteModal';

function makeSquareCenterCrop(width: number, height: number): Crop {
  return centerCrop(
    makeAspectCrop({ unit: '%', width: 85 }, 1, width, height),
    width,
    height
  );
}

export const AvatarCropModal: React.FC = () => {
  const { t } = useSettings();
  const { user, setUserState } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const imgRef = useRef<HTMLImageElement | null>(null);
  const objectUrlRef = useRef<string>('');
  const [src, setSrc] = useState<string>('');
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const nextUrl = URL.createObjectURL(file);
    objectUrlRef.current = nextUrl;
    setCrop(undefined);
    setCompletedCrop(undefined);
    setSrc(nextUrl);
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget;
    const width = el.width || el.naturalWidth;
    const height = el.height || el.naturalHeight;
    if (width <= 0 || height <= 0) return;
    const nextCrop = makeSquareCenterCrop(width, height);
    setCrop(nextCrop);
    setCompletedCrop(convertToPixelCrop(nextCrop, width, height));
  };

  const handleUpload = async () => {
    if (!user) {
      navigate('/auth/login', { replace: true });
      return;
    }
    const img = imgRef.current;
    if (!img || !src) {
      pushToast(t.profile.uploadAvatar, 'info');
      return;
    }

    setUploading(true);
    try {
      const displayW = img.width || img.naturalWidth;
      const displayH = img.height || img.naturalHeight;
      if (!displayW || !displayH || !img.naturalWidth || !img.naturalHeight) {
        throw new Error('IMAGE_NOT_READY');
      }

      const scaleX = img.naturalWidth / displayW;
      const scaleY = img.naturalHeight / displayH;

      const pxCrop: PixelCrop | null =
        completedCrop && completedCrop.width > 0 && completedCrop.height > 0
          ? completedCrop
          : crop && crop.width && crop.height
          ? convertToPixelCrop(crop, displayW, displayH)
          : null;

      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;

      if (pxCrop && pxCrop.width > 0 && pxCrop.height > 0) {
        sx = Math.max(0, Math.round(pxCrop.x * scaleX));
        sy = Math.max(0, Math.round(pxCrop.y * scaleY));
        sw = Math.max(1, Math.round(pxCrop.width * scaleX));
        sh = Math.max(1, Math.round(pxCrop.height * scaleY));
      } else {
        const minSide = Math.min(img.naturalWidth, img.naturalHeight);
        sx = Math.round((img.naturalWidth - minSide) / 2);
        sy = Math.round((img.naturalHeight - minSide) / 2);
        sw = minSide;
        sh = minSide;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('CANVAS_ERROR');

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 256, 256);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png', 0.92)
      );

      let res: { user: UserProfile; avatarUrl: string };
      if (blob) {
        const form = new FormData();
        form.append('avatar', blob, 'avatar.png');
        res = await apiFetch<{ user: UserProfile; avatarUrl: string }>('/api/users/me/avatar', {
          method: 'POST',
          body: form,
        });
      } else {
        const dataUrl = canvas.toDataURL('image/png', 0.92);
        res = await apiFetch<{ user: UserProfile; avatarUrl: string }>('/api/users/me/avatar', {
          method: 'POST',
          body: JSON.stringify({ imageData: dataUrl }),
        });
      }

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
        <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--border-strong)] apk-elevated p-5 cursor-pointer hover:border-[#81B64C] transition">
          <RiImageAddLine className="h-8 w-8 text-[#81B64C]" />
          <span className="text-xs font-bold txt-secondary">{t.profile.uploadAvatar}</span>
          <input type="file" accept="image/*" onChange={onFileSelect} className="hidden" />
        </label>

        {src && (
          <div className="flex flex-col items-center gap-4">
            <div className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-black/50 flex justify-center">
              <ReactCrop
                crop={crop}
                onChange={(_, pct) => setCrop(pct)}
                onComplete={(px) => setCompletedCrop(px)}
                aspect={1}
                minWidth={32}
                minHeight={32}
              >
                <img
                  ref={imgRef}
                  src={src}
                  alt="Crop preview"
                  onLoad={handleImageLoad}
                  onError={() => {
                    pushToast(t.common.error, 'error');
                    setSrc('');
                  }}
                  className="max-h-72 w-auto max-w-full block"
                />
              </ReactCrop>
            </div>

            <button
              type="button"
              disabled={uploading}
              onClick={handleUpload}
              className="w-full btn-chess-primary flex items-center justify-center gap-2 rounded-lg disabled:opacity-50 py-3 text-sm font-extrabold"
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
