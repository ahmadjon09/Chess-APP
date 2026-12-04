import React from 'react';

/** Discourages ordinary save/drag; client-visible URLs cannot be made secret. */
export const BackgroundImage: React.FC<{ src?: string | null; label?: string; className?: string; fit?: 'cover' | 'contain' | 'fill'; inset?: string }> = ({ src, label, className = '', fit = 'contain', inset }) => (
  <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} onContextMenu={(event) => event.preventDefault()} draggable={false}
    className={`block select-none ${className}`} style={{ backgroundImage: src ? `url(${JSON.stringify(src)})` : undefined, backgroundSize: inset || (fit === 'fill' ? '100% 100%' : fit), backgroundPosition: 'center', backgroundRepeat: 'no-repeat', WebkitTouchCallout: 'none' } as React.CSSProperties} />
);
