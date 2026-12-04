import React from 'react';
import { RiArrowLeftSLine, RiArrowRightSLine } from 'react-icons/ri';

/**
 * Lightweight client-side pagination for long lists (leaderboard, players,
 * admin users, game history). Renders nothing when there is a single page.
 */
export const Pagination: React.FC<{
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  labels?: { prev: string; next: string; page: (page: number, pageCount: number) => string };
}> = ({ page, pageCount, onChange, labels }) => {
  if (pageCount <= 1) return null;
  const prev = labels?.prev ?? '‹';
  const next = labels?.next ?? '›';
  const caption = labels?.page ? labels.page(page, pageCount) : `${page} / ${pageCount}`;
  return (
    <nav className="flex items-center justify-center gap-2 pt-3 pb-1" aria-label="Pagination">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, page - 1))}
        disabled={page <= 1}
        className="rounded-lg apk-elevated px-2.5 py-1.5 text-sm font-bold txt-secondary disabled:opacity-40 hover:txt-primary"
        aria-label={prev}
      >
        <RiArrowLeftSLine className="h-4 w-4" />
      </button>
      <span className="min-w-[86px] text-center font-mono text-xs font-bold txt-secondary" aria-live="polite">
        {caption}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(pageCount, page + 1))}
        disabled={page >= pageCount}
        className="rounded-lg apk-elevated px-2.5 py-1.5 text-sm font-bold txt-secondary disabled:opacity-40 hover:txt-primary"
        aria-label={next}
      >
        <RiArrowRightSLine className="h-4 w-4" />
      </button>
    </nav>
  );
};

/** Splits a list into pages and keeps the active page in range. */
export function paginate<T>(items: T[], page: number, pageSize: number): { pageItems: T[]; pageCount: number; page: number } {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const start = (safePage - 1) * pageSize;
  return { pageItems: items.slice(start, start + pageSize), pageCount, page: safePage };
}
