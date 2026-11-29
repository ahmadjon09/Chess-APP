import React, { useMemo } from 'react';
import countries from 'i18n-iso-countries';
import { useSettings } from '../../context/SettingsContext';
import { CountryFlag } from './CountryFlag';

export const CountrySelect: React.FC<{ value: string; onChange: (value: string) => void; required?: boolean }> = ({ value, onChange, required = false }) => {
  const { lang } = useSettings();
  const label = lang === 'uz' ? 'Davlatni tanlang' : lang === 'ru' ? 'Выберите страну' : 'Select country';
  const options = useMemo(() => {
    const names = new Intl.DisplayNames([lang], { type: 'region' });
    return Object.keys(countries.getAlpha2Codes()).map((code) => ({ code, name: names.of(code) || code })).sort((a, b) => a.name.localeCompare(b.name, lang));
  }, [lang]);
  return <label className="block space-y-1 text-xs font-bold txt-muted"><span>{label}</span><span className="flex items-center gap-2 rounded-lg apk-input px-3"><CountryFlag country={value} /><select required={required} value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 w-full bg-transparent py-2.5 text-sm txt-primary"><option value="">{label}</option>{options.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}</select></span></label>;
};
