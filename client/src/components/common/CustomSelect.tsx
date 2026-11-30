import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { RiCheckLine, RiArrowDownSLine, RiSearchLine } from 'react-icons/ri';

export interface SelectOption { value: string; label: string; icon?: React.ReactNode }

/** Search matches both the localized label and the value (e.g. country code). */
export function filterSelectOptions(options: SelectOption[], query: string): SelectOption[] {
  const normalize = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
  const q = normalize(query);
  return q ? options.filter(option => normalize(option.label).includes(q) || normalize(option.value).includes(q)) : options;
}

export const CustomSelect: React.FC<{ value: string; onChange: (value: string) => void; options: SelectOption[]; label: string; placeholder?: string; required?: boolean; className?: string }> = ({ value, onChange, options, label, placeholder, required, className = '' }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.find(item => item.value === value);
  const filtered = useMemo(() => filterSelectOptions(options, query), [options, query]);
  const activeIndex = Math.min(active, Math.max(0, filtered.length - 1));
  const lang = typeof document === 'undefined' ? 'uz' : document.documentElement.lang;
  const text = lang.startsWith('ru') ? { search: 'Поиск', empty: 'Ничего не найдено', required: 'Выберите значение' } : lang.startsWith('en') ? { search: 'Search', empty: 'No matches', required: 'Select an option' } : { search: 'Qidirish', empty: 'Natija topilmadi', required: 'Qiymatni tanlang' };
  const updateOpen = (next: boolean) => { setOpen(next); if (!next) { setQuery(''); setActive(0); } };
  const choose = (option: SelectOption) => { if (option.value !== value) onChange(option.value); setInvalid(false); updateOpen(false); };
  useEffect(() => { if (open) listRef.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)?.scrollIntoView?.({ block: 'nearest' }); }, [activeIndex, open, query]);

  return <Popover.Root open={open} onOpenChange={updateOpen}>
    <Popover.Trigger asChild><button type="button" role="combobox" aria-label={label} aria-expanded={open} aria-haspopup="listbox" aria-controls={open ? listId : undefined} aria-required={required || undefined} aria-invalid={invalid || undefined} className={`inline-flex min-w-0 items-center justify-between gap-2 rounded-lg apk-input px-3 py-2 text-sm txt-primary outline-none focus-visible:ring-2 focus-visible:ring-[#81B64C] ${className}`}>
      <span className="flex min-w-0 items-center gap-2 truncate">{selected?.icon}<span className="truncate">{selected?.label || placeholder || label}</span></span><RiArrowDownSLine className="h-4 w-4 shrink-0" aria-hidden="true" />
    </button></Popover.Trigger>
    {required && <input tabIndex={-1} aria-hidden="true" className="sr-only" value={value} required onChange={() => {}} onInvalid={event => { event.preventDefault(); setInvalid(true); setOpen(true); }} />}
    {invalid && <span role="alert" className="sr-only">{text.required}</span>}
    <Popover.Portal><Popover.Content align="start" sideOffset={4} collisionPadding={8} onEscapeKeyDown={event => event.stopPropagation()} onOpenAutoFocus={event => { event.preventDefault(); inputRef.current?.focus(); }} className="z-[150] flex max-h-[min(60vh,320px)] w-max min-w-[var(--radix-popover-trigger-width)] max-w-[min(90vw,400px)] flex-col overflow-hidden rounded-xl apk-surface shadow-2xl">
      <div className="relative shrink-0 border-b border-[var(--border-hairline)] p-2"><RiSearchLine className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 txt-muted" aria-hidden="true" /><input ref={inputRef} type="text" role="combobox" aria-label={`${text.search}: ${label}`} aria-autocomplete="list" aria-expanded="true" aria-controls={listId} aria-activedescendant={filtered[activeIndex] ? `${listId}-option-${activeIndex}` : undefined} autoComplete="off" value={query} placeholder={text.search} onChange={event => { setQuery(event.target.value); setActive(0); }} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(0, Math.min(filtered.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))); }
        if (event.key === 'Enter') { event.preventDefault(); if (filtered[activeIndex]) choose(filtered[activeIndex]); }
      }} className="w-full rounded-lg apk-input py-2 pl-8 pr-3 text-sm txt-primary outline-none focus-visible:ring-2 focus-visible:ring-[#81B64C]" /></div>
      <div id={listId} ref={listRef} role="listbox" aria-label={label} className="min-h-0 overflow-y-auto overscroll-contain p-1">{filtered.map((item, index) => <div key={item.value} id={`${listId}-option-${index}`} data-option-index={index} role="option" aria-selected={item.value === value} onPointerMove={() => setActive(index)} onPointerDown={event => event.preventDefault()} onClick={() => choose(item)} className={`relative flex cursor-pointer select-none items-center gap-2 rounded-lg py-2 pl-3 pr-8 text-sm txt-primary ${index === activeIndex ? 'bg-[#81B64C]/20' : ''}`}>{item.icon}<span>{item.label}</span>{item.value === value && <RiCheckLine className="absolute right-2 text-[#81B64C]" aria-hidden="true" />}</div>)}{filtered.length === 0 && <div role="status" className="px-3 py-3 text-sm txt-muted">{text.empty}</div>}</div>
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
};
