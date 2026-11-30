import React from 'react';
import { RatingBadge } from './RatingBadge';

/** Display server-authoritative before/after values, or only a delta for older servers. */
export const RatingResult: React.FC<{ rating: number; change?: { before: number; after: number } | null; delta?: number | null }> = ({ rating, change, delta }) => {
  const amount = change ? change.after - change.before : delta;
  return <div className="flex min-h-[4.5rem] flex-col items-center justify-start gap-1 text-xs">
    {change && <div className="font-mono text-[10px] txt-muted">{change.before} <span aria-hidden="true">↓</span></div>}
    <RatingBadge rating={change ? change.after : rating} />
    {amount != null && <span className={`result-rating-delta rounded-md px-2 py-0.5 font-mono font-black ${amount > 0 ? 'bg-green-500/15 text-green-500' : amount < 0 ? 'bg-rose-500/15 text-rose-500' : 'apk-elevated txt-secondary'}`}>
      {amount > 0 ? `+${amount}` : amount}
    </span>}
  </div>;
};
