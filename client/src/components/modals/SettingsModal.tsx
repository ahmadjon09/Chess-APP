import React from 'react';
import {
  RiCheckLine,
  RiDownload2Line,
  RiMoonFill,
  RiSunFill,
  RiVolumeMuteLine,
  RiVolumeUpLine,
} from 'react-icons/ri';
import { useSettings } from '../../context/SettingsContext';
import type { BoardThemeId, Language, PieceThemeId } from '../../types';
import { BOARD_PALETTES } from '../chess/ChessBoard';
import { ChessPieceSvg } from '../chess/ChessPieces';
import { RouteModal } from '../layout/RouteModal';

export const SettingsModal: React.FC = () => {
  const {
    t,
    lang,
    theme,
    pieceTheme,
    boardTheme,
    soundEnabled,
    soundVolume,
    hapticsEnabled,
    showCoords,
    allowPremove,
    reduceMotion,
    canInstallPwa,
    isInstalledPwa,
    promptInstallPwa,
    updateSettings,
  } = useSettings();

  const pieceThemes: PieceThemeId[] = ['neo', 'samarkand', 'staunton', 'bauhaus', 'cyber', 'wood', 'chessnut', 'fantasy', 'spatial', 'celtic'];
  const boardThemes: BoardThemeId[] = ['emerald', 'walnut', 'obsidian', 'registan', 'oak', 'rosewood', 'maple', 'ocean', 'sand'];

  return (
    <RouteModal title={t.settings.title} maxWidth="max-w-xl">
      <div className="space-y-5">
        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider txt-muted mb-2">
            {t.settings.language}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'uz', label: "O'zbekcha" },
                { id: 'ru', label: 'Русский' },
                { id: 'en', label: 'English' },
              ] as Array<{ id: Language; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettings({ lang: opt.id })}
                className={`rounded-lg py-2.5 px-3 text-xs sm:text-sm font-bold border transition ${
                  lang === opt.id
                    ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                    : 'apk-elevated txt-secondary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider txt-muted mb-2">
            {t.settings.appearance}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => updateSettings({ theme: 'dark' })}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-bold border transition ${
                theme === 'dark'
                  ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                  : 'apk-elevated txt-secondary'
              }`}
            >
              <RiMoonFill className="h-4 w-4" />
              {t.settings.dark}
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ theme: 'light' })}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-bold border transition ${
                theme === 'light'
                  ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#6DA33A]'
                  : 'apk-elevated txt-secondary'
              }`}
            >
              <RiSunFill className="h-4 w-4" />
              {t.settings.light}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider txt-muted mb-2">
            {t.settings.pieceTheme}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {pieceThemes.map((pt) => (
              <button
                key={pt}
                type="button"
                onClick={() => updateSettings({ pieceTheme: pt })}
                className={`flex items-center justify-between gap-2 rounded-lg p-2.5 border transition ${
                  pieceTheme === pt
                    ? 'bg-[#81B64C]/15 border-[#81B64C]'
                    : 'apk-elevated hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <div className="w-7 h-7">
                    <ChessPieceSvg type="k" color="w" theme={pt} />
                  </div>
                  <div className="w-7 h-7">
                    <ChessPieceSvg type="q" color="b" theme={pt} />
                  </div>
                  <div className="w-7 h-7">
                    <ChessPieceSvg type="n" color="w" theme={pt} />
                  </div>
                  <span className="ml-1 text-xs font-bold txt-primary">{t.settings.pieces[pt]}</span>
                </div>
                {pieceTheme === pt && <RiCheckLine className="h-4 w-4 text-[#81B64C] shrink-0" />}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider txt-muted mb-2">
            {t.settings.boardTheme}
          </label>
          <div className="grid grid-cols-2 gap-2">
            {boardThemes.map((bt) => {
              const pal = BOARD_PALETTES[bt];
              return (
                <button
                  key={bt}
                  type="button"
                  onClick={() => updateSettings({ boardTheme: bt })}
                  className={`flex items-center gap-2.5 rounded-lg p-2.5 border transition ${
                    boardTheme === bt
                      ? 'bg-[#81B64C]/15 border-[#81B64C]'
                      : 'apk-elevated hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <div className="grid grid-cols-2 w-8 h-8 rounded overflow-hidden shrink-0 border border-black/20">
                    <div style={{ backgroundColor: pal.light, backgroundImage: pal.texture }} />
                    <div style={{ backgroundColor: pal.dark, backgroundImage: pal.texture }} />
                    <div style={{ backgroundColor: pal.dark, backgroundImage: pal.texture }} />
                    <div style={{ backgroundColor: pal.light, backgroundImage: pal.texture }} />
                  </div>
                  <span className="text-xs font-bold truncate txt-primary">{t.settings.boards[bt]}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5 rounded-xl apk-elevated p-3">
          {[
            {
              key: 'soundEnabled' as const,
              label: t.settings.sound,
              val: soundEnabled,
              icon: soundEnabled ? RiVolumeUpLine : RiVolumeMuteLine,
            },
            { key: 'hapticsEnabled' as const, label: t.settings.haptics, val: hapticsEnabled },
            { key: 'showCoords' as const, label: t.settings.coordinates, val: showCoords },
            { key: 'allowPremove' as const, label: t.settings.premove, val: allowPremove },
            { key: 'reduceMotion' as const, label: lang === 'uz' ? 'Animatsiyalarni o‘chirish' : lang === 'ru' ? 'Отключить анимации' : 'Disable animations', val: reduceMotion },
          ].map((row) => (
            <button
              key={row.key}
              type="button"
              role="switch"
              aria-checked={row.val}
              onClick={() => updateSettings({ [row.key]: !row.val })}
              className="w-full flex items-center justify-between py-2 px-1 text-sm font-semibold txt-primary"
            >
              <span className="flex items-center gap-2">
                {row.icon && <row.icon className="h-4 w-4 text-[#81B64C]" />}
                {row.label}
              </span>
              <span
                className={`w-11 h-6 rounded-full p-0.5 transition flex items-center ${
                  row.val ? 'bg-[#81B64C] justify-end' : 'bg-neutral-500 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow" />
              </span>
            </button>
          ))}
        </div>

        <label className="block rounded-xl apk-elevated p-3 text-sm font-semibold txt-primary">
          <span className="flex items-center justify-between"><span>{lang === 'uz' ? 'Ovoz balandligi' : lang === 'ru' ? 'Громкость' : 'Volume'}</span><span className="font-mono txt-muted">{Math.round((Number.isFinite(soundVolume) ? soundVolume : 0.8) * 100)}%</span></span>
          <input type="range" min="0" max="100" step="5" value={Math.round((Number.isFinite(soundVolume) ? soundVolume : 0.8) * 100)} onChange={(e) => updateSettings({ soundVolume: Number(e.target.value) / 100 })} className="mt-3 w-full accent-[#81B64C]" />
        </label>

        {canInstallPwa ? (
          <button
            type="button"
            onClick={promptInstallPwa}
            className="w-full btn-chess-primary flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-extrabold"
          >
            <RiDownload2Line className="h-5 w-5" />
            {t.status.installApp}
          </button>
        ) : isInstalledPwa ? (
          <div className="text-center text-xs font-bold text-[#81B64C] py-1">
            <RiCheckLine className="mr-1 inline h-4 w-4" /> {t.status.installed}
          </div>
        ) : null}
      </div>
    </RouteModal>
  );
};
