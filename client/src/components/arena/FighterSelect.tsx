import React, { useState } from 'react';
import { FIGHTERS } from '../../arena/fighters';
import { useSettings } from '../../context/SettingsContext';

// Jangchi tanlash katakchasi: 50x50 yumaloq 3D avatar + ism (rasm yuklanmasa — gradient harf).
export const FighterSelect: React.FC<{
  value: string;
  onChange: (id: string) => void;
  label: string;
}> = ({ value, onChange, label }) => {
  const { lang } = useSettings();
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  return (
    <div>
      <div className="text-xs font-bold txt-muted mb-2">{label}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {FIGHTERS.map((f) => {
          const active = value === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onChange(f.id)}
              aria-pressed={active}
              className={`rounded-xl px-3 py-2 text-left border transition ${active ? 'border-white/70 bg-white/10' : 'apk-elevated border-transparent hover:bg-[var(--bg-hover)]'}`}
            >
              <span className="flex items-center gap-3">
                <span className="relative block h-[50px] w-[50px] shrink-0 overflow-hidden rounded-full ring-2 ring-white/15"
                  style={{ background: `linear-gradient(135deg, ${f.colorA}, ${f.colorB})` }}>
                  <span className="absolute inset-0 flex items-center justify-center text-lg font-black text-white/90">{f.name[lang].slice(0, 1)}</span>
                  {!failed[f.id] && (
                    <img src={`/arena/fighters/${f.id}.jpg`} alt={f.name[lang]} loading="lazy" draggable={false}
                      onError={() => setFailed((m) => ({ ...m, [f.id]: true }))}
                      className="absolute inset-0 h-full w-full object-cover" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-extrabold txt-primary">{f.name[lang]}</span>
                  <span className="block truncate text-[10px] txt-muted">{f.title[lang]}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
