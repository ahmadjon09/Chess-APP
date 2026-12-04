import React from 'react';
import { useSettings } from '../../context/SettingsContext';

/** Color carries the visible meaning, with a text alternative for screen readers. */
export const ColorSwatch: React.FC<{ color: 'w' | 'b' | 'random'; className?: string }> = ({ color, className = '' }) => {
  const { t } = useSettings();
  const label = color === 'w' ? t.playModal.sideWhite : color === 'b' ? t.playModal.sideBlack : t.playModal.sideRandom;
  return <span role="img" aria-label={label} title={label} className={`inline-block h-4 w-4 shrink-0 rounded border border-neutral-400 shadow-sm ${color === 'w' ? 'bg-white' : color === 'b' ? 'bg-neutral-950' : 'bg-[linear-gradient(135deg,white_50%,#171717_50%)]'} ${className}`} />;
};
