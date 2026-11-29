import React from 'react';
import useSWR from 'swr';
import { useSettings } from '../../context/SettingsContext';

interface Annotation { ply: number; kind: 'comeback_mate' | 'possible_mistake'; symbol: string; lossCp?: number }
interface AnalysisResponse {
  status: 'pending' | 'ready';
  analysis?: { approximate: boolean; analyzedPlies: number; totalPlies: number; annotations: Annotation[] };
}

export function useGameAnalysis(gameId: string | null) {
  const { data } = useSWR<AnalysisResponse>(gameId ? `/api/games/history/${encodeURIComponent(gameId)}/analysis` : null, {
    refreshInterval: (latest) => latest?.status === 'pending' ? 10000 : 0,
    shouldRetryOnError: false,
    revalidateOnFocus: false,
  });
  return data;
}

export const GameAnalysisBadge: React.FC<{ data?: AnalysisResponse; ply: number }> = ({ data, ply }) => {
  const { lang } = useSettings();
  if (!data) return null;
  if (data.status === 'pending') return <div className="text-xs txt-muted" role="status">{lang === 'uz' ? 'O‘yin tahlili kutilmoqda…' : lang === 'ru' ? 'Ожидание анализа…' : 'Analysis queued…'}</div>;
  const annotation = data.analysis?.annotations.find((item) => item.ply === ply);
  return <div className="space-y-1 text-xs" aria-live="polite">
    <div className="txt-muted">{lang === 'uz' ? 'Taxminiy 2 yurishli tahlil; Stockfish emas' : lang === 'ru' ? 'Приблизительный анализ на 2 полухода; не Stockfish' : 'Approximate 2-ply analysis; not Stockfish'}{data.analysis && data.analysis.analyzedPlies < data.analysis.totalPlies ? ` (${data.analysis.analyzedPlies}/${data.analysis.totalPlies})` : ''}</div>
    {annotation && <div className={`analysis-badge inline-flex rounded-lg px-3 py-1 font-extrabold ${annotation.kind === 'comeback_mate' ? 'bg-amber-500/20 text-amber-500' : 'bg-rose-500/20 text-rose-500'}`}>
      {annotation.symbol} {annotation.kind === 'comeback_mate' ? (lang === 'uz' ? 'Kamchilik bilan mat — afsonaviy yakun!' : lang === 'ru' ? 'Мат при материальном отставании!' : 'Checkmate from a material deficit!') : (lang === 'uz' ? 'Ehtimoliy xato' : lang === 'ru' ? 'Возможная ошибка' : 'Possible mistake')}
    </div>}
  </div>;
};
