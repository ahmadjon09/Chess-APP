import React from 'react';
import type { PieceThemeId } from '../../types';

export interface PieceProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  theme?: PieceThemeId;
  className?: string;
  // Fun Arena maxsus qirol rasmi (generatsiya qilingan qahramon donasi)
  heroImage?: string | null;
}

const PALETTES: Record<
  Exclude<PieceThemeId, 'chessnut' | 'fantasy' | 'spatial' | 'celtic' | 'rhosgfx'>,
  {
    wTop: string;
    wBot: string;
    wStroke: string;
    wDetail: string;
    bTop: string;
    bBot: string;
    bStroke: string;
    bDetail: string;
  }
> = {
  neo: {
    wTop: '#FFFFFF',
    wBot: '#E2E8F0',
    wStroke: '#1E293B',
    wDetail: '#94A3B8',
    bTop: '#334155',
    bBot: '#0F172A',
    bStroke: '#E2E8F0',
    bDetail: '#64748B',
  },
  samarkand: {
    wTop: '#FFFBEB',
    wBot: '#FDE68A',
    wStroke: '#78350F',
    wDetail: '#0D9488',
    bTop: '#134E4A',
    bBot: '#042F2E',
    bStroke: '#FCD34D',
    bDetail: '#F59E0B',
  },
  staunton: {
    wTop: '#FAF5E8',
    wBot: '#DFD0B4',
    wStroke: '#292018',
    wDetail: '#8C7456',
    bTop: '#3F342C',
    bBot: '#1A1410',
    bStroke: '#EAE0CE',
    bDetail: '#9C8873',
  },
  bauhaus: {
    wTop: '#F8FAFC',
    wBot: '#CBD5E1',
    wStroke: '#0F172A',
    wDetail: '#10B981',
    bTop: '#1E293B',
    bBot: '#090D16',
    bStroke: '#94A3B8',
    bDetail: '#E5B85B',
  },
  wood: { wTop: '#f4dfb6', wBot: '#c99d66', wStroke: '#5c391e', wDetail: '#94683c', bTop: '#94603d', bBot: '#402318', bStroke: '#ead0a9', bDetail: '#ca9a69' },
  cyber: {
    wTop: '#ECFEFF',
    wBot: '#67E8F9',
    wStroke: '#083344',
    wDetail: '#06B6D4',
    bTop: '#3B0764',
    bBot: '#110424',
    bStroke: '#F472B6',
    bDetail: '#22D3EE',
  },
};

