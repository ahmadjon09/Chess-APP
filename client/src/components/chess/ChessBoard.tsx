import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type { BoardThemeId, PieceThemeId } from '../../types';
import { ChessPieceSvg } from './ChessPieces';
import { useSettings } from '../../context/SettingsContext';
import { PromotionModal } from './PromotionModal';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export const BOARD_PALETTES: Record<
  BoardThemeId,
  { light: string; dark: string; lastLight: string; lastDark: string; coordLight: string; coordDark: string; texture?: string; lightTexture?: string; darkTexture?: string }
> = {
  artisan: { light: '#c29d80', dark: '#4e3b2c', lastLight: '#f3df81', lastDark: '#b39946', coordLight: '#513b2d', coordDark: '#f5e6cc', lightTexture: 'url(/boards/polyhaven-walnut.jpg)', darkTexture: 'url(/boards/polyhaven-light.jpg)' },
  emerald: {
    light: '#EEEED2',
    dark: '#769656',
    lastLight: '#F6F669',
    lastDark: '#BACA2B',
    coordLight: '#769656',
    coordDark: '#EEEED2',
  },
  walnut: {
    light: '#F0D9B5',
    dark: '#B58863',
    lastLight: '#F7EC74',
    lastDark: '#DAC34B',
    coordLight: '#946B46',
    coordDark: '#F0D9B5',
  },
  obsidian: {
    light: '#D1D5DB',
    dark: '#4B5563',
    lastLight: '#93C5FD',
    lastDark: '#3B82F6',
    coordLight: '#4B5563',
    coordDark: '#D1D5DB',
  },
  oak: { light: '#e8d2a7', dark: '#9e7045', lastLight: '#f4e491', lastDark: '#ba9e48', coordLight: '#79532f', coordDark: '#f5e4c2', texture: 'repeating-linear-gradient(8deg, transparent 0px, rgba(63,32,12,.08) 1px, transparent 3px, transparent 9px)' },
  rosewood: { light: '#ead4c3', dark: '#805043', lastLight: '#efd990', lastDark: '#aa824a', coordLight: '#754438', coordDark: '#f7e8dc', texture: 'repeating-linear-gradient(-6deg, transparent 0px, rgba(50,20,10,.1) 1px, transparent 2px, transparent 8px)' },
  maple: { light: '#f3e3c5', dark: '#bc9168', lastLight: '#f7e993', lastDark: '#c3ac57', coordLight: '#835d3c', coordDark: '#f7e9d3', texture: 'repeating-linear-gradient(4deg, transparent 0px, rgba(100,56,26,.07) 1px, transparent 2px, transparent 7px)' },
  ocean: { light: '#dbe9eb', dark: '#4e8296', lastLight: '#f2e99a', lastDark: '#81aa8a', coordLight: '#36687c', coordDark: '#e3f0f1' },
  sand: { light: '#f2e7cf', dark: '#be8954', lastLight: '#f7e98d', lastDark: '#c5a444', coordLight: '#91613a', coordDark: '#f9eedb' },
  registan: {
    light: '#F4E8D4',
    dark: '#2D6A73',
    lastLight: '#FDE68A',
    lastDark: '#14848F',
    coordLight: '#2D6A73',
    coordDark: '#F4E8D4',
  },
};

