import React from 'react';
import { RiSkipBackLine, RiArrowLeftSLine, RiPlayFill, RiPauseFill, RiArrowRightSLine, RiSkipForwardLine } from 'react-icons/ri';
import { useSettings } from '../../context/SettingsContext';

/** Thumb-friendly controls stay above the mobile navigation, outside scrolling panels. */
export const PlaybackBar: React.FC<{ ply: number; total: number; playing: boolean; onSeek: (ply: number) => void; onPlay: () => void }> = ({ ply, total, playing, onSeek, onPlay }) => {
  const { lang } = useSettings();
  const text = lang === 'uz' ? ['Birinchi yurish', 'Oldingi yurish', 'O‘ynatish', 'To‘xtatish', 'Keyingi yurish', 'Oxirgi yurish'] : lang === 'ru' ? ['Первый ход', 'Назад', 'Играть', 'Пауза', 'Вперёд', 'Последний ход'] : ['First move', 'Previous move', 'Play', 'Pause', 'Next move', 'Last move'];
  const button = 'flex h-11 min-w-0 items-center justify-center rounded-lg apk-elevated txt-primary disabled:opacity-35';
  return <div className="playback-dock md:hidden" role="group" aria-label={lang === 'uz' ? 'Qayta ko‘rish boshqaruvi' : lang === 'ru' ? 'Управление просмотром' : 'Replay controls'}>
    <div className="grid grid-cols-5 gap-1.5">
      <button type="button" aria-label={text[0]} disabled={ply <= 0} className={button} onClick={() => onSeek(0)}><RiSkipBackLine className="h-5 w-5" /></button>
      <button type="button" aria-label={text[1]} disabled={ply <= 0} className={button} onClick={() => onSeek(ply - 1)}><RiArrowLeftSLine className="h-6 w-6" /></button>
      <button type="button" aria-label={playing ? text[3] : text[2]} className="flex h-11 items-center justify-center rounded-lg btn-chess-primary" onClick={onPlay}>{playing ? <RiPauseFill className="h-6 w-6" /> : <RiPlayFill className="h-6 w-6" />}</button>
      <button type="button" aria-label={text[4]} disabled={ply >= total} className={button} onClick={() => onSeek(ply + 1)}><RiArrowRightSLine className="h-6 w-6" /></button>
      <button type="button" aria-label={text[5]} disabled={ply >= total} className={button} onClick={() => onSeek(total)}><RiSkipForwardLine className="h-5 w-5" /></button>
    </div>
  </div>;
};
