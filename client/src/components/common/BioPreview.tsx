import React from 'react';
import type { Language } from '../../types';
import { BioMarkdown } from './BioMarkdown';

/** Uses the exact public bio renderer; drafts never need saving to preview. */
export function BioPreview({ value, lang }: { value: string; lang: Language }) {
  const title = lang === 'uz' ? 'Oldindan ko‘rish' : lang === 'ru' ? 'Предпросмотр' : 'Preview';
  const empty = lang === 'uz' ? 'Bio yozsangiz, bu yerda ko‘rinadi.' : lang === 'ru' ? 'Введите био, чтобы увидеть результат.' : 'Write a bio to see the result here.';
  return <section aria-label={title} className="min-w-0 max-w-full space-y-2 rounded-lg border border-[var(--border-hairline)] p-3">
    <h3 className="text-xs font-bold txt-muted">{title}</h3>
    {value.trim() ? <BioMarkdown value={value} /> : <p className="text-xs txt-muted">{empty}</p>}
  </section>;
}
