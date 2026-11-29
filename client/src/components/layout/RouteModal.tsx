import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { RiCloseLine } from 'react-icons/ri';

interface RouteModalProps {
  title: string;
  subtitle?: string;
  fallbackPath?: string;
  maxWidth?: string;
  onClose?: () => void;
  children: React.ReactNode;
}

export const RouteModal: React.FC<RouteModalProps> = ({
  title,
  subtitle,
  fallbackPath = '/',
  maxWidth = 'max-w-lg',
  onClose,
  children,
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  const handleClose = () => {
    if (onClose) {
      onClose();
      return;
    }
    if (location.state?.backgroundLocation && window.history.state?.idx > 0) {
      navigate(-1);
    } else {
      navigate(fallbackPath, { replace: true });
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`apk-surface w-full ${maxWidth} max-h-[90dvh] min-h-0 flex flex-col rounded-xl shadow-apk overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold truncate txt-primary">{title}</h2>
            {subtitle && <p className="text-xs txt-muted truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="rounded-lg p-1.5 txt-muted hover:bg-[var(--bg-elevated)] hover:txt-primary transition"
          >
            <RiCloseLine className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4 safe-bottom">{children}</div>
      </div>
    </div>
  );
};
