import React from 'react';
import { LoadingSkeleton } from './LoadingState';

/** Do not show empty data until the first request has actually completed. */
export const FriendsSection: React.FC<{
  title: React.ReactNode;
  loading: boolean;
  error: boolean;
  loadingLabel: string;
  retryLabel: string;
  emptyLabel: string;
  onRetry: () => void;
  children: React.ReactNode[];
}> = ({ title, loading, error, loadingLabel, retryLabel, emptyLabel, onRetry, children }) => (
  <section className="rounded-xl apk-surface" aria-busy={loading}>
    <h2 className="flex items-center gap-2 border-b border-[var(--border-hairline)] p-4 font-bold">{title}</h2>
    {loading ? <div className="p-4" role="status" aria-label={loadingLabel}><LoadingSkeleton count={2} /></div>
      : error ? <button type="button" onClick={onRetry} className="p-4 text-sm txt-muted hover:txt-primary">{retryLabel}</button>
      : children.length ? children : <p className="p-4 text-sm txt-muted">{emptyLabel}</p>}
  </section>
);
