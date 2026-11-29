import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RiBroadcastLine, RiEyeLine, RiRefreshLine } from 'react-icons/ri';
import { useSettings } from '../context/SettingsContext';
import type { LiveGameSummary } from '../types';
import { apiFetch } from '../utils/api';

export const WatchPage: React.FC = () => {
  const { t } = useSettings();
  const navigate = useNavigate();

  const [games, setGames] = useState<LiveGameSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ games: LiveGameSummary[] }>('/api/games/live', {
        skipAuth: true,
      });
      setGames(res.games || []);
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 8000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black flex items-center gap-2 txt-primary">
            <RiBroadcastLine className="text-rose-500" />
            {t.home.liveMatches}
          </h1>
          <p className="text-xs txt-muted mt-0.5">{t.game.spectating}</p>
        </div>
        <button
          type="button"
          onClick={load}
          className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-1.5"
        >
          <RiRefreshLine className={loading ? 'animate-spin' : ''} />
          {t.nav.watch}
        </button>
      </div>

      {games.length === 0 ? (
        <div className="rounded-xl apk-surface p-8 text-center space-y-3">
          <p className="text-sm txt-muted">{t.home.noLiveGames}</p>
          <button
            type="button"
            onClick={() => navigate('/play/new')}
            className="btn-chess-primary rounded-lg px-5 py-2.5 text-xs font-extrabold"
          >
            {t.home.playOnline}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {games.map((g) => (
            <div
              key={g.id}
              className="rounded-xl apk-surface p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#81B64C]/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#81B64C]">
                    {g.timeControl}
                  </span>
                  <span className="text-xs txt-muted">
                    {g.moveCount} {t.game.moves} • {g.spectatorCount} {t.home.spectators}
                  </span>
                </div>
                <div className="text-sm font-bold truncate txt-primary">
                  ⬜ {g.white.displayName} ({g.white.rating})
                </div>
                <div className="text-sm font-bold truncate txt-primary">
                  ⬛ {g.black.displayName} ({g.black.rating})
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/game/${g.id}`)}
                className="shrink-0 btn-chess-primary flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-extrabold"
              >
                <RiEyeLine className="h-4 w-4" />
                {t.nav.watch}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
