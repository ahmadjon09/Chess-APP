import { ColorSwatch } from '../common/ColorSwatch';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RiRobot2Fill } from 'react-icons/ri';
import { useSettings } from '../../context/SettingsContext';
import { RouteModal } from '../layout/RouteModal';

export const BotSetupModal: React.FC = () => {
  const { t } = useSettings();
  const navigate = useNavigate();

  const [level, setLevel] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [side, setSide] = useState<'w' | 'b' | 'random'>('w');
  const [tc, setTc] = useState<string>('untimed');

  const startBotGame = () => {
    const chosenSide = side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side;
    navigate(`/game/bot?level=${level}&side=${chosenSide}&tc=${encodeURIComponent(tc)}&id=${encodeURIComponent(globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`)}`, {
      replace: true,
    });
  };

  return (
    <RouteModal title={t.botModal.title} subtitle={t.botModal.subtitle}>
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-bold txt-muted mb-2">
            {t.botModal.difficulty}
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {([1, 2, 3, 4, 5] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevel(lvl)}
                className={`w-full flex items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-bold border transition ${
                  level === lvl
                    ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                    : 'apk-elevated txt-secondary'
                }`}
              >
                <span>{t.botModal.levels[lvl]}</span>
                <span className="text-xs font-mono opacity-80">L{lvl}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold txt-muted mb-2">
            {t.botModal.yourColor}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'w', label: t.playModal.sideWhite },
                { id: 'random', label: t.playModal.sideRandom },
                { id: 'b', label: t.playModal.sideBlack },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-label={opt.label}
                aria-pressed={side === opt.id}
                onClick={() => setSide(opt.id)}
                className={`rounded-lg py-2.5 text-xs font-bold border transition ${
                  side === opt.id
                    ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                    : 'apk-elevated txt-secondary'
                }`}
              >
                <ColorSwatch color={opt.id} />
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold txt-muted mb-2">
            {t.botModal.timeControl}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {['untimed', '5+0', '10+0'].map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setTc(opt)}
                className={`rounded-lg py-2 text-xs font-bold border transition ${
                  tc === opt
                    ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                    : 'apk-elevated txt-secondary'
                }`}
              >
                {opt === 'untimed' ? t.botModal.untimed : opt}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={startBotGame}
          className="w-full btn-chess-primary flex items-center justify-center gap-2 rounded-lg py-3.5 text-sm font-extrabold"
        >
          <RiRobot2Fill className="h-5 w-5" />
          {t.botModal.startBot}
        </button>
      </div>
    </RouteModal>
  );
};
