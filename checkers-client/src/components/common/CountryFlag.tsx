import React from 'react';
import { BackgroundImage } from './BackgroundImage';

// Emit flag images as separate assets; browsers download only the flags shown.
const flags = import.meta.glob('../../../node_modules/flag-icons/flags/4x3/*.svg', { eager: true, query: '?url&no-inline', import: 'default' }) as Record<string, string>;
export const CountryFlag: React.FC<{ country?: string | null }> = ({ country }) => {
  if (!country || !/^[a-z]{2}$/i.test(country)) return null;
  const src = flags[`../../../node_modules/flag-icons/flags/4x3/${country.toLowerCase()}.svg`];
  return src ? <BackgroundImage src={src} label={country.toUpperCase()} fit="cover" className="icon-cut inline-block h-3 w-4 shrink-0" /> : null;
};
