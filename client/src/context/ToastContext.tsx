import React, { createContext, useCallback, useContext, useState } from 'react';
import { RiCheckboxCircleFill, RiErrorWarningFill, RiInformationFill } from 'react-icons/ri';

type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  text: string;
  tone: ToastTone;
}

const ToastContext = createContext<{
  pushToast: (text: string, tone?: ToastTone) => void;
} | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((text: string, tone: ToastTone = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[90] flex flex-col items-center gap-2 px-4 safe-top">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm font-bold shadow-lg transition-all ${
              t.tone === 'success'
                ? 'border-[#81B64C] bg-[#262421] text-white'
                : t.tone === 'error'
                ? 'border-rose-500 bg-rose-950 text-rose-100'
                : 'apk-surface txt-primary'
            }`}
          >
            {t.tone === 'success' && <RiCheckboxCircleFill className="h-5 w-5 shrink-0 text-emerald-400" />}
            {t.tone === 'error' && <RiErrorWarningFill className="h-5 w-5 shrink-0 text-rose-400" />}
            {t.tone === 'info' && <RiInformationFill className="h-5 w-5 shrink-0 text-sky-400" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
