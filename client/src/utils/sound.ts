export type ChessSoundKind =
  | 'move-self'
  | 'move-opponent'
  | 'capture'
  | 'castle'
  | 'move-check'
  | 'promote'
  | 'game-start'
  | 'game-end'
  | 'low-time';

const SOUND_FILES: Record<ChessSoundKind, string> = {
  'move-self': '/sounds/move-self.wav',
  'move-opponent': '/sounds/move-opponent.wav',
  capture: '/sounds/capture.wav',
  castle: '/sounds/castle.wav',
  'move-check': '/sounds/move-check.wav',
  promote: '/sounds/promote.wav',
  'game-start': '/sounds/game-start.wav',
  'game-end': '/sounds/game-end.wav',
  'low-time': '/sounds/low-time.wav',
};

export type MoveSoundTheme = 'classic' | 'real-board';
const BOARD_SOUND_FILES: Partial<Record<ChessSoundKind, string>> = {
  'move-self': '/sounds/real-board/board-move.wav',
  'move-opponent': '/sounds/real-board/board-move.wav',
  capture: '/sounds/real-board/board-capture.wav',
  castle: '/sounds/real-board/board-move.wav',
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<void>>();
  private preloaded = false;
  public enabled = true;
  public volume = 0.8;
  public moveTheme: MoveSoundTheme = 'classic';

  private url(kind: ChessSoundKind): string { return (this.moveTheme === 'real-board' && BOARD_SOUND_FILES[kind]) || SOUND_FILES[kind]; }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlockAndPreload() {
    const ctx = this.ensureContext();
    if (!ctx || this.preloaded) return;
    this.preloaded = true;
    (Object.keys(SOUND_FILES) as ChessSoundKind[]).forEach((kind) => {
      void this.loadSound(kind);
    });
  }

  private async loadSound(kind: ChessSoundKind): Promise<void> {
    const url = this.url(kind);
    if (this.buffers.has(url)) return;
    const existing = this.loading.get(url);
    if (existing) return existing;

    const p = (async () => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.buffers.set(url, decoded);
      } catch {
        // fallback handled dynamically on play
      }
    })();

    this.loading.set(url, p);
    void p.finally(() => this.loading.delete(url));
    return p;
  }

  public async preview(kind: ChessSoundKind) {
    if (!this.enabled || this.volume <= 0) return;
    this.ensureContext();
    await this.loadSound(kind);
    this.play(kind);
  }

  public play(kind: ChessSoundKind) {
    if (!this.enabled || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.preloaded) this.unlockAndPreload();

    const buf = this.buffers.get(this.url(kind));
    if (buf) {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = (kind === 'low-time' ? 0.55 : 0.85) * this.volume;
      src.buffer = buf;
      src.connect(gain).connect(ctx.destination);
      src.start(0);
      return;
    }

    // Immediate acoustic wood fallback while buffer finishes decoding on very first click
    void this.loadSound(kind);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = kind === 'capture' ? 145 : kind === 'move-check' ? 520 : 185;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(65, baseFreq * 0.45), now + 0.055);
    gain.gain.setValueAtTime(Math.max(0.001, 0.22 * this.volume), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }
}

export const soundEngine = new SoundEngine();

if (typeof window !== 'undefined') {
  const unlock = () => {
    soundEngine.unlockAndPreload();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

export function triggerHaptic(enabled: boolean, pattern: number | number[] = 10) {
  if (!enabled || typeof navigator === 'undefined' || !navigator.vibrate) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // unsupported browser
  }
}
