import { FaChessPawn } from 'react-icons/fa6';
import { RatingBadge } from '../components/common/RatingBadge';
import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { RiBroadcastLine, RiEyeLine, RiRefreshLine } from 'react-icons/ri';
import { useSettings } from '../context/SettingsContext';
import type { LiveGameSummary } from '../types';
import useSWR from 'swr';
import { LoadingSkeleton } from '../components/common/LoadingState';

export const WatchPage: React.FC = () => {
  const { t } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();

  const { data, error, isLoading, isValidating, mutate } = useSWR<{ games: LiveGameSummary[] }>(
    '/api/games/live',
    { refreshInterval: 8_000, revalidateOnFocus: true }
  );
  const games = data?.games || [];
  const loading = isLoading || isValidating;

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
          onClick={() => mutate()}
          className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-1.5"
        >
          <RiRefreshLine className={loading ? 'animate-spin' : ''} />
          {t.nav.watch}
        </button>
      </div>

      {isLoading && !data ? (
        <LoadingSkeleton count={4} variant="cards" />
      ) : error && !data ? (
        <div className="rounded-xl apk-surface p-8 text-center text-sm txt-muted">{t.common.error}</div>
      ) : games.length === 0 ? (
        <div className="rounded-xl apk-surface p-8 text-center space-y-3">
          <p className="text-sm txt-muted">{t.home.noLiveGames}</p>
          <button
            type="button"
            onClick={() => navigate('/play/new', { state: { backgroundLocation: location } })}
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
                  <FaChessPawn aria-hidden="true" className="mr-1 inline text-neutral-300" /> {g.white.displayName} <RatingBadge rating={g.white.rating} />
                </div>
                <div className="text-sm font-bold truncate txt-primary">
                  <FaChessPawn aria-hidden="true" className="mr-1 inline txt-primary" /> {g.black.displayName} <RatingBadge rating={g.black.rating} />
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
