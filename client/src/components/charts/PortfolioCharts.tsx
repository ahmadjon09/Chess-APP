import React, { useState } from 'react';
import { FaChessPawn } from 'react-icons/fa6';
import { useSettings } from '../../context/SettingsContext';
import type { ModeBreakdown, RatingHistoryPoint } from '../../types';

interface RatingChartProps {
  points: RatingHistoryPoint[];
}

export const RatingTrajectoryChart: React.FC<RatingChartProps> = ({ points }) => {
  const { t } = useSettings();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const safePoints =
    points.length >= 2
      ? points
      : [
          ...(points.length === 1
            ? [
                {
                  ...points[0],
                  gameId: 'base',
                  rating: Math.max(400, points[0].rating - points[0].delta),
                  delta: 0,
                },
                points[0],
              ]
            : [
                {
                  gameId: 'b1',
                  date: new Date().toISOString(),
                  rating: 1200,
                  delta: 0,
                  result: '*',
                  opponent: '-',
                  timeControl: '5+0',
                },
                {
                  gameId: 'b2',
                  date: new Date().toISOString(),
                  rating: 1200,
                  delta: 0,
                  result: '*',
                  opponent: '-',
                  timeControl: '5+0',
                },
              ]),
        ];

  const ratings = safePoints.map((p) => p.rating);
  const rawMin = Math.min(...ratings);
  const rawMax = Math.max(...ratings);
  const pad = Math.max(25, Math.round((rawMax - rawMin) * 0.25));
  const minR = Math.max(350, rawMin - pad);
  const maxR = rawMax + pad;
  const span = Math.max(1, maxR - minR);

  const W = 540;
  const H = 190;
  const PL = 42;
  const PR = 14;
  const PT = 16;
  const PB = 26;
  const plotW = W - PL - PR;
  const plotH = H - PT - PB;

  const coords = safePoints.map((pt, i) => {
    const x = PL + (i / Math.max(1, safePoints.length - 1)) * plotW;
    const y = PT + (1 - (pt.rating - minR) / span) * plotH;
    return { x, y, pt };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(PT + plotH).toFixed(
    1
  )} L ${coords[0].x.toFixed(1)} ${(PT + plotH).toFixed(1)} Z`;

  const yTicks = [minR, Math.round((minR + maxR) / 2), maxR];
  const activePoint = hoveredIdx !== null ? coords[hoveredIdx] : coords[coords.length - 1];

  return (
    <div className="rounded-xl apk-surface p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-extrabold uppercase tracking-wider txt-muted">
          {t.players.ratingChart}
        </h3>
        {activePoint && (
          <div className="text-xs font-mono font-bold flex items-center gap-2">
            <span className="txt-primary">{activePoint.pt.rating}</span>
            {activePoint.pt.delta !== 0 && (
              <span
                className={activePoint.pt.delta > 0 ? 'text-[#81B64C]' : 'text-rose-500'}
              >
                {activePoint.pt.delta > 0 ? `+${activePoint.pt.delta}` : activePoint.pt.delta}
              </span>
            )}
            {activePoint.pt.opponent !== '-' && (
              <span className="txt-muted hidden sm:inline">
                vs {activePoint.pt.opponent} ({activePoint.pt.timeControl})
              </span>
            )}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-44 overflow-visible select-none"
        role="img"
        aria-label={t.players.ratingChart}
      >
        <defs>
          <linearGradient id="farzinRatingArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#81B64C" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#81B64C" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = PT + (1 - (tick - minR) / span) * plotH;
          return (
            <g key={tick}>
              <line
                x1={PL}
                x2={W - PR}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.1}
                strokeDasharray="3 3"
              />
              <text
                x={PL - 6}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="currentColor"
                opacity="0.55"
                fontFamily="monospace"
              >
                {tick}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#farzinRatingArea)" />
        <path
          d={linePath}
          className="rating-line"
          pathLength={1}
          fill="none"
          stroke="#81B64C"
          strokeWidth="2.6"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {coords.map((c, idx) => {
          const active = hoveredIdx === idx || (hoveredIdx === null && idx === coords.length - 1);
          return (
            <g key={`${c.pt.gameId}-${idx}`}>
              <circle
                cx={c.x}
                cy={c.y}
                r={active ? 5 : 3.2}
                fill={active ? '#FBBF24' : '#81B64C'}
                stroke="#262421"
                strokeWidth="1.5"
              />
              <circle
                cx={c.x}
                cy={c.y}
                r={14}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};

interface OutcomeBreakdownProps {
  online: { games: number; wins: number; draws: number; losses: number };
  offline: { games: number; wins: number; draws: number; losses: number };
}

export const OutcomeBreakdownChart: React.FC<OutcomeBreakdownProps> = ({ online, offline }) => {
  const { t } = useSettings();

  const totalWins = online.wins + offline.wins;
  const totalDraws = online.draws + offline.draws;
  const totalLosses = online.losses + offline.losses;
  const total = Math.max(1, totalWins + totalDraws + totalLosses);

  const r = 42;
  const circ = 2 * Math.PI * r;
  const winLen = (totalWins / total) * circ;
  const drawLen = (totalDraws / total) * circ;
  const lossLen = (totalLosses / total) * circ;
  const winRate =
    online.games + offline.games > 0
      ? Math.round((totalWins / (online.games + offline.games)) * 100)
      : 0;

  const renderStackedBar = (
    label: string,
    b: { games: number; wins: number; draws: number; losses: number }
  ) => {
    const sum = Math.max(1, b.games);
    const wPct = (b.wins / sum) * 100;
    const dPct = (b.draws / sum) * 100;
    const lPct = (b.losses / sum) * 100;
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold txt-primary">{label}</span>
          <span className="font-mono txt-muted">
            {b.wins}W / {b.draws}D / {b.losses}L ({b.games})
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full overflow-hidden apk-elevated flex">
          {b.games > 0 ? (
            <>
              <div style={{ width: `${wPct}%` }} className="bg-[#81B64C] h-full transition-all" />
              <div style={{ width: `${dPct}%` }} className="bg-amber-400 h-full transition-all" />
              <div style={{ width: `${lPct}%` }} className="bg-rose-500 h-full transition-all" />
            </>
          ) : (
            <div className="w-full h-full opacity-20 bg-neutral-500" />
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-xl apk-surface p-4 space-y-4">
      <h3 className="text-xs font-extrabold uppercase tracking-wider txt-muted">
        {t.players.wdlChart}
      </h3>

      <div className="flex flex-col sm:flex-row items-center gap-5">
        <div className="relative w-28 h-28 shrink-0">
          <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
            <circle
              cx="55"
              cy="55"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.12}
              strokeWidth="12"
            />
            {online.games + offline.games > 0 && (
              <>
                <circle
                  cx="55"
                  cy="55"
                  r={r}
                  fill="none"
                  stroke="#81B64C"
                  strokeWidth="12"
                  strokeDasharray={`${winLen} ${circ}`}
                  strokeDashoffset={0}
                />
                <circle
                  cx="55"
                  cy="55"
                  r={r}
                  fill="none"
                  stroke="#FBBF24"
                  strokeWidth="12"
                  strokeDasharray={`${drawLen} ${circ}`}
                  strokeDashoffset={-winLen}
                />
                <circle
                  cx="55"
                  cy="55"
                  r={r}
                  fill="none"
                  stroke="#F43F5E"
                  strokeWidth="12"
                  strokeDasharray={`${lossLen} ${circ}`}
                  strokeDashoffset={-(winLen + drawLen)}
                />
              </>
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-lg font-black txt-primary">{winRate}%</span>
            <span className="text-[10px] font-bold txt-muted">{t.profile.winRate}</span>
          </div>
        </div>

        <div className="flex-1 w-full space-y-3">
          {renderStackedBar(t.players.onlineStats, online)}
          {renderStackedBar(t.players.offlineStats, offline)}
          <div className="flex items-center gap-4 text-[11px] font-bold pt-1">
            <span className="inline-flex items-center gap-1.5 txt-secondary">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#81B64C]" /> {t.profile.wins}
            </span>
            <span className="inline-flex items-center gap-1.5 txt-secondary">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> {t.profile.draws}
            </span>
            <span className="inline-flex items-center gap-1.5 txt-secondary">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> {t.profile.losses}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ModeAndColorChart: React.FC<{ breakdown: ModeBreakdown }> = ({ breakdown }) => {
  const { t } = useSettings();

  const bars = [
    { label: 'Bullet (1+0)', ...breakdown.bullet, color: 'bg-amber-400' },
    { label: 'Blitz (3+2 / 5+0)', ...breakdown.blitz, color: 'bg-[#81B64C]' },
    { label: 'Rapid / Classical', ...breakdown.rapid, color: 'bg-sky-500' },
    {
      label: t.players.botMode,
      games: breakdown.offlineBot.games,
      wins: breakdown.offlineBot.wins,
      color: 'bg-purple-500',
    },
    {
      label: t.players.localMode,
      games: breakdown.offlineLocal.games,
      wins: breakdown.offlineLocal.wins,
      color: 'bg-teal-500',
    },
  ];
  const maxGames = Math.max(1, ...bars.map((b) => b.games));

  const wRate =
    breakdown.asWhite.games > 0
      ? Math.round((breakdown.asWhite.wins / breakdown.asWhite.games) * 100)
      : 0;
  const bRate =
    breakdown.asBlack.games > 0
      ? Math.round((breakdown.asBlack.wins / breakdown.asBlack.games) * 100)
      : 0;

  return (
    <div className="rounded-xl apk-surface p-4 space-y-4">
      <h3 className="text-xs font-extrabold uppercase tracking-wider txt-muted">
        {t.players.modeChart}
      </h3>

      <div className="space-y-2.5">
        {bars.map((bar) => {
          const widthPct = Math.round((bar.games / maxGames) * 100);
          const winRate = bar.games > 0 ? Math.round((bar.wins / bar.games) * 100) : 0;
          return (
            <div key={bar.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold txt-primary">{bar.label}</span>
                <span className="font-mono txt-muted">
                  {bar.games} ({bar.wins}W • {winRate}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full apk-elevated overflow-hidden">
                <div
                  style={{ width: `${bar.games > 0 ? Math.max(6, widthPct) : 0}%` }}
                  className={`h-full rounded-full ${bar.color} transition-all`}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <div className="rounded-lg apk-elevated p-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold txt-muted"><FaChessPawn aria-hidden="true" className="mr-1 inline text-neutral-300" /> {t.players.whiteSide}</div>
            <div className="font-mono text-sm font-black txt-primary">
              {breakdown.asWhite.wins}/{breakdown.asWhite.games}
            </div>
          </div>
          <span className="font-mono text-sm font-black text-[#81B64C]">{wRate}%</span>
        </div>
        <div className="rounded-lg apk-elevated p-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold txt-muted"><FaChessPawn aria-hidden="true" className="mr-1 inline txt-primary" /> {t.players.blackSide}</div>
            <div className="font-mono text-sm font-black txt-primary">
              {breakdown.asBlack.wins}/{breakdown.asBlack.games}
            </div>
          </div>
          <span className="font-mono text-sm font-black text-[#81B64C]">{bRate}%</span>
        </div>
      </div>
    </div>
  );
};
