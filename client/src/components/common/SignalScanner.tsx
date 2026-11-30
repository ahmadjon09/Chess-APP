import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import jsQR from 'jsqr';
import { useSettings } from '../../context/SettingsContext';

export const SignalScanner: React.FC<{ onScan: (value: string) => void; label: string }> = ({ onScan, label }) => {
  const { t, lang } = useSettings();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const callback = useRef(onScan); callback.current = onScan;
  useEffect(() => {
    if (!open) return;
    let active = true, frame = 0, stream: MediaStream | undefined;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    let lastScan = 0;
    const scan = () => {
      const v = video.current;
      if (!active || !v) return;
      if (Date.now() - lastScan >= 150 && v.readyState >= 2 && v.videoWidth && v.videoHeight && context) {
        lastScan = Date.now();
        const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
        context.drawImage(v, 0, 0, canvas.width, canvas.height);
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(image.data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
        if (result && result.data.length <= 12000) { setOpen(false); callback.current(result.data); return; }
      }
      frame = requestAnimationFrame(scan);
    };
    (async () => { try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (!active) { stream.getTracks().forEach(track => track.stop()); return; }
      if (!video.current) return;
      video.current.srcObject = stream; await video.current.play();
      if (active) frame = requestAnimationFrame(scan);
    } catch { if (active) setError(true); } })();
    return () => { active = false; cancelAnimationFrame(frame); stream?.getTracks().forEach(track => track.stop()); };
  }, [open]);
  return <Dialog.Root open={open} onOpenChange={(v) => { setError(false); setOpen(v); }}>
    <Dialog.Trigger asChild><button type="button" className="btn-chess-secondary rounded-lg px-3 py-2 text-sm">{label}</button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[200] bg-black/75" /><Dialog.Content onEscapeKeyDown={event => event.stopPropagation()} className="fixed left-1/2 top-1/2 z-[201] flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-xl apk-surface p-4 shadow-2xl focus:outline-none">
      <Dialog.Title className="font-bold">{label}</Dialog.Title><Dialog.Description className="text-xs txt-muted">{lang === 'uz' ? 'QR kodni kamera qarshisiga tuting.' : lang === 'ru' ? 'Наведите камеру на QR-код.' : 'Point the camera at the QR code.'}</Dialog.Description>
      <video ref={video} muted playsInline className="w-full max-h-[55dvh] rounded-lg bg-black object-contain" />{error && <p role="alert" className="text-sm text-rose-500">{t.localModal.cameraError}</p>}
      <Dialog.Close asChild><button type="button" className="btn-chess-secondary rounded-lg py-2">{t.common.cancel}</button></Dialog.Close>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
};
