import React, { useMemo } from 'react';
import { Chess } from 'chess.js';
import { RiWifiOffLine } from 'react-icons/ri';
import type { GamePlayerMeta, PieceThemeId } from '../../types';
import { UserIdentity } from '../common/UserIdentity';
import { ChessPieceSvg } from './ChessPieces';
import { useSettings } from '../../context/SettingsContext';

interface PlayerBarProps {
  player: GamePlayerMeta;
  color: 'w' | 'b';
  clockMs: number;
  isTurn: boolean;
  isGameActive: boolean;
  untimed?: boolean;
  disconnected?: boolean;
  disconnectLabel?: string;
  fen: string;
  pieceTheme: PieceThemeId;
  onPlayerClick?: () => void;
  isSelf?: boolean;
}

function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (safe < 10_000 && safe > 0) {
    const tenths = Math.floor((safe % 1000) / 100);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const START_COUNTS: Record<'p' | 'n' | 'b' | 'r' | 'q', number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VALS: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

export const PlayerBar: React.FC<PlayerBarProps> = ({
  player,
  color,
  clockMs,
  isTurn,
  isGameActive,
  untimed = false,
  disconnected = false,
  disconnectLabel = 'Offline',
  fen,
  pieceTheme,
  onPlayerClick,
  isSelf = false,
}) => {
  const { lang } = useSettings();
  const colorLabel = color === 'w' ? (lang === 'uz' ? 'Oq' : lang === 'ru' ? 'Белые' : 'White') : (lang === 'uz' ? 'Qora' : lang === 'ru' ? 'Чёрные' : 'Black');
  const youLabel = lang === 'uz' ? 'Siz' : lang === 'ru' ? 'Вы' : 'You';
  const turnLabel = lang === 'uz' ? 'Navbat' : lang === 'ru' ? 'Ход' : 'Turn';
  const isLowTime = !untimed && isGameActive && clockMs < 15_000;

  const { capturedBySide, materialLead } = useMemo(() => {
    try {
      const ch = new Chess(fen);
      const board = ch.board();
      const counts = {
        w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
        b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
      };
      for (const row of board) {
        for (const sq of row) {
          if (sq && sq.type !== 'k') {
            counts[sq.color][sq.type] += 1;
          }
        }
      }
      const enemyColor = color === 'w' ? 'b' : 'w';
      const captured: Array<'q' | 'r' | 'b' | 'n' | 'p'> = [];
      let myMat = 0;
      let enemyMat = 0;
      for (const t of ['q', 'r', 'b', 'n', 'p'] as const) {
        myMat += counts[color][t] * VALS[t];
        enemyMat += counts[enemyColor][t] * VALS[t];
        const missing = Math.max(0, START_COUNTS[t] - counts[enemyColor][t]);
        for (let i = 0; i < missing; i++) captured.push(t);
      }
      return { capturedBySide: captured, materialLead: myMat - enemyMat };
    } catch {
      return { capturedBySide: [], materialLead: 0 };
    }
  }, [fen, color]);

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 transition ${
        isTurn && isGameActive
          ? 'apk-surface ring-1 ring-[#81B64C]/70'
          : 'apk-surface opacity-95'
      }`}
    >
      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <UserIdentity
            displayName={player.displayName}
            avatarUrl={player.avatarUrl}
            avatarItem={player.equippedAvatar}
            rating={player.rating}
            frame={player.equippedFrame}
            effect={player.equippedEffect}
            size="xs"
            onClick={onPlayerClick}
          />
          <span className={`shrink-0 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${color === 'w' ? 'bg-white text-neutral-900' : 'bg-neutral-900 text-white ring-1 ring-white/30'}`}>
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${color === 'w' ? 'bg-neutral-700' : 'bg-neutral-100'}`} />{colorLabel}
          </span>
          {isSelf && <span className="shrink-0 text-[10px] font-bold text-[#81B64C]">{youLabel}</span>}
          {isTurn && isGameActive && <span className="sr-only" role="status">{turnLabel}: {player.displayName}</span>}
          {disconnected && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-500 animate-pulse">
              <RiWifiOffLine className="h-3 w-3" /> {disconnectLabel}
            </span>
          )}
        </div>

        {capturedBySide.length > 0 && (
          <div className="flex items-center gap-0.5 pl-10 h-4">
            {capturedBySide.slice(0, 12).map((pt, i) => (
              <span key={i} className="w-3.5 h-3.5 inline-block opacity-90">
                <ChessPieceSvg type={pt} color={color === 'w' ? 'b' : 'w'} theme={pieceTheme} />
              </span>
            ))}
            {materialLead > 0 && (
              <span className="ml-1 text-[11px] font-mono font-bold txt-secondary">
                +{materialLead}
              </span>
            )}
          </div>
        )}
      </div>

      {!untimed && (
        <div
          className={`shrink-0 rounded-md px-3 py-1.5 font-mono text-base sm:text-lg font-extrabold tracking-tight transition min-w-[78px] text-center ${
            isLowTime && isTurn
              ? 'bg-rose-600 text-white animate-pulse'
              : isTurn && isGameActive
              ? color === 'w'
                ? 'bg-white text-neutral-900 shadow-sm border border-black/15'
                : 'bg-neutral-900 text-white shadow-sm border border-white/15'
              : 'apk-elevated txt-muted'
          }`}
        >
          {formatClock(clockMs)}
        </div>
      )}
    </div>
  );
};
