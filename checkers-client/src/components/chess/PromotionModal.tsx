import React from 'react';
import type { PieceThemeId } from '../../types';
import { ChessPieceSvg } from './ChessPieces';

interface PromotionModalProps {
  color: 'w' | 'b';
  pieceTheme: PieceThemeId;
  title: string;
  onSelect: (piece: 'q' | 'r' | 'b' | 'n') => void;
  onCancel: () => void;
}

export const PromotionModal: React.FC<PromotionModalProps> = ({
  color,
  pieceTheme,
  title,
  onSelect,
  onCancel,
}) => {
  const options: Array<'q' | 'r' | 'b' | 'n'> = ['q', 'r', 'b', 'n'];
  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4"
      onClick={onCancel}
    >
      <div
        className="apk-surface rounded-xl p-4 shadow-apk max-w-xs w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-center text-sm font-bold txt-primary mb-3">{title}</p>
        <div className="grid grid-cols-4 gap-2">
          {options.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onSelect(p)}
              className="aspect-square rounded-lg apk-elevated hover:ring-2 hover:ring-[#81B64C] p-2 flex items-center justify-center active:scale-95 transition"
            >
              <ChessPieceSvg type={p} color={color} theme={pieceTheme} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
