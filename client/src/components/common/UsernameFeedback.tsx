import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../utils/api';
import { useSettings } from '../../context/SettingsContext';

export function usernameRules(value: string) {
  return { length: value.length >= 4 && value.length <= 20, characters: /^[A-Za-z0-9_]+$/.test(value) };
}
export const UsernameFeedback: React.FC<{ value: string; original?: string; enabled?: boolean; id?: string }> = ({ value, original, enabled = true, id }) => {
  const { lang, isOnline } = useSettings();
  const rules = usernameRules(value);
  const same = Boolean(original && value.toLowerCase() === original.toLowerCase());
  const [state, setState] = useState<'idle' | 'checking' | 'available' | 'taken' | 'error'>('idle');
  useEffect(() => {
    if (!enabled || !isOnline || same || !rules.length || !rules.characters) { setState('idle'); return; }
    const controller = new AbortController(); let active = true;
    setState('checking');
    const timer = setTimeout(() => {
      apiFetch<{ available: boolean }>(`/api/auth/username-available?username=${encodeURIComponent(value)}`, { skipAuth: true, signal: controller.signal })
        .then(result => { if (active) setState(result.available ? 'available' : 'taken'); })
        .catch(() => { if (active) setState('error'); });
    }, 400);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [value, rules.length, rules.characters, same, enabled, isOnline]);
  const text = lang === 'ru' ? ['От 4 до 20 символов', 'Латинские буквы, цифры и подчёркивание', 'Проверка доступности…', 'Имя доступно', 'Имя занято', 'Не удалось проверить доступность', 'Ваше текущее имя'] : lang === 'en' ? ['4 to 20 characters', 'Letters, numbers and underscore only', 'Checking availability…', 'Username available', 'Username taken', 'Availability could not be checked', 'Your current username'] : ['4–20 ta belgi', 'Lotin harflari, raqam va pastki chiziq', 'Bandligi tekshirilmoqda…', 'Username bo‘sh', 'Username band', 'Bandligini tekshirib bo‘lmadi', 'Joriy username'];
  const row = (ok: boolean, label: string) => <div className={`flex items-center gap-1.5 ${!value ? 'txt-muted' : ok ? 'text-[#81B64C]' : 'text-rose-500'}`}><span aria-hidden="true">{ok ? '✓' : '○'}</span>{label}</div>;
  return <div id={id} aria-live="polite" className="mt-1.5 space-y-0.5 text-[11px] font-semibold">{row(rules.length || Boolean(original && value === original), text[0])}{row(rules.characters, text[1])}{same ? <div className="txt-muted">{text[6]}</div> : state !== 'idle' && <div className={state === 'taken' ? 'text-rose-500' : state === 'available' ? 'text-[#81B64C]' : 'txt-muted'}>{state === 'checking' ? text[2] : state === 'available' ? text[3] : state === 'taken' ? text[4] : text[5]}</div>}</div>;
};