export interface ChessBoardProps {
  fen: string;
  orientation: 'w' | 'b';
  interactiveSide?: 'w' | 'b' | 'both' | null;
  pieceTheme: PieceThemeId;
  boardTheme: BoardThemeId;
  showCoords: boolean;
  allowPremove: boolean;
  lastMove?: { from: string; to: string } | null;
  analysisMarker?: { square: string; kind: 'best' | 'good' | 'forced' | 'inaccuracy' | 'mistake' | 'blunder'; symbol: string } | null;
  promoteTitle: string;
  onMove: (move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => void;
  // Fun Arena: bloklangan kvadratlar (o'rdak, muzlatilgan donalar)
  blockedSquares?: string[];
  // Fun Arena markerlar: portal/lava/meteor/shield/frozen/duck
  markers?: Record<string, { kind: string; label?: string }>;
  // Kvadrat tanlash rejimi (drop/o'rdak/qobiliyat nishoni)
  pickMode?: boolean;
  onSquareClick?: (sq: string) => void;
  // Chess960: qirolni g/c ga borish orqali kastling
  castle960?: boolean;
  // Fun Arena: maxsus qirol rasmi (yo'l yoki null)
  heroKing?: string | null;
}

interface SlideAnim {
  dxPct: number;
  dyPct: number;
  gliding: boolean;
}

function getSquareCoords(sq: string, orientation: 'w' | 'b'): { col: number; row: number } | null {
  if (!sq || sq.length < 2) return null;
  const fIdx = FILES.indexOf(sq[0]);
  const rIdx = RANKS.indexOf(sq[1]);
  if (fIdx === -1 || rIdx === -1) return null;
  return orientation === 'w'
    ? { col: fIdx, row: rIdx }
    : { col: 7 - fIdx, row: 7 - rIdx };
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation,
  interactiveSide = null,
  pieceTheme,
  boardTheme,
  showCoords,
  allowPremove,
  lastMove,
  analysisMarker,
  promoteTitle,
  onMove,
  blockedSquares,
  markers,
  pickMode = false,
  onSquareClick,
  castle960 = false,
  heroKing,
}) => {
  const { reduceMotion } = useSettings();
  const boardRef = useRef<HTMLDivElement | null>(null);
  const skipNextAnimRef = useRef(false);
  const prevMoveKeyRef = useRef<string>('');

  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [markedSquares, setMarkedSquares] = useState<Set<string>>(new Set());
  const [premove, setPremove] = useState<{ from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square; color: 'w' | 'b' } | null>(null);
  const [slideAnims, setSlideAnims] = useState<Record<string, SlideAnim>>({});
  const [dragState, setDragState] = useState<{
    from: Square;
    type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
    color: 'w' | 'b';
    x: number;
    y: number;
  } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const pieceAt = (square: Square) => chess.get(square);
  const turn = chess.turn();
  const inCheck = chess.isCheck();
  const palette = BOARD_PALETTES[boardTheme] || BOARD_PALETTES.emerald;

  // Trigger smooth 60fps slide transition on piece arrivals (including castling rook)
  useLayoutEffect(() => {
    const positionKey = fen;
    const moveKey = lastMove ? `${positionKey}|${lastMove.from}-${lastMove.to}` : positionKey;
    if (moveKey === prevMoveKeyRef.current) return;
    prevMoveKeyRef.current = moveKey;

    if (reduceMotion) {
      setSlideAnims({});
      return;
    }
    if (skipNextAnimRef.current) {
      skipNextAnimRef.current = false;
      setSlideAnims({});
      return;
    }

    if (!lastMove) {
      setSlideAnims({});
      return;
    }

    const fromC = getSquareCoords(lastMove.from, orientation);
    const toC = getSquareCoords(lastMove.to, orientation);
    if (!fromC || !toC) return;

    const initial: Record<string, SlideAnim> = {
      [lastMove.to]: {
        dxPct: (fromC.col - toC.col) * 100,
        dyPct: (fromC.row - toC.row) * 100,
        gliding: false,
      },
    };

    // Castling rook simultaneous slide
    const arrivedPiece = pieceAt(lastMove.to as Square);
    if (arrivedPiece?.type === 'k') {
      const castlingRooks: Record<string, { rFrom: string; rTo: string }> = {
        'e1-g1': { rFrom: 'h1', rTo: 'f1' },
        'e1-c1': { rFrom: 'a1', rTo: 'd1' },
        'e8-g8': { rFrom: 'h8', rTo: 'f8' },
        'e8-c8': { rFrom: 'a8', rTo: 'd8' },
      };
      const rookInfo = castlingRooks[`${lastMove.from}-${lastMove.to}`];
      if (rookInfo) {
        const rf = getSquareCoords(rookInfo.rFrom, orientation);
        const rt = getSquareCoords(rookInfo.rTo, orientation);
        if (rf && rt) {
          initial[rookInfo.rTo] = {
            dxPct: (rf.col - rt.col) * 100,
            dyPct: (rf.row - rt.row) * 100,
            gliding: false,
          };
        }
      }
    }

    setSlideAnims(initial);

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setSlideAnims((prev) => {
          const next: Record<string, SlideAnim> = {};
          for (const k of Object.keys(prev)) {
            next[k] = { dxPct: 0, dyPct: 0, gliding: true };
          }
          return next;
        });
      });
    });

    const timer = window.setTimeout(() => setSlideAnims({}), 180);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(timer);
    };
  }, [fen, lastMove?.from, lastMove?.to, orientation, chess, reduceMotion]);

  // Trigger queued premove automatically when turn arrives
  useEffect(() => {
    if (!premove || !interactiveSide) return;
    if (interactiveSide === 'both' || interactiveSide === turn) {
      const candidate = premove;
      setPremove(null);
      const legal = chess.moves({ verbose: true });
      const ok = legal.some((m) => m.from === candidate.from && m.to === candidate.to);
      if (ok) {
        onMove(candidate);
      }
    }
  }, [fen, turn, premove, interactiveSide, chess, onMove]);

  const kingInCheckSq = useMemo(() => {
    if (!inCheck) return null;
    const found = chess.findPiece({ type: 'k', color: turn });
    return found[0] || null;
  }, [chess, inCheck, turn]);

  const legalTargets = useMemo(() => {
    if (!selectedSq) return new Map<string, boolean>();
    const canActNow = interactiveSide === 'both' || interactiveSide === turn;
    if (!canActNow) return new Map<string, boolean>();
    const mvs = chess.moves({ square: selectedSq, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of mvs) {
      if (blockedSquares && blockedSquares.includes(m.to)) continue;
      map.set(m.to, Boolean(m.captured));
    }
    if (castle960) {
      const selPiece = chess.get(selectedSq as Square);
      if (selPiece && selPiece.type === 'k') {
        for (const dest of [`g${selectedSq[1]}`, `c${selectedSq[1]}`]) {
          if (dest !== selectedSq && !(blockedSquares && blockedSquares.includes(dest))) map.set(dest, false);
        }
      }
    }
    return map;
  }, [chess, selectedSq, interactiveSide, turn]);

  const displayRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === 'w' ? FILES : [...FILES].reverse();

  const canControlPiece = (pieceColor: 'w' | 'b', sq?: string) => {
    if (sq && blockedSquares && blockedSquares.includes(sq)) return false;
    if (!interactiveSide) return false;
    if (interactiveSide === 'both') return pieceColor === turn;
    if (pieceColor !== interactiveSide) return false;
    return pieceColor === turn || allowPremove;
  };

  const attemptMove = (from: Square, to: Square, viaDrag = false) => {
    if (from === to) {
      setSelectedSq(null);
      return;
    }
    const piece = pieceAt(from);
    if (!piece) return;

    const isMyTurn = interactiveSide === 'both' || interactiveSide === turn;
    if (!isMyTurn) {
      if (allowPremove && interactiveSide === piece.color) {
        const isPromo =
          piece.type === 'p' &&
          ((piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1'));
        setPremove({ from, to, promotion: isPromo ? 'q' : undefined });
        setSelectedSq(null);
      }
      return;
    }

    if (blockedSquares && (blockedSquares.includes(to) || blockedSquares.includes(from))) return;
    // Chess960: qirol g/c ga — server kastlingni tekshiradi.
    if (castle960 && piece.type === 'k' && (to[0] === 'g' || to[0] === 'c') && to[1] === from[1]) {
      setSelectedSq(null);
      setPremove(null);
      onMove({ from, to });
      return;
    }
    const legal = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (legal.length === 0) {
      const targetPiece = chess.get(to);
      if (targetPiece && canControlPiece(targetPiece.color)) {
        setSelectedSq(to);
      } else {
        setSelectedSq(null);
      }
      return;
    }

    const needsPromo = legal.some((m) => Boolean(m.promotion));
    if (needsPromo) {
      setPendingPromotion({ from, to, color: piece.color });
      setSelectedSq(null);
      return;
    }

    if (viaDrag) skipNextAnimRef.current = true;
    setSelectedSq(null);
    setPremove(null);
    onMove({ from, to });
  };

  const coordsToSquare = (clientX: number, clientY: number): Square | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const rx = (clientX - rect.left) / rect.width;
    const ry = (clientY - rect.top) / rect.height;
    if (rx < 0 || rx >= 1 || ry < 0 || ry >= 1) return null;
    const col = Math.floor(rx * 8);
    const row = Math.floor(ry * 8);
    const file = displayFiles[col];
    const rank = displayRanks[row];
    return `${file}${rank}` as Square;
  };

  const handlePointerDown = (e: React.PointerEvent, sq: Square) => {
    // Right-click square annotation (Chess.com style)
    if (e.button === 2) {
      e.preventDefault();
      setMarkedSquares((prev) => {
        const next = new Set(prev);
        if (next.has(sq)) next.delete(sq);
        else next.add(sq);
        return next;
      });
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Kvadrat tanlash rejimi (o'rdak/drop/qobiliyat): oddiy yurish emas, tanlash.
    if (pickMode && onSquareClick) {
      onSquareClick(sq);
      return;
    }

    if (markedSquares.size > 0) setMarkedSquares(new Set());
    const piece = pieceAt(sq);

    if (selectedSq && selectedSq !== sq) {
      const isTurn = interactiveSide === 'both' || interactiveSide === turn;
      if (
        legalTargets.has(sq) ||
        (!isTurn && allowPremove && interactiveSide && (!piece || piece.color !== interactiveSide))
      ) {
        attemptMove(selectedSq, sq, false);
        return;
      }
    }

    if (piece && canControlPiece(piece.color, sq)) {
      setSelectedSq(sq);
      setPremove(null);
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
      } catch {
        // iOS/WebKit throws NotFoundError if pointer capture wasn't acquired
      }
      setDragState({
        from: sq,
        type: piece.type,
        color: piece.color,
        x: e.clientX,
        y: e.clientY,
      });
    } else {
      setSelectedSq(null);
      setPremove(null);
    }
  };

  const attemptMoveRef = useRef(attemptMove);
  attemptMoveRef.current = attemptMove;
  const coordsToSquareRef = useRef(coordsToSquare);
  coordsToSquareRef.current = coordsToSquare;

  const activeDragFrom = dragState?.from || null;
  useEffect(() => {
    if (!activeDragFrom) return;
    const onMoveWin = (e: PointerEvent) => {
      setDragState((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
    };
    const onUpWin = (e: PointerEvent) => {
      const targetSq = coordsToSquareRef.current(e.clientX, e.clientY);
      setDragState(null);
      if (targetSq && targetSq !== activeDragFrom) {
        attemptMoveRef.current(activeDragFrom, targetSq, true);
      }
    };
    const onCancelWin = () => setDragState(null);
    window.addEventListener('pointermove', onMoveWin);
    window.addEventListener('pointerup', onUpWin);
    window.addEventListener('pointercancel', onCancelWin);
    return () => {
      window.removeEventListener('pointermove', onMoveWin);
      window.removeEventListener('pointerup', onUpWin);
      window.removeEventListener('pointercancel', onCancelWin);
    };
  }, [activeDragFrom]);

  const boardSizePx = boardRef.current?.clientWidth ? boardRef.current.clientWidth / 8 : 56;

  return (
    <div
      ref={boardRef}
      onContextMenu={(e) => e.preventDefault()}
      className="relative aspect-square w-full select-none overflow-hidden rounded-md shadow-apk border border-black/30"
      style={{ touchAction: 'none' }}
    >
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, fIdx) => {
            const sq = `${file}${rank}` as Square;
            const isLight = (rIdx + fIdx) % 2 === 0;
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isSelected = selectedSq === sq;
            const isPremoveSq = premove && (premove.from === sq || premove.to === sq);
            const isMarked = markedSquares.has(sq);
            const isKingCheck = kingInCheckSq === sq;
            const piece = pieceAt(sq);
            const isDraggingThis = dragState?.from === sq;
            const isLegalTarget = legalTargets.has(sq);
            const isCaptureTarget = legalTargets.get(sq) === true;
            const anim = slideAnims[sq];

            let bg = isLight ? palette.light : palette.dark;
            if (isLast) bg = isLight ? palette.lastLight : palette.lastDark;
            if (isSelected) bg = isLight ? '#F6F669' : '#BACA2B';
            if (isPremoveSq) bg = '#E06C53';

            const coordColor = isLight ? palette.coordLight : palette.coordDark;

            return (
              <div
                key={sq}
                onPointerDown={(e) => handlePointerDown(e, sq)}
                className="relative flex items-center justify-center cursor-pointer"
                style={{ backgroundColor: bg, backgroundImage: (isLast || isSelected || isPremoveSq) && palette.lightTexture ? undefined : (isLight ? palette.lightTexture : palette.darkTexture) || palette.texture, backgroundSize: 'cover' }}
                data-square={sq}
              >
                {isMarked && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: 'rgba(235, 97, 80, 0.72)' }}
                  />
                )}

                {isKingCheck && <div className="pointer-events-none absolute inset-0 square-in-check" />}

                {showCoords && fIdx === 0 && (
                  <span
                    className="pointer-events-none absolute left-0.5 top-0.5 text-[10px] font-bold leading-none opacity-90"
                    style={{ color: coordColor }}
                  >
                    {rank}
                  </span>
                )}

                {showCoords && rIdx === 7 && (
                  <span
                    className="pointer-events-none absolute bottom-0.5 right-1 text-[10px] font-bold leading-none opacity-90"
                    style={{ color: coordColor }}
                  >
                    {file}
                  </span>
                )}

                {piece && !isDraggingThis && (
                  <div
                    className={`h-[88%] w-[88%] pointer-events-none relative z-10 ${
                      anim?.gliding ? 'piece-glide' : ''
                    }`}
                    style={
                      anim
                        ? { transform: `translate3d(${anim.dxPct}%, ${anim.dyPct}%, 0)` }
                        : undefined
                    }
                  >
                    <ChessPieceSvg type={piece.type} color={piece.color} theme={pieceTheme} heroImage={piece.type === 'k' ? heroKing : undefined} />
                  </div>
                )}

                {analysisMarker?.square === sq && piece && (
                  <span role="img" aria-label={analysisMarker.kind} className={`pointer-events-none absolute z-30 -right-0.5 -top-0.5 flex h-[35%] w-[35%] min-h-[15px] min-w-[15px] items-center justify-center rounded-full border border-white/80 text-[clamp(9px,2vw,14px)] font-black leading-none text-white shadow ${analysisMarker.kind === 'blunder' || analysisMarker.kind === 'mistake' ? 'bg-rose-600' : analysisMarker.kind === 'inaccuracy' ? 'bg-amber-500' : 'bg-emerald-600'}`}>{analysisMarker.symbol}</span>
                )}

                {isLegalTarget && !isCaptureTarget && (
                  <span className="pointer-events-none absolute z-20 h-[30%] w-[30%] rounded-full bg-black/20" />
                )}
                {isLegalTarget && isCaptureTarget && (
                  <span className="pointer-events-none absolute z-20 inset-[5%] rounded-full border-[5px] border-black/20" />
                )}
                {markers && markers[sq] && (
                  <span
                    className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                    style={
                      markers[sq].kind === 'lava'
                        ? { background: 'radial-gradient(circle at 50% 55%, rgba(249,115,22,.85), rgba(185,28,28,.75) 70%)' }
                        : markers[sq].kind === 'portal'
                          ? { boxShadow: 'inset 0 0 0 3px rgba(192,132,252,.95), inset 0 0 14px rgba(168,85,247,.8)', borderRadius: 9999 }
                          : markers[sq].kind === 'meteor'
                            ? { boxShadow: 'inset 0 0 0 3px rgba(239,68,68,.95)', borderRadius: 6 }
                            : markers[sq].kind === 'shield'
                              ? { boxShadow: 'inset 0 0 0 3px rgba(59,130,246,.9)', borderRadius: 6 }
                              : markers[sq].kind === 'frozen'
                                ? { background: 'rgba(34,211,238,.35)', borderRadius: 6 }
                                : markers[sq].kind === 'duck'
                                  ? { boxShadow: 'inset 0 0 0 3px rgba(250,204,21,.95)', borderRadius: 6 }
                                  : undefined
                    }
                  >
                    <span className="text-[11px] font-black leading-none text-white drop-shadow-[0_1px_2px_rgba(0,0,0,.9)]">
                      {markers[sq].kind === 'meteor' ? '✛' : markers[sq].kind === 'frozen' ? '❄' : markers[sq].label || ''}
                    </span>
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>

      {dragState && (
        <div
          className="pointer-events-none fixed z-50"
          style={{
            left: dragState.x - boardSizePx * 0.56,
            top: dragState.y - boardSizePx * 0.68,
            width: boardSizePx * 1.12,
            height: boardSizePx * 1.12,
          }}
        >
          <ChessPieceSvg type={dragState.type} color={dragState.color} theme={pieceTheme} heroImage={dragState.type === 'k' ? heroKing : undefined} />
        </div>
      )}

      {pendingPromotion && (
        <PromotionModal
          color={pendingPromotion.color}
          pieceTheme={pieceTheme}
          title={promoteTitle}
          onSelect={(promo) => {
            onMove({ from: pendingPromotion.from, to: pendingPromotion.to, promotion: promo });
            setPendingPromotion(null);
          }}
          onCancel={() => setPendingPromotion(null)}
        />
      )}
    </div>
  );
};
