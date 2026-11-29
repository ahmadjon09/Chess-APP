import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import { RiQrScan2Line } from 'react-icons/ri';
import { useSettings } from '../../context/SettingsContext';

/** A scanned login request is only ever opened on this application's origin. */
export function parseLoginQr(value: string, origin: string): string | null {
  try {
    const url = new URL(value);
    if (url.origin !== origin || url.pathname !== '/qr/approve' || url.search) return null;
    const params = new URLSearchParams(url.hash.slice(1));
    if (!/^[a-f0-9]{32}$/.test(params.get('id') || '') || !/^[a-f0-9]{64}$/.test(params.get('approval') || '')) return null;
    return `/qr/approve#${new URLSearchParams({ id: params.get('id')!, approval: params.get('approval')! })}`;
  } catch { return null; }
}

export const LoginQrScanner: React.FC = () => {
  const { lang, t } = useSettings();
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true, frame = 0;
    let stream: MediaStream | undefined;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const stop = () => { active = false; cancelAnimationFrame(frame); stream?.getTracks().forEach((track) => track.stop()); };
    const scan = () => {
      const video = videoRef.current;
      if (!active || !video) return;
      if (video.readyState >= 2 && video.videoWidth && video.videoHeight && ctx) {
        // Limit pixel processing on low-powered devices.
        const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(pixels.data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
        const path = decoded && parseLoginQr(decoded.data, window.location.origin);
        if (path) { stop(); setOpen(false); navigate(path); return; }
      }
      frame = requestAnimationFrame(scan);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('CAMERA_UNAVAILABLE');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (!active) { stream.getTracks().forEach((track) => track.stop()); return; }
        if (!videoRef.current) { stop(); return; }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        if (active) frame = requestAnimationFrame(scan);
      } catch { if (active) setError(true); }
    })();
    return stop;
  }, [open, navigate]);
  const label = lang === 'uz' ? 'QR kodni skanerlash' : lang === 'ru' ? 'Сканировать QR-код' : 'Scan QR code';
  const unavailable = lang === 'uz' ? 'Kameraga ruxsat bering yoki telefonning oddiy kamerasidan foydalaning.' : lang === 'ru' ? 'Разрешите доступ к камере или используйте камеру телефона.' : 'Allow camera access or use your phone camera instead.';
  if (!open) return <button type="button" onClick={() => { setError(false); setOpen(true); }} className="btn-chess-secondary inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-bold"><RiQrScan2Line />{label}</button>;
  return <div className="space-y-2 rounded-xl apk-elevated p-3"><p className="text-sm font-bold">{label}</p><video ref={videoRef} muted playsInline className="mx-auto w-full max-w-sm rounded-lg bg-black" />{error && <p role="alert" className="text-xs text-rose-500">{unavailable}</p>}<button type="button" className="btn-chess-secondary rounded-lg px-3 py-2 text-sm" onClick={() => setOpen(false)}>{t.common.cancel}</button></div>;
};
