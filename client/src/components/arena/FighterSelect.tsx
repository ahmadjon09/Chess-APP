import React from 'react';
import { FIGHTERS } from '../../arena/fighters';

// Jangchi tanlash katakchasi: gradient avatar + ism.
export const FighterSelect: React.FC<{
  value: string;
  onChange: (id: string) => void;
  label: string;
}> = ({ value, onChange, label }) => (
  <div>
    <div className="text-xs font-bold txt-muted mb-2">{label}</div>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {FIGHTERS.map((f) => {
        const active = value === f.id;
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => onChange(f.id)}
            aria-pressed={active}
            className={`rounded-xl p-2.5 text-left border transition ${active ? 'border-white/70 bg-white/10' : 'apk-elevated border-transparent hover:bg-[var(--bg-hover)]'}`}
          >
            <span className="flex items-center gap-2">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black text-white shadow"
                style={{ background: `linear-gradient(135deg, ${f.colorA}, ${f.colorB})` }}
              >
                {f.nameUz.slice(0, 1)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-extrabold txt-primary">{f.nameUz}</span>
                <span className="block truncate text-[10px] txt-muted">{f.titleUz}</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  </div>
);
