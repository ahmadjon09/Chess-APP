import React from 'react';
import useSWR from 'swr';
import { useSettings } from '../../context/SettingsContext';

export type MoveKind = 'best' | 'good' | 'forced' | 'inaccuracy' | 'mistake' | 'blunder';
interface Score { type: 'cp' | 'mate'; value: number }
interface Annotation { ply: number; kind: MoveKind; symbol: string; lossCp: number; evaluation: Score; bestMove: string; pv: string[]; depth: number }
interface AnalysisResponse {
  status: 'pending' | 'ready' | 'error';
  analysis?: { engine: string; approximate: boolean; analyzedPlies: number; totalPlies: number; movetimeMs: number; annotations: Annotation[] };
}

export function useGameAnalysis(gameId: string | null): AnalysisResponse | undefined {
  const { data, error } = useSWR<AnalysisResponse>(gameId ? `/api/games/history/${encodeURIComponent(gameId)}/analysis` : null, {
    refreshInterval: (latest) => latest?.status === 'pending' ? 10000 : 0,
    shouldRetryOnError: false,
    revalidateOnFocus: false,
  });
  return error ? { status: 'error' } : data;
}

export const GameAnalysisBadge: React.FC<{ data?: AnalysisResponse; ply: number }> = ({ data, ply }) => {
  const { lang } = useSettings();
  if (!data) return null;
  if (data.status === 'pending') return <div className="text-xs txt-muted" role="status">{lang === 'uz' ? 'Stockfish tahlili navbatda; faol o‘yinlar tugagach boshlanadi…' : lang === 'ru' ? 'Анализ Stockfish в очереди; начнётся после активных игр…' : 'Stockfish analysis queued; starts after active games finish…'}</div>;
  if (data.status === 'error') return <div className="text-xs text-rose-500" role="status">{lang === 'uz' ? 'Tahlil hozircha mavjud emas. Keyinroq qayta urinib ko‘ring.' : lang === 'ru' ? 'Анализ временно недоступен. Попробуйте позже.' : 'Analysis is temporarily unavailable. Please try again later.'}</div>;
  const annotation = data.analysis?.annotations.find((item) => item.ply === ply);
  const labels: Record<MoveKind, [string, string, string]> = {
    best: ['Eng yaxshi', 'Лучший ход', 'Best'], good: ['Yaxshi', 'Хороший ход', 'Good'], forced: ['Majburiy', 'Вынужденный ход', 'Forced'],
    inaccuracy: ['Noaniqlik', 'Неточность', 'Inaccuracy'], mistake: ['Xato', 'Ошибка', 'Mistake'], blunder: ['Qo‘pol xato', 'Грубая ошибка', 'Blunder'],
  };
  const score = annotation?.evaluation;
  const evaluation = score && (score.type === 'mate' ? `#${score.value > 0 ? '+' : ''}${score.value}` : `${score.value > 0 ? '+' : ''}${(score.value / 100).toFixed(2)}`);
  return <div className="space-y-1 text-xs" aria-live="polite">
    <div className="txt-muted">Stockfish 18 Lite · {data.analysis?.movetimeMs} ms / {lang === 'uz' ? 'pozitsiya' : lang === 'ru' ? 'позиция' : 'position'} {data.analysis && data.analysis.analyzedPlies < data.analysis.totalPlies ? `(${data.analysis.analyzedPlies}/${data.analysis.totalPlies})` : ''} · {lang === 'uz' ? 'tasnif taxminiy' : lang === 'ru' ? 'оценка хода приблизительная' : 'classifications approximate'}</div>
    {annotation && <div className="flex flex-wrap items-center gap-2">
      <span className={`analysis-badge inline-flex rounded-lg px-3 py-1 font-extrabold ${annotation.kind === 'blunder' || annotation.kind === 'mistake' ? 'bg-rose-500/20 text-rose-500' : annotation.kind === 'inaccuracy' ? 'bg-amber-500/20 text-amber-500' : 'bg-emerald-500/20 text-emerald-500'}`}>{annotation.symbol} {labels[annotation.kind][lang === 'uz' ? 0 : lang === 'ru' ? 1 : 2]}</span>
      <span className="txt-secondary">{lang === 'uz' ? 'Oq uchun baho' : lang === 'ru' ? 'Оценка за белых' : 'White evaluation'}: {evaluation} · {lang === 'uz' ? 'Eng yaxshi' : lang === 'ru' ? 'Лучший ход' : 'Best'}: {annotation.bestMove} · depth {annotation.depth}</span>
      {annotation.pv.length > 0 && <span className="w-full txt-muted">{lang === 'uz' ? 'Variant' : lang === 'ru' ? 'Вариант' : 'Line'}: {annotation.pv.join(' ')}</span>}
    </div>}
  </div>;
};
