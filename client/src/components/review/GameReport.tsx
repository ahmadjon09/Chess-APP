import React, { useMemo } from 'react';
import { useSettings } from '../../context/SettingsContext';

export type ReportMoveKind = 'best' | 'good' | 'forced' | 'inaccuracy' | 'mistake' | 'blunder';

interface ReportAnnotation {
  ply: number;
  kind: ReportMoveKind;
  lossCp: number;
  evaluation: { type: 'cp' | 'mate'; value: number };
}

interface ReportData {
  status: 'pending' | 'ready' | 'error';
  analysis?: {
    annotations: ReportAnnotation[];
    analyzedPlies: number;
    totalPlies: number;
  };
}

const KIND_ORDER: ReportMoveKind[] = ['best', 'good', 'forced', 'inaccuracy', 'mistake', 'blunder'];
const KIND_BADGE: Record<ReportMoveKind, string> = {
  best: '★',
  good: '✓',
  forced: '→',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

/** Chess.com-style accuracy: 100 * exp(-avgLoss / scale), clamped. */
function accuracyFrom(annotations: ReportAnnotation[], side: 'w' | 'b', totalPlies: number): number | null {
  const mine = annotations.filter((a) => (a.ply % 2 === 1 ? 'w' : 'b') === side);
  if (!mine.length) return null;
  const avgLoss = mine.reduce((sum, a) => sum + Math.max(0, a.lossCp || 0), 0) / mine.length;
  const acc = 100 * Math.exp(-avgLoss / 220);
  // Unanalyzed plies drag the score slightly toward a neutral 85.
  const coverage = Math.min(1, mine.length / Math.max(1, totalPlies / 2));
  return Math.round((acc * coverage + 85 * (1 - coverage)) * 10) / 10;
}

/**
 * Post-game report: accuracy per side, move classification counts and an
 * evaluation sparkline, mirroring chess.com's "Game report" card.
 */
export const GameReport: React.FC<{
  data?: ReportData;
  whiteName: string;
  blackName: string;
}> = ({ data, whiteName, blackName }) => {
  const { t, lang } = useSettings();
  const analysis = data?.analysis;
  const ready = data?.status === 'ready' && analysis;

  const counts = useMemo(() => {
    const base = () => Object.fromEntries(KIND_ORDER.map((k) => [k, 0])) as Record<ReportMoveKind, number>;
    const white = base();
    const black = base();
    for (const a of analysis?.annotations || []) {
      const target = a.ply % 2 === 1 ? white : black;
      target[a.kind] = (target[a.kind] || 0) + 1;
    }
    return { white, black };
  }, [analysis]);

  const whiteAcc = useMemo(() => (ready ? accuracyFrom(analysis!.annotations, 'w', analysis!.totalPlies) : null), [ready, analysis]);
  const blackAcc = useMemo(() => (ready ? accuracyFrom(analysis!.annotations, 'b', analysis!.totalPlies) : null), [ready, analysis]);

  // Evaluation sparkline (white POV), sampled across the game.
  const spark = useMemo(() => {
    if (!ready) return null;
    const anns = analysis!.annotations;
    if (!anns.length) return null;
    const pts = anns.map((a) => {
      const cp = a.evaluation.type === 'mate' ? Math.sign(a.evaluation.value) * 1000 : a.evaluation.value;
      return Math.max(-800, Math.min(800, cp));
    });
    const w = 260;
    const h = 54;
    const step = w / Math.max(1, pts.length - 1);
    const path = pts
      .map((cp, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${(h / 2 - (cp / 800) * (h / 2)).toFixed(1)}`)
      .join(' ');
    return { path, w, h };
  }, [ready, analysis]);

  if (data?.status === 'pending') {
    return <p className="rounded-xl apk-surface p-4 text-xs txt-muted" role="status">{t.report.pending}</p>;
  }
  if (!ready) return null;

  const label = (kind: ReportMoveKind) => t.report.kinds[kind];
  const langIdx = lang === 'uz' ? 0 : lang === 'ru' ? 1 : 2;
  void langIdx;

  const Row = ({ name, acc, counts: c, tint }: { name: string; acc: number | null; counts: Record<ReportMoveKind, number>; tint: string }) => (
    <div className={`rounded-xl border border-[var(--border-hairline)] p-3 ${tint}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-bold txt-primary">{name}</span>
        <span className="font-mono text-lg font-black text-[#81B64C]">{acc ?? '-'}</span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {KIND_ORDER.map((kind) => (
          <span
            key={kind}
            title={label(kind)}
            className={`inline-flex items-center justify-between gap-1 rounded px-1.5 py-1 text-[10px] font-bold ${
              kind === 'blunder' || kind === 'mistake'
                ? 'bg-rose-500/15 text-rose-500'
                : kind === 'inaccuracy'
                ? 'bg-amber-500/15 text-amber-500'
                : 'bg-[#81B64C]/15 text-[#81B64C]'
            }`}
          >
            <span aria-hidden="true">{KIND_BADGE[kind]}</span>
            <span className="font-mono">{c[kind]}</span>
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <section className="rounded-xl apk-surface p-4 space-y-3" aria-label={t.report.title}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-black txt-primary">{t.report.title}</h3>
        <span className="text-[10px] txt-muted">
          {analysis!.analyzedPlies}/{analysis!.totalPlies}
        </span>
      </div>

      {spark && (
        <div className="rounded-lg apk-elevated p-2">
          <div className="mb-1 text-[10px] font-bold txt-muted">{t.report.graph}</div>
          <svg viewBox={`0 0 ${spark.w} ${spark.h}`} className="w-full" role="img" aria-label={t.report.graph}>
            <line x1="0" y1={spark.h / 2} x2={spark.w} y2={spark.h / 2} stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 3" />
            <path d={spark.path} fill="none" stroke="#81b64c" strokeWidth="2" strokeLinejoin="round" />
          </svg>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Row name={`${whiteName} (${t.report.white})`} acc={whiteAcc} counts={counts.white} tint="bg-white/[.03]" />
        <Row name={`${blackName} (${t.report.black})`} acc={blackAcc} counts={counts.black} tint="bg-black/20" />
      </div>

      <p className="text-[10px] txt-muted">
        {label('best')} · {label('good')} · {label('forced')} · {label('inaccuracy')} · {label('mistake')} · {label('blunder')}
      </p>
    </section>
  );
};

export default GameReport;
