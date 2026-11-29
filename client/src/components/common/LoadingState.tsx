import React from 'react';
import { RiLoader4Line } from 'react-icons/ri';

interface LoadingStateProps {
  label: string;
  className?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({ label, className = '' }) => (
  <div
    role="status"
    aria-live="polite"
    className={`flex min-h-24 items-center justify-center gap-2.5 px-4 py-8 text-sm font-semibold txt-muted ${className}`}
  >
    <RiLoader4Line className="h-5 w-5 animate-spin text-[#81B64C]" aria-hidden="true" />
    <span>{label}</span>
  </div>
);

export const LoadingSkeleton: React.FC<{ count?: number; variant?: 'rows' | 'cards' }> = ({
  count = 4,
  variant = 'rows',
}) => (
  <div
    className={
      variant === 'cards'
        ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'
        : 'space-y-2.5'
    }
    aria-hidden="true"
  >
    {Array.from({ length: count }, (_, index) => (
      <div
        key={index}
        className={`animate-pulse rounded-xl apk-surface ${variant === 'cards' ? 'h-40 p-4' : 'h-16 p-3.5'}`}
      >
        <div className="flex h-full items-center gap-3">
          <div className="h-10 w-10 shrink-0 rounded-full apk-elevated" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3 w-2/5 rounded apk-elevated" />
            <div className="h-2.5 w-3/5 rounded apk-elevated" />
          </div>
          {variant === 'rows' && <div className="h-5 w-12 rounded apk-elevated" />}
        </div>
      </div>
    ))}
  </div>
);