export const ChessPieceSvg: React.FC<PieceProps> = ({
  type,
  color,
  theme = 'neo',
  className = 'w-full h-full',
  heroImage,
}) => {
  if (type === 'k' && heroImage) {
    return (
      <span aria-hidden="true" className={`block ${className}`}>
        <img src={heroImage} alt="" draggable={false} loading="lazy"
          className={`h-full w-full object-cover rounded-[22%] ring-1 ring-black/40 shadow ${color === 'b' ? 'brightness-[0.78] contrast-125 saturate-[0.85]' : ''}`} />
      </span>
    );
  }
  if (theme === 'chessnut' || theme === 'fantasy' || theme === 'spatial' || theme === 'celtic' || theme === 'rhosgfx') {
    return <span aria-hidden="true" className={`block ${className}`} style={{ backgroundImage: `url(/pieces/${theme}/${color}${type.toUpperCase()}.svg)`, backgroundSize: 'contain', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }} />;
  }
  const pal = PALETTES[theme] || PALETTES.neo;
  const gradId = `fz-${theme}-${color}`;
  const top = color === 'w' ? pal.wTop : pal.bTop;
  const bot = color === 'w' ? pal.wBot : pal.bBot;
  const stroke = color === 'w' ? pal.wStroke : pal.bStroke;
  const detail = color === 'w' ? pal.wDetail : pal.bDetail;

  const isMinimal = theme === 'bauhaus';
  const isOrnate = theme === 'samarkand';
  const isCyber = theme === 'cyber';
  const sw = isMinimal ? 2.4 : 1.9;

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      style={{ filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.34))' }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={top} />
          <stop offset="100%" stopColor={bot} />
        </linearGradient>
      </defs>

      {isMinimal ? (
        // BAUHAUS MINIMAL ARCHITECTURAL SILHOUETTES
        <g fill={`url(#${gradId})`} stroke={stroke} strokeWidth={sw} strokeLinejoin="round">
          {type === 'p' && (
            <>
              <circle cx="32" cy="21" r="8.5" />
              <path d="M21 52 L27 31 L37 31 L43 52 Z" />
              <rect x="17" y="51" width="30" height="5" rx="2" />
            </>
          )}
          {type === 'r' && (
            <>
              <path d="M18 14 H24 V20 H29 V14 H35 V20 H40 V14 H46 V26 L42 30 V49 H22 V30 L18 26 Z" />
              <rect x="16" y="49" width="32" height="6" rx="2" />
            </>
          )}
          {type === 'n' && (
            <>
              <path d="M19 50 L22 30 L16 26 L23 15 L37 13 L45 21 L42 32 L32 34 L43 50 Z" />
              <circle cx="26" cy="21" r="2.2" fill={detail} stroke="none" />
              <rect x="16" y="50" width="32" height="6" rx="2" />
            </>
          )}
          {type === 'b' && (
            <>
              <circle cx="32" cy="11" r="3.5" fill={detail} />
              <path d="M32 15 C23 22 22 33 24 44 H40 C42 33 41 22 32 15 Z" />
              <line x1="27" y1="25" x2="37" y2="33" stroke={detail} strokeWidth="2.5" strokeLinecap="round" />
              <rect x="17" y="49" width="30" height="6" rx="2" />
            </>
          )}
          {type === 'q' && (
            <>
              <path d="M14 20 L23 33 L32 16 L41 33 L50 20 L45 48 H19 Z" />
              <circle cx="14" cy="17" r="3" fill={detail} />
              <circle cx="32" cy="13" r="3.5" fill={detail} />
              <circle cx="50" cy="17" r="3" fill={detail} />
              <rect x="16" y="49" width="32" height="6" rx="2" />
            </>
          )}
          {type === 'k' && (
            <>
              <path d="M32 7 V17 M27 12 H37" stroke={detail} strokeWidth="3.2" strokeLinecap="round" />
              <path d="M18 24 C23 18 41 18 46 24 L42 48 H22 Z" />
              <rect x="15" y="49" width="34" height="6" rx="2" />
            </>
          )}
        </g>
      ) : (
        // NEO / SAMARKAND / STAUNTON / CYBER SCULPTED FORMS
        <g fill={`url(#${gradId})`} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          {type === 'p' && (
            <>
              <circle cx="32" cy="18.5" r="7.5" />
              <path d="M25 26 C28 24.5 36 24.5 39 26 C40 28.5 38 30 37 31 C39.5 38 42.5 43.5 45 48 H19 C21.5 43.5 24.5 38 27 31 C26 30 24 28.5 25 26 Z" />
              <path d="M16 49.5 C16 47.5 18 47 20 47 H44 C46 47 48 47.5 48 49.5 V54 H16 Z" />
              {isOrnate && <circle cx="32" cy="39" r="2.2" fill={detail} stroke="none" />}
              {isCyber && <path d="M28 42 L32 35 L36 42" fill="none" stroke={detail} strokeWidth="1.6" />}
            </>
          )}

          {type === 'r' && (
            <>
              <path d="M17 13 H22 V18.5 H28 V13 H36 V18.5 H42 V13 H47 V24 L42.5 28.5 V45.5 L46.5 48.5 V54 H17.5 V48.5 L21.5 45.5 V28.5 L17 24 Z" />
              <line x1="21.5" y1="28.5" x2="42.5" y2="28.5" stroke={detail} strokeWidth="1.8" />
              <line x1="21.5" y1="45.5" x2="42.5" y2="45.5" stroke={detail} strokeWidth="1.8" />
              {isOrnate && (
                <path d="M28 45.5 V35 C28 32.5 36 32.5 36 35 V45.5" fill={detail} fillOpacity="0.32" stroke={detail} strokeWidth="1.4" />
              )}
              {isCyber && <rect x="27" y="33" width="10" height="8" rx="1" fill="none" stroke={detail} strokeWidth="1.5" />}
            </>
          )}

          {type === 'n' && (
            <>
              <path d="M21 48 C21 40 24.5 35 28 31.5 C23 31 19 32.5 16.5 29.5 C14.5 27.2 17 22.5 21 19 C22.5 17.5 23.5 15 24 12.5 C28.5 12 31 14 32 15.5 C39.5 15.5 45.5 21.5 46.5 31 C47.2 38 45.5 43.5 46.5 48 Z" />
              <path d="M16.5 48.5 H47.5 V54 H16.5 Z" />
              <path d="M34.5 20 C39 23 41.5 29 41.5 38" fill="none" stroke={detail} strokeWidth="1.8" />
              <circle cx="24" cy="21" r="1.8" fill={detail} stroke="none" />
              {isOrnate && <path d="M25 14 L29 9.5 L32 14" fill={detail} stroke={stroke} strokeWidth="1.2" />}
            </>
          )}

          {type === 'b' && (
            <>
              <circle cx="32" cy="11" r="3.4" fill={detail} />
              <path d="M32 15.2 C22.5 21 20 31.5 24.5 40.5 L22 47.5 H42 L39.5 40.5 C44 31.5 41.5 21 32 15.2 Z" />
              <path d="M26 26 L36 34 M32 23 V35" fill="none" stroke={detail} strokeWidth="2" />
              <path d="M17 48 H47 V53.5 H17 Z" />
              <path d="M22 44.5 H42" stroke={detail} strokeWidth="1.7" />
            </>
          )}

          {type === 'q' && (
            <>
              <circle cx="13" cy="20" r="2.7" fill={detail} />
              <circle cx="22.5" cy="15" r="2.7" fill={detail} />
              <circle cx="32" cy="12" r="3.2" fill={detail} />
              <circle cx="41.5" cy="15" r="2.7" fill={detail} />
              <circle cx="51" cy="20" r="2.7" fill={detail} />
              <path d="M14.5 22.8 L22 33 L23 18 L32 32 L41 18 L42 33 L49.5 22.8 L44 45.5 H20 Z" />
              <path d="M17 46 C22 44 42 44 47 46 V54 H17 Z" />
              <path d="M20.5 41.5 C26 39.5 38 39.5 43.5 41.5" fill="none" stroke={detail} strokeWidth="1.9" />
              {(isOrnate || isCyber) && (
                <polygon points="32,33 35.5,37 32,41 28.5,37" fill={detail} stroke="none" />
              )}
            </>
          )}

          {type === 'k' && (
            <>
              {isOrnate ? (
                <path d="M32 7 A5 5 0 1 0 36 14.5 A3.8 3.8 0 1 1 32 7 Z" fill={detail} stroke={stroke} strokeWidth="1.3" />
              ) : (
                <path d="M32 6.5 V16 M27.5 11 H36.5" stroke={detail} strokeWidth="2.8" />
              )}
              <path d="M32 16.5 C27 16.5 25 20 26 23 C19.5 20.5 14 24.5 15 31.5 C15.8 37.5 20 41.5 21 45.5 H43 C44 41.5 48.2 37.5 49 31.5 C50 24.5 44.5 20.5 38 23 C39 20 37 16.5 32 16.5 Z" />
              <path d="M21 41 C26.5 38.8 37.5 38.8 43 41" fill="none" stroke={detail} strokeWidth="1.9" />
              <path d="M16.5 46 C22 44 42 44 47.5 46 V54 H16.5 Z" />
              <path d="M32 23.5 V37.5" fill="none" stroke={detail} strokeWidth="1.6" />
            </>
          )}
        </g>
      )}
    </svg>
  );
};
