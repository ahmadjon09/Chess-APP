import React, { useState } from 'react';
import { FIGHTERS } from '../../arena/fighters';

// Jangchi tanlash katakchasi: 3D avatar rasmi + ism (rasm yuklanmasa — gradient harf).
export const FighterSelect: React.FC<{
  value: string;
  onChange: (id: string) => void;
  label: string;
}> = ({ value, onChange, label }) => {
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  return (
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
              className={`group rounded-xl p-2 text-left border transition overflow-hidden ${active ? 'border-white/70 bg-white/10' : 'apk-elevated border-transparent hover:bg-[var(--bg-hover)]'}`}
            >
              <span className="relative block aspect-square w-full overflow-hidden rounded-lg"
                style={{ background: `linear-gradient(135deg, ${f.colorA}, ${f.colorB})` }}>
                <span className="absolute inset-0 flex items-center justify-center text-3xl font-black text-white/90">{f.nameUz.slice(0, 1)}</span>
                {!failed[f.id] && (
                  <img src={`/arena/fighters/${f.id}.jpg`} alt={f.nameUz} loading="lazy" draggable={false}
                    onError={() => setFailed((m) => ({ ...m, [f.id]: true }))}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                )}
              </span>
              <span className="block truncate text-xs font-extrabold txt-primary mt-2">{f.nameUz}</span>
              <span className="block truncate text-[10px] txt-muted">{f.titleUz}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
