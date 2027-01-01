import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { TRANSLATIONS } from '../i18n';
import type { TranslationSchema } from '../i18n/uz';
import type { BoardThemeId, Language, PieceThemeId } from '../types';
import { soundEngine, type MoveSoundTheme } from '../utils/sound';

interface SettingsState {
  lang: Language;
  theme: 'dark' | 'light';
  pieceTheme: PieceThemeId;
  boardTheme: BoardThemeId;
  soundEnabled: boolean;
  soundVolume: number;
  musicVolume: number;
  cinematicMode: 'full' | 'light' | 'off';
  fighterId: string;
  moveSoundTheme: MoveSoundTheme;
  hapticsEnabled: boolean;
  showCoords: boolean;
  allowPremove: boolean;
  reduceMotion: boolean;
  blurEnabled: boolean;
}

const STORAGE_KEY = 'farzin_settings_v1';

function detectInitialLang(): Language {
  try {
    const path = window.location.pathname;
    if (path.startsWith('/ru')) return 'ru';
    if (path.startsWith('/uz')) return 'uz';
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (['uz', 'ru', 'en'].includes(parsed.lang)) return parsed.lang;
    }
    const nav = (navigator.language || '').toLowerCase();
    if (nav.startsWith('ru')) return 'ru';
    if (nav.startsWith('en')) return 'en';
  } catch {
    // ignore
  }
  return 'uz';
}

function loadSettings(): SettingsState {
  const defaults: SettingsState = {
    lang: detectInitialLang(),
    theme: 'dark',
    pieceTheme: 'neo',
    boardTheme: 'emerald',
    soundEnabled: true,
    soundVolume: 0.8,
    musicVolume: 0.5,
    cinematicMode: 'full',
    fighterId: 'voidMage',
    moveSoundTheme: 'real-board',
    hapticsEnabled: true,
    showCoords: true,
    allowPremove: true,
    reduceMotion: typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    blurEnabled: true,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw), lang: defaults.lang };
  } catch {
    return defaults;
  }
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface SettingsContextValue extends SettingsState {
  t: TranslationSchema;
  isOnline: boolean;
  isInstalledPwa: boolean;
  canInstallPwa: boolean;
  promptInstallPwa: () => Promise<void>;
  updateSettings: (patch: Partial<SettingsState>) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SettingsState>(loadSettings);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalledPwa, setIsInstalledPwa] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone)
    );
  });

  useEffect(() => {
    soundEngine.enabled = state.soundEnabled;
    soundEngine.moveTheme = state.moveSoundTheme === 'classic' ? 'classic' : 'real-board';
    soundEngine.volume = Number.isFinite(state.soundVolume) ? Math.max(0, Math.min(1, state.soundVolume)) : 0.8;
    soundEngine.setMusicVolume(state.soundEnabled ? (Number.isFinite(state.musicVolume) ? Math.max(0, Math.min(1, state.musicVolume)) : 0.5) : 0);
    const html = document.documentElement;
    html.lang = state.lang;
    html.classList.toggle('reduce-motion', state.reduceMotion);
    html.classList.toggle('no-blur', !state.blurEnabled);
    if (state.theme === 'light') {
      html.classList.remove('dark');
      html.classList.add('light');
    } else {
      html.classList.remove('light');
      html.classList.add('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', state.theme === 'light' ? '#F1F0EB' : '#262421');
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalledPwa(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<SettingsState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const promptInstallPwa = useCallback(async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    if (res.outcome === 'accepted') setIsInstalledPwa(true);
    setDeferredPrompt(null);
  }, [deferredPrompt]);

  return (
    <SettingsContext.Provider
      value={{
        ...state,
        t: TRANSLATIONS[state.lang],
        isOnline,
        isInstalledPwa,
        canInstallPwa: Boolean(deferredPrompt) && !isInstalledPwa,
        promptInstallPwa,
        updateSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
