import React from 'react';
import * as Select from '@radix-ui/react-select';
import { RiCheckLine, RiArrowDownSLine } from 'react-icons/ri';

export interface SelectOption { value: string; label: string; icon?: React.ReactNode }
export const CustomSelect: React.FC<{ value: string; onChange: (value: string) => void; options: SelectOption[]; label: string; placeholder?: string; required?: boolean; className?: string }> = ({ value, onChange, options, label, placeholder, required, className = '' }) => {
  const selected = options.find((item) => item.value === value);
  return <Select.Root value={value || undefined} onValueChange={onChange} required={required}>
    <Select.Trigger aria-label={label} className={`inline-flex min-w-0 items-center justify-between gap-2 rounded-lg apk-input px-3 py-2 text-sm txt-primary outline-none focus-visible:ring-2 focus-visible:ring-[#81B64C] ${className}`}>
      <span className="flex min-w-0 items-center gap-2 truncate">{selected?.icon}<Select.Value placeholder={placeholder || label} /></span><Select.Icon><RiArrowDownSLine className="h-4 w-4 shrink-0" /></Select.Icon>
    </Select.Trigger>
    <Select.Portal><Select.Content onEscapeKeyDown={(event) => event.stopPropagation()} position="popper" sideOffset={4} className="z-[150] max-h-[min(60vh,320px)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl apk-surface shadow-2xl" >
      <Select.ScrollUpButton className="flex items-center justify-center p-1 txt-muted">▲</Select.ScrollUpButton><Select.Viewport className="p-1">{options.map((item) => <Select.Item key={item.value} value={item.value} className="relative flex cursor-pointer select-none items-center gap-2 rounded-lg py-2 pl-3 pr-8 text-sm txt-primary outline-none data-[highlighted]:bg-[#81B64C]/20">{item.icon}<Select.ItemText>{item.label}</Select.ItemText><Select.ItemIndicator className="absolute right-2 text-[#81B64C]"><RiCheckLine /></Select.ItemIndicator></Select.Item>)}</Select.Viewport><Select.ScrollDownButton className="flex items-center justify-center p-1 txt-muted">▼</Select.ScrollDownButton>
    </Select.Content></Select.Portal>
  </Select.Root>;
};
