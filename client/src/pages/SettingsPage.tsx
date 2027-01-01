import React from 'react';
import {
  RiCheckLine,
  RiDownload2Line,
  RiMoonFill,
  RiSunFill,
  RiVolumeMuteLine,
  RiVolumeUpLine,
} from 'react-icons/ri';
import { useSettings } from '../context/SettingsContext';
import type { BoardThemeId, Language, PieceThemeId } from '../types';
import { BOARD_PALETTES } from '../components/chess/ChessBoard';
import { ChessPieceSvg } from '../components/chess/ChessPieces';

import { Link } from 'react-router-dom';
import { soundEngine, type MoveSoundTheme } from '../utils/sound';
import { FighterSelect } from '../components/arena/FighterSelect';

export const SettingsPage: React.FC = () => {
  const {
    t,
    lang,
    theme,
    pieceTheme,
    boardTheme,
    soundEnabled,
    soundVolume,
    musicVolume,
    cinematicMode,
    fighterId,
    moveSoundTheme,
    hapticsEnabled,
    showCoords,
    allowPremove,
    reduceMotion,
    blurEnabled,
    canInstallPwa,
    isInstalledPwa,
    promptInstallPwa,
    updateSettings,
  } = useSettings();

  const pieceThemes: PieceThemeId[] = ['neo', 'samarkand', 'staunton', 'bauhaus', 'cyber', 'wood', 'chessnut', 'fantasy', 'spatial', 'celtic', 'rhosgfx'];
  const boardThemes: BoardThemeId[] = ['emerald', 'walnut', 'obsidian', 'registan', 'oak', 'rosewood', 'maple', 'ocean', 'sand', 'artisan'];

  return (
    <section className="mx-auto w-full max-w-3xl space-y-4"><h1 className="text-2xl font-black txt-primary">{t.settings.title}</h1><div className="rounded-xl apk-surface p-4 sm:p-6">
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

        <section className="rounded-xl apk-elevated p-3 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2"><div><h2 className="font-black txt-primary">{lang === 'uz' ? 'Doskangiz ko‘rinishi' : lang === 'ru' ? 'Вид вашей доски' : 'Your board'}</h2><p className="text-xs txt-muted">{lang === 'uz' ? 'Dona va doskani tanlab, natijani ko‘ring' : lang === 'ru' ? 'Выберите доску и фигуры' : 'Choose pieces and board to preview'}</p></div><Link className="text-xs font-bold text-[#81B64C]" to="/shop">{lang === 'uz' ? 'Fonlar · Shop' : lang === 'ru' ? 'Фоны · Магазин' : 'Backgrounds · Shop'} →</Link></div>
          <div className="grid grid-cols-4 mx-auto w-44 sm:w-52 overflow-hidden rounded-lg shadow-lg" aria-label={lang === 'uz' ? 'Doska namunasi' : lang === 'ru' ? 'Предпросмотр доски' : 'Board preview'}>
            {Array.from({ length: 16 }, (_, i) => { const pal = BOARD_PALETTES[boardTheme] || BOARD_PALETTES.emerald; const light = (Math.floor(i / 4) + i % 4) % 2 === 0; const type = i < 4 ? (['r', 'n', 'b', 'q'] as const)[i] : i >= 12 ? (['r', 'n', 'b', 'k'] as const)[i - 12] : 'p'; return <div key={i} className="aspect-square p-0.5" style={{ backgroundColor: light ? pal.light : pal.dark, backgroundImage: (light ? pal.lightTexture : pal.darkTexture) || pal.texture, backgroundSize: 'cover' }}><ChessPieceSvg type={type} color={i < 8 ? 'b' : 'w'} theme={pieceTheme} /></div>; })}
          </div>
        </section>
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
                    <div style={{ backgroundColor: pal.light, backgroundImage: pal.lightTexture || pal.texture, backgroundSize: 'cover' }} />
                    <div style={{ backgroundColor: pal.dark, backgroundImage: pal.darkTexture || pal.texture, backgroundSize: 'cover' }} />
                    <div style={{ backgroundColor: pal.dark, backgroundImage: pal.darkTexture || pal.texture, backgroundSize: 'cover' }} />
                    <div style={{ backgroundColor: pal.light, backgroundImage: pal.lightTexture || pal.texture, backgroundSize: 'cover' }} />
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
            { key: 'blurEnabled' as const, label: lang === 'uz' ? 'Fon blur effekti' : lang === 'ru' ? 'Размытие фона' : 'Background blur', val: blurEnabled },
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

        <section className="rounded-xl apk-elevated p-3 space-y-3">
          <h2 className="text-sm font-bold txt-primary">{lang === 'uz' ? 'Yurish ovozi' : lang === 'ru' ? 'Звук хода' : 'Move sound'}</h2>
          <div className="grid grid-cols-2 gap-2">{(['real-board', 'classic'] as MoveSoundTheme[]).map(value => <button key={value} type="button" aria-pressed={moveSoundTheme === value} onClick={() => { soundEngine.moveTheme = value; updateSettings({ moveSoundTheme: value }); void soundEngine.preview('move-self'); }} className={`rounded-lg border p-2 text-xs font-bold ${moveSoundTheme === value ? 'border-[#81B64C] bg-[#81B64C]/15 txt-primary' : 'apk-surface txt-secondary'}`}>{value === 'real-board' ? (lang === 'uz' ? 'Haqiqiy doska' : lang === 'ru' ? 'Настоящая доска' : 'Real board') : (lang === 'uz' ? 'Klassik' : lang === 'ru' ? 'Классика' : 'Classic')}</button>)}</div>
          <button type="button" disabled={!soundEnabled || soundVolume <= 0} onClick={() => void soundEngine.preview('capture')} className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50">▶ {lang === 'uz' ? 'Olish ovozini eshitish' : lang === 'ru' ? 'Прослушать взятие' : 'Preview capture'}</button>
        </section>

        <label className="block rounded-xl apk-elevated p-3 text-sm font-semibold txt-primary">
          <span className="flex items-center justify-between"><span>{lang === 'uz' ? 'Effektlar ovozi' : lang === 'ru' ? 'Звуки эффектов' : 'Effects volume'}</span><span className="font-mono txt-muted">{Math.round((Number.isFinite(soundVolume) ? soundVolume : 0.8) * 100)}%</span></span>
          <input type="range" min="0" max="100" step="5" value={Math.round((Number.isFinite(soundVolume) ? soundVolume : 0.8) * 100)} onChange={(e) => updateSettings({ soundVolume: Number(e.target.value) / 100 })} className="mt-3 w-full accent-[#81B64C]" />
        </label>

        <label className="block rounded-xl apk-elevated p-3 text-sm font-semibold txt-primary">
          <span className="flex items-center justify-between"><span>{lang === 'uz' ? 'Musiqa ovozi' : lang === 'ru' ? 'Музыка' : 'Music volume'}</span><span className="font-mono txt-muted">{Math.round((Number.isFinite(musicVolume) ? musicVolume : 0.5) * 100)}%</span></span>
          <input type="range" min="0" max="100" step="5" value={Math.round((Number.isFinite(musicVolume) ? musicVolume : 0.5) * 100)} onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) / 100 })} className="mt-3 w-full accent-[#81B64C]" />
        </label>

        <section className="rounded-xl apk-elevated p-3 space-y-2">
          <h2 className="text-sm font-bold txt-primary">{lang === 'uz' ? 'Kinematikalar (jang sahnalari)' : lang === 'ru' ? 'Кинематографичные сцены' : 'Cinematics'}</h2>
          <div className="grid grid-cols-3 gap-2">
            {([
              { id: 'full', uz: 'To‘liq', ru: 'Полные', en: 'Full' },
              { id: 'light', uz: 'Yengil', ru: 'Лёгкие', en: 'Light' },
              { id: 'off', uz: 'O‘chir', ru: 'Выкл', en: 'Off' },
            ] as const).map((opt) => (
              <button key={opt.id} type="button" aria-pressed={cinematicMode === opt.id}
                onClick={() => updateSettings({ cinematicMode: opt.id })}
                className={`rounded-lg border p-2 text-xs font-bold ${cinematicMode === opt.id ? 'border-[#81B64C] bg-[#81B64C]/15 txt-primary' : 'apk-surface txt-secondary'}`}>
                {lang === 'uz' ? opt.uz : lang === 'ru' ? opt.ru : opt.en}
              </button>
            ))}
          </div>
          <p className="text-[11px] txt-muted">{lang === 'uz' ? 'Harakat sezgirligi kamaytirilgan qurilmalarda kinematika avtomatik o‘chadi.' : lang === 'ru' ? 'На устройствах с уменьшенным движением кинематографика отключается автоматически.' : 'Cinematics auto-disable when reduced motion is preferred.'}</p>
        </section>

        <section className="rounded-xl apk-elevated p-3">
          <FighterSelect value={fighterId} onChange={(id) => updateSettings({ fighterId: id })} label={lang === 'uz' ? 'Standart jangchingiz' : lang === 'ru' ? 'Ваш боец по умолчанию' : 'Your default fighter'} />
        </section>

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
    </div></section>
  );
};
