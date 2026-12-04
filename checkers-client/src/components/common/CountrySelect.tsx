import React, { useMemo } from 'react';
import countries from 'i18n-iso-countries';
import { useSettings } from '../../context/SettingsContext';
import { CountryFlag } from './CountryFlag';
import { CustomSelect } from './CustomSelect';

export const CountrySelect: React.FC<{ value: string; onChange: (value: string) => void; required?: boolean }> = ({ value, onChange, required = false }) => {
  const { lang } = useSettings();
  const label = lang === 'uz' ? 'Davlatni tanlang' : lang === 'ru' ? 'Выберите страну' : 'Select country';
  const options = useMemo(() => {
    const names = new Intl.DisplayNames([lang], { type: 'region' });
    return Object.keys(countries.getAlpha2Codes()).map((code) => ({ code, name: names.of(code) || code })).sort((a, b) => a.name.localeCompare(b.name, lang));
  }, [lang]);
  return <div className="space-y-1 text-xs font-bold txt-muted"><span>{label}</span><CustomSelect label={label} value={value} onChange={onChange} required={required} className="w-full" options={options.map(({ code, name }) => ({ value: code, label: name, icon: <CountryFlag country={code} /> }))} /></div>;
};
