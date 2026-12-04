import React from 'react';
import { RiLoader4Line } from 'react-icons/ri';

/** Inline loading indicator for a disabled action; label is localized by the caller. */
export const ButtonLoading: React.FC<{ label: string }> = ({ label }) => (
  <span role="status" aria-live="polite" className="inline-flex items-center justify-center gap-1.5">
    <RiLoader4Line aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
    <span>{label}</span>
  </span>
);
