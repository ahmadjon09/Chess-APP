import React, { useEffect } from 'react';
import { FaChessKing, FaCoins, FaCrown } from 'react-icons/fa6';
import {
  RiCloseLine,
  RiDownload2Line,
  RiEyeLine,
  RiRefreshLine,
  RiScales3Fill,
  RiSwordFill,
  RiTrophyFill,
} from 'react-icons/ri';
import { useSettings } from '../../context/SettingsContext';
import type { GamePlayerMeta } from '../../types';
import { AvatarWithFrame, UsernameStyled } from '../common/UserIdentity';
import { RatingBadge } from '../common/RatingBadge';

interface GameOverModalProps {
  open: boolean;
  result: string; // '1-0' | '0-1' | '1/2-1/2'
  termination: string;
  viewerSide: 'w' | 'b' | null; // null for spectator or Pass & Play
  white: GamePlayerMeta;
  black: GamePlayerMeta;
  ratingDelta?: { white: number; black: number } | null;
  coinRewards?: { white: number; black: number } | null;
  isOnlineRoom: boolean;
  rematchOfferBy?: 'w' | 'b' | null;
  onClose: () => void;
  onReview: () => void;
  onRematch: () => void;
  onNewGame: () => void;
  onDownloadPgn: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  open,
  result,
  termination,
  viewerSide,
  white,
  black,
  ratingDelta,
  coinRewards,
  isOnlineRoom,
  rematchOfferBy,
  onClose,
  onReview,
  onRematch,
  onNewGame,
  onDownloadPgn,
}) => {
  const { t } = useSettings();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !result || result === '*') return null;

  const isDraw = result === '1/2-1/2';
  const winnerSide: 'w' | 'b' | null = result === '1-0' ? 'w' : result === '0-1' ? 'b' : null;
  const outcome: 'win' | 'loss' | 'draw' | 'neutral' = isDraw
    ? 'draw'
    : viewerSide === null
    ? 'neutral'
    : viewerSide === winnerSide
    ? 'win'
    : 'loss';

  const termKey = (termination || 'normal') as keyof typeof t.game.terminations;
  const terminationLabel = t.game.terminations[termKey] || termination || '';

  const headline =
    outcome === 'win'
      ? t.game.win
      : outcome === 'loss'
      ? t.game.loss
      : outcome === 'draw'
      ? t.game.drawResult
      : winnerSide === 'w'
      ? t.game.whiteWon
      : t.game.blackWon;

  const headerBg =
    outcome === 'win'
      ? 'bg-[#81B64C] text-white'
      : outcome === 'loss'
      ? 'bg-[#9E2B2B] text-white'
      : outcome === 'draw'
      ? 'bg-[#5B5954] text-white'
      : 'bg-[#4E7837] text-white';

  const myDelta =
    ratingDelta && viewerSide
      ? viewerSide === 'w'
        ? ratingDelta.white
        : ratingDelta.black
      : null;
  const myCoins =
    coinRewards && viewerSide
      ? viewerSide === 'w'
        ? coinRewards.white
        : coinRewards.black
      : null;

  const myRematchSent = Boolean(isOnlineRoom && viewerSide && rematchOfferBy === viewerSide);
  const oppRematchSent = Boolean(
    isOnlineRoom && viewerSide && rematchOfferBy && rematchOfferBy !== viewerSide
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4 bg-black/70 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={headline}
    >
      <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl apk-surface shadow-2xl border border-[var(--border-strong)]">
        {/* Chess.com-style Colored Result Banner */}
        <div className={`relative px-5 pt-5 pb-4 text-center ${headerBg}`}>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="absolute right-3 top-3 rounded-lg bg-black/20 hover:bg-black/35 p-1.5 text-white transition"
          >
            <RiCloseLine className="h-5 w-5" />
          </button>

          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-black/20">
            {outcome === 'win' || outcome === 'neutral' ? (
              <RiTrophyFill className="h-7 w-7 text-amber-300" />
            ) : outcome === 'loss' ? (
              <FaChessKing className="h-7 w-7 -rotate-[22deg] text-rose-200" />
            ) : (
              <RiScales3Fill className="h-7 w-7 text-neutral-100" />
            )}
          </div>

          <h2 className="text-2xl font-black tracking-tight leading-tight">{headline}</h2>
          <p className="text-xs font-semibold opacity-90 mt-1">{terminationLabel}</p>
        </div>

        {/* Players Face-off */}
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            {/* White Player */}
            <div className="flex-1 flex flex-col items-center text-center min-w-0">
              <div
                className={`relative rounded-lg p-1 ${
                  winnerSide === 'w'
                    ? 'opacity-100'
                    : outcome === 'loss' && viewerSide === 'w'
                    ? 'opacity-90'
                    : 'opacity-95'
                }`}
              >
                {winnerSide === 'w' && (
                  <span className="absolute -top-2.5 -right-2.5 z-10 rounded-full bg-amber-400 p-1 text-neutral-950 shadow">
                    <FaCrown className="h-3 w-3" />
                  </span>
                )}
                <AvatarWithFrame
                  avatarUrl={white.avatarUrl}
                  avatarItem={white.equippedAvatar}
                  displayName={white.displayName}
                  frame={white.equippedFrame}
                  size="md"
                />
              </div>
              <UsernameStyled
                displayName={white.displayName}
                effect={white.equippedEffect}
                className="text-xs mt-2 max-w-full"
              />
              <span className="text-[11px] font-mono txt-muted">
                <RatingBadge rating={white.rating} />
                {ratingDelta && (
                  <span
                    className={`ml-1 font-bold ${
                      ratingDelta.white >= 0 ? 'text-[#81B64C]' : 'text-rose-500'
                    }`}
                  >
                    ({ratingDelta.white >= 0 ? `+${ratingDelta.white}` : ratingDelta.white})
                  </span>
                )}
              </span>
            </div>

            {/* Score Center Pill */}
            <div className="shrink-0 flex flex-col items-center">
              <div className="rounded-lg apk-elevated px-3 py-1.5 font-mono text-base font-black txt-primary border border-[var(--border-hairline)]">
                {result === '1/2-1/2' ? '½ - ½' : result.replace('-', ' - ')}
              </div>
              {myCoins !== null && myCoins > 0 && (
                <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-500 font-mono">
                  <FaCoins className="h-3 w-3" /> +{myCoins}
                </div>
              )}
              {myCoins === null && myDelta !== null && (
                <div
                  className={`mt-1 text-xs font-mono font-bold ${
                    myDelta >= 0 ? 'text-[#81B64C]' : 'text-rose-500'
                  }`}
                >
                  {myDelta >= 0 ? `+${myDelta}` : myDelta}
                </div>
              )}
            </div>

            {/* Black Player */}
            <div className="flex-1 flex flex-col items-center text-center min-w-0">
              <div
                className={`relative rounded-lg p-1 ${
                  winnerSide === 'b'
                    ? 'opacity-100'
                    : outcome === 'loss' && viewerSide === 'b'
                    ? 'opacity-90'
                    : 'opacity-95'
                }`}
              >
                {winnerSide === 'b' && (
                  <span className="absolute -top-2.5 -right-2.5 z-10 rounded-full bg-amber-400 p-1 text-neutral-950 shadow">
                    <FaCrown className="h-3 w-3" />
                  </span>
                )}
                <AvatarWithFrame
                  avatarUrl={black.avatarUrl}
                  avatarItem={black.equippedAvatar}
                  displayName={black.displayName}
                  frame={black.equippedFrame}
                  size="md"
                />
              </div>
              <UsernameStyled
                displayName={black.displayName}
                effect={black.equippedEffect}
                className="text-xs mt-2 max-w-full"
              />
              <span className="text-[11px] font-mono txt-muted">
                <RatingBadge rating={black.rating} />
                {ratingDelta && (
                  <span
                    className={`ml-1 font-bold ${
                      ratingDelta.black >= 0 ? 'text-[#81B64C]' : 'text-rose-500'
                    }`}
                  >
                    ({ratingDelta.black >= 0 ? `+${ratingDelta.black}` : ratingDelta.black})
                  </span>
                )}
              </span>
            </div>
          </div>

          {oppRematchSent && (
            <div className="rounded-lg bg-[#81B64C]/15 border border-[#81B64C]/40 px-3 py-2 text-center text-xs font-extrabold text-[#81B64C]">
              {t.game.opponentRematch}
            </div>
          )}

          {/* Primary Actions (Chess.com Layout) */}
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-2">
              {(!isOnlineRoom || viewerSide) && (
                <button
                  type="button"
                  disabled={myRematchSent}
                  onClick={onRematch}
                  className="btn-chess-primary rounded-xl py-3 px-3 text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <RiRefreshLine className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {myRematchSent
                      ? t.game.rematchSent
                      : oppRematchSent
                      ? t.game.acceptRematch
                      : t.game.rematch}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onNewGame}
                className={`${
                  !isOnlineRoom || viewerSide ? 'btn-chess-secondary' : 'col-span-2 btn-chess-primary'
                } rounded-xl py-3 px-3 text-xs font-extrabold flex items-center justify-center gap-1.5`}
              >
                <RiSwordFill className="h-4 w-4 shrink-0 text-[#81B64C]" />
                <span className="truncate">{t.game.newGame}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onReview}
                className="btn-chess-secondary rounded-xl py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <RiEyeLine className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.game.reviewBoard}</span>
              </button>

              <button
                type="button"
                onClick={onDownloadPgn}
                className="btn-chess-secondary rounded-xl py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <RiDownload2Line className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.game.pgnCopy}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
