// Reading time for the final board, not an animation: applies in reduced-motion mode too.
export const RESULT_DELAY_MS = 3000;

/** Duplicate finish events must not restart the delay or reopen a dismissed result. */
export function createResultTimer(open: () => void, timers: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'> = globalThis) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    schedule() {
      if (timer !== null) return;
      timer = timers.setTimeout(() => { timer = null; open(); }, RESULT_DELAY_MS);
    },
    cancel() {
      if (timer !== null) timers.clearTimeout(timer);
      timer = null;
    },
  };
}
