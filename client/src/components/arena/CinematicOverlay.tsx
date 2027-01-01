import React, { useEffect, useRef } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { fighterById, type Fighter } from '../../arena/fighters';
import { playSynthHit } from '../../utils/sound';

// PixiJS tanlandi (Three.js emas): 2D zarra/sprite render mid-phone'larda 60fps,
// paket yengil, lazy chunk sifatida yuklanadi. Justification: docs/PLAN.md.
export interface FxEvent {
  id: string;
  ability?: string;
  by?: 'w' | 'b';
  fighters?: { w: string; b: string };
  variant?: string;
  ts?: number;
}

type Gfx = InstanceType<(typeof import('pixi.js'))['Graphics']>;

function hex(color: string): number { return parseInt(color.replace('#', ''), 16); }

function drawAura(g: Gfx, x: number, y: number, r: number, color: string, t: number) {
  for (let i = 3; i >= 1; i--) {
    g.circle(x, y + r * 0.55, r * 0.42 * i + Math.sin(t * 0.02 + i) * 3)
      .fill({ color: hex(color), alpha: 0.05 + 0.03 * (4 - i) });
  }
}

function drawFighter(g: Gfx, f: Fighter, x: number, y: number, flip: boolean, t: number, hurt: boolean) {
  const A = hex(f.colorA); const B = hex(f.colorB);
  const s = flip ? -1 : 1;
  const bob = Math.sin(t * 0.008) * 3;
  const yy = y + bob;
  const body = hurt ? 0xF8FAFC : A;
  const trim = hurt ? 0xFCA5A5 : B;
  const limb = (x1: number, y1: number, x2: number, y2: number, wdt: number, color: number) => {
    g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: wdt, color, alpha: 1, cap: 'round' });
  };
  // aura
  drawAura(g, x, yy, 64, f.colorA, t);
  // yer soyasi
  g.ellipse(x, y + 58, 44, 10).fill({ color: 0x000000, alpha: 0.35 });

  switch (f.silhouette) {
    case 'mage': {
      // libos (trapeziya) + etik
      g.moveTo(x - 26 * s, yy + 56).lineTo(x - 12 * s, yy - 14).lineTo(x + 12 * s, yy - 14).lineTo(x + 26 * s, yy + 56).closePath().fill({ color: body });
      g.moveTo(x - 26 * s, yy + 56).lineTo(x + 26 * s, yy + 56).stroke({ width: 5, color: trim, cap: 'round' });
      // bosh + shapka konusi
      g.circle(x, yy - 24, 11).fill({ color: 0xFDE68A });
      g.moveTo(x - 17 * s, yy - 30).lineTo(x + 3 * s, yy - 58 + Math.sin(t * 0.01) * 2).lineTo(x + 17 * s, yy - 30).closePath().fill({ color: trim });
      g.ellipse(x, yy - 30, 19, 5).fill({ color: trim });
      // tayoq + orb
      limb(x + 16 * s, yy + 18, x + 30 * s, yy - 34, 4, 0x92400E);
      g.circle(x + 30 * s, yy - 40, 7 + Math.sin(t * 0.02) * 1.5).fill({ color: B, alpha: 0.95 });
      g.circle(x + 30 * s, yy - 40, 12).fill({ color: B, alpha: 0.25 });
      break;
    }
    case 'tyrant': {
      // massiv tana + shoxlar + bolg'a
      g.roundRect(x - 30, yy - 10, 60, 66, 14).fill({ color: body });
      g.roundRect(x - 34, yy + 48, 26, 12, 5).fill({ color: trim });
      g.roundRect(x + 8, yy + 48, 26, 12, 5).fill({ color: trim });
      g.circle(x, yy - 26, 15).fill({ color: 0xFDBA74 });
      g.moveTo(x - 12 * s, yy - 36).quadraticCurveTo(x - 26 * s, yy - 50, x - 30 * s, yy - 34).stroke({ width: 6, color: trim, cap: 'round' });
      g.moveTo(x + 12 * s, yy - 36).quadraticCurveTo(x + 26 * s, yy - 50, x + 30 * s, yy - 34).stroke({ width: 6, color: trim, cap: 'round' });
      g.circle(x - 5 * s, yy - 27, 2.2).fill({ color: 0x111827 });
      g.circle(x + 5 * s, yy - 27, 2.2).fill({ color: 0x111827 });
      limb(x + 26 * s, yy + 4, x + 44 * s, yy - 18, 10, trim);
      g.roundRect(x + 36 * s, yy - 34, 22, 16, 4).fill({ color: 0x78350F }).stroke({ width: 2, color: B });
      break;
    }
    case 'samurai': {
      // zirh + katana + tugun
      g.moveTo(x - 22 * s, yy + 54).lineTo(x - 16 * s, yy - 8).lineTo(x + 16 * s, yy - 8).lineTo(x + 22 * s, yy + 54).closePath().fill({ color: body });
      g.moveTo(x - 17 * s, yy + 12).lineTo(x + 17 * s, yy + 12).stroke({ width: 5, color: trim });
      g.circle(x, yy - 20, 11).fill({ color: 0xFDE68A });
      g.circle(x + 4 * s, yy - 32, 5).fill({ color: trim });
      g.moveTo(x - 18 * s, yy - 26).lineTo(x + 18 * s, yy - 26).stroke({ width: 5, color: 0x78350F, cap: 'round' });
      limb(x + 14 * s, yy, x + 38 * s, yy - 20, 4, 0xE2E8F0);
      limb(x + 30 * s, yy - 14, x + 44 * s, yy - 26, 4, B);
      break;
    }
    case 'dragon': {
      // ilon tanasi + qanotlar + bosh
      g.moveTo(x - 44 * s, yy + 46);
      g.bezierCurveTo(x - 20 * s, yy + 10, x - 26 * s, yy + 26, x - 4 * s, yy - 2);
      g.bezierCurveTo(x + 14 * s, yy - 24, x + 22 * s, yy - 8, x + 30 * s, yy - 18);
      g.stroke({ width: 13, color: body, cap: 'round' });
      g.moveTo(x - 6 * s, yy - 6).lineTo(x - 34 * s, yy - 38).lineTo(x + 2 * s, yy - 30).closePath().fill({ color: trim, alpha: 0.85 });
      g.moveTo(x + 6 * s, yy - 12).lineTo(x - 12 * s, yy - 44).lineTo(x + 16 * s, yy - 36).closePath().fill({ color: trim, alpha: 0.7 });
      g.circle(x + 30 * s, yy - 20, 10).fill({ color: trim });
      g.moveTo(x + 36 * s, yy - 24).lineTo(x + 50 * s, yy - 28).stroke({ width: 4, color: B, cap: 'round' });
      g.moveTo(x + 36 * s, yy - 16).lineTo(x + 48 * s, yy - 12).stroke({ width: 4, color: B, cap: 'round' });
      break;
    }
    case 'giant': {
      // ulkan tana + katta mushtlar
      g.roundRect(x - 34, yy - 16, 68, 72, 20).fill({ color: body });
      g.roundRect(x - 38, yy + 48, 30, 14, 6).fill({ color: trim });
      g.roundRect(x + 8, yy + 48, 30, 14, 6).fill({ color: trim });
      g.circle(x, yy - 30, 16).fill({ color: 0xCBD5E1 });
      g.circle(x - 44 * s, yy + 16, 15).fill({ color: trim });
      g.circle(x + 44 * s, yy + 12, 15).fill({ color: trim });
      g.moveTo(x - 10 * s, yy - 36).lineTo(x + 10 * s, yy - 36).stroke({ width: 4, color: 0x0F172A, cap: 'round' });
      break;
    }
    case 'titan': {
      // mech: burchakli tana + yadro
      g.roundRect(x - 28, yy - 12, 56, 64, 8).fill({ color: body }).stroke({ width: 3, color: trim });
      g.roundRect(x - 30, yy + 44, 22, 14, 4).fill({ color: trim });
      g.roundRect(x + 8, yy + 44, 22, 14, 4).fill({ color: trim });
      g.roundRect(x - 16, yy - 34, 32, 24, 6).fill({ color: 0x451A03 }).stroke({ width: 2, color: trim });
      g.circle(x, yy - 22, 5).fill({ color: B, alpha: 0.95 });
      g.circle(x, yy + 16, 10 + Math.sin(t * 0.015) * 2).fill({ color: B, alpha: 0.9 });
      g.circle(x, yy + 16, 17).fill({ color: B, alpha: 0.25 });
      limb(x - 24 * s, yy - 30, x - 26 * s, yy - 44, 3, trim);
      g.circle(x - 26 * s, yy - 46, 4).fill({ color: 0xF87171 });
      g.roundRect(x + 26 * s, yy - 4, 18, 30, 5).fill({ color: trim });
      break;
    }
    case 'witch': {
      // ko'ylak + shapka + qamchi
      g.moveTo(x - 30 * s, yy + 56).lineTo(x - 8 * s, yy - 10).lineTo(x + 14 * s, yy - 10).lineTo(x + 30 * s, yy + 56).closePath().fill({ color: body });
      g.circle(x + 2 * s, yy - 20, 10).fill({ color: 0xBBF7D0 });
      g.moveTo(x - 14 * s, yy - 26).lineTo(x + 10 * s, yy - 52).lineTo(x + 20 * s, yy - 24).closePath().fill({ color: trim });
      g.moveTo(x + 16 * s, yy + 2).quadraticCurveTo(x + 44 * s, yy + 10 + Math.sin(t * 0.02) * 4, x + 52 * s, yy - 8).stroke({ width: 4, color: B, cap: 'round' });
      g.moveTo(x - 24 * s, yy + 40).lineTo(x + 24 * s, yy + 46).stroke({ width: 4, color: trim });
      break;
    }
    case 'serpent': {
      // to'lqinli tana + bosh
      g.moveTo(x - 44 * s, yy + 44);
      g.bezierCurveTo(x - 24 * s, yy + 58, x - 16 * s, yy + 18, x + 2 * s, yy + 30);
      g.bezierCurveTo(x + 18 * s, yy + 40, x + 16 * s, yy - 6, x + 26 * s, yy - 16);
      g.stroke({ width: 14, color: body, cap: 'round' });
      g.ellipse(x + 28 * s, yy - 20, 15, 11).fill({ color: trim });
      g.circle(x + 32 * s, yy - 22, 2.4).fill({ color: 0x022C22 });
      g.moveTo(x + 40 * s, yy - 18).lineTo(x + 54 * s, yy - 18).stroke({ width: 3, color: 0xF87171, cap: 'round' });
      g.moveTo(x + 20 * s, yy - 26).lineTo(x + 12 * s, yy - 40).stroke({ width: 5, color: B, cap: 'round' });
      g.moveTo(x + 32 * s, yy - 28).lineTo(x + 28 * s, yy - 44).stroke({ width: 5, color: B, cap: 'round' });
      break;
    }
  }
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: number; size: number }

export const CinematicOverlay: React.FC<{ fx: FxEvent; onDone: () => void }> = ({ fx, onDone }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<unknown>(null);
  const doneRef = useRef(false);
  const { cinematicMode, reduceMotion, soundEnabled, lang } = useSettings();
  const interesting = fx.id !== 'move';
  const attacker = fighterById((fx.by === 'b' ? fx.fighters?.b : fx.fighters?.w) || 'voidMage');
  const defender = fighterById((fx.by === 'b' ? fx.fighters?.w : fx.fighters?.b) || 'flameTyrant');
  const showUltimate = fx.id === 'ability' || fx.id === 'check';

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  };

  useEffect(() => {
    if (!interesting || cinematicMode === 'off' || reduceMotion) { finish(); return; }
    let cancelled = false;
    let app: InstanceType<(typeof import('pixi.js'))['Application']> | null = null;
    const light = cinematicMode === 'light';
    const DURATION = light ? 950 : 1850;

    (async () => {
      let PIXI: typeof import('pixi.js');
      try { PIXI = await import('pixi.js'); } catch { finish(); return; }
      if (cancelled || !hostRef.current) return;
      try {
        app = new PIXI.Application();
        appRef.current = app;
        await app.init({
          width: Math.min(window.innerWidth, 640), height: Math.min(window.innerHeight * 0.5, 420),
          backgroundAlpha: 0, antialias: true, resolution: Math.min(window.devicePixelRatio || 1, 2),
          autoDensity: true,
        });
        if (cancelled || !hostRef.current) return;
        hostRef.current.appendChild(app.canvas);

        const pixiApp = app;
        const W = pixiApp.screen.width;
        const H = pixiApp.screen.height;
        const cy = H * 0.62;
        const leftX = W * 0.26; const rightX = W * 0.74;
        const attackerLeft = fx.by !== 'b';
        const ax0 = attackerLeft ? leftX : rightX;
        const dx0 = attackerLeft ? rightX : leftX;
        const flipA = !attackerLeft; const flipD = attackerLeft;

        const stage = new PIXI.Graphics();
        const fxG = new PIXI.Graphics();
        pixiApp.stage.addChild(stage); pixiApp.stage.addChild(fxG);

        // Ultima nomi matni
        const ultText = new PIXI.Text({
          text: attacker.ultimate[lang],
          style: { fontFamily: 'system-ui, sans-serif', fontSize: light ? 22 : 30, fontWeight: '900', fill: '#FFFFFF', stroke: { color: hex(attacker.colorA), width: 6 } },
        });
        ultText.anchor.set(0.5, 0.5);
        ultText.position.set(W / 2, H * 0.16);
        ultText.alpha = 0;
        pixiApp.stage.addChild(ultText);

        const particles: Particle[] = [];
        const burst = (x: number, y: number, color: number, count: number) => {
          for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 1.5 + Math.random() * (light ? 3 : 5);
            particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1, life: 0, max: 26 + Math.random() * 24, color, size: 2 + Math.random() * 3.5 });
          }
        };

        const started = performance.now();
        let playedSound = false;
        const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
        const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

        pixiApp.ticker.add(() => {
          if (cancelled) return;
          const t = performance.now() - started;
          const p = Math.min(1, t / DURATION);
          stage.clear(); fxG.clear();

          // Kirish: 0–0.25, hujum 0.25–0.5, zarb 0.5, qaytish 0.55–0.85, so'nish 0.85–1
          let ax = ax0; let adx = dx0;
          const enter = easeOut(Math.min(1, p / 0.25));
          ax = ax0 + (attackerLeft ? -1 : 1) * (1 - enter) * 90;
          adx = dx0 + (attackerLeft ? 1 : -1) * (1 - enter) * 70;
          let lunge = 0;
          if (p > 0.25 && p < 0.5) lunge = easeOut((p - 0.25) / 0.25);
          else if (p >= 0.5 && p < 0.85) lunge = 1 - easeInOut((p - 0.5) / 0.35);
          else if (p >= 0.85) lunge = 0;
          const dir = attackerLeft ? 1 : -1;
          ax += dir * lunge * Math.min(120, W * 0.18);
          const impactT = 0.5;
          const hurt = p >= impactT && p < impactT + 0.16;
          adx += dir * (hurt ? 14 : 0);

          // Keng zarb yoyi
          if (p > 0.3 && p < 0.62) {
            const arc = (p - 0.3) / 0.32;
            fxG.moveTo(ax + dir * 10, cy - 30);
            fxG.quadraticCurveTo(ax + dir * (30 + arc * 90), cy - 60 + arc * 30, ax + dir * (20 + arc * 110), cy + 6);
            fxG.stroke({ width: 6, alpha: 1 - arc, color: hex(attacker.colorB), cap: 'round' });
          }
          // Zarba halqasi
          if (p >= impactT && p < impactT + 0.22) {
            const rp = (p - impactT) / 0.22;
            fxG.circle(adx, cy, 10 + rp * 90).stroke({ width: 5 * (1 - rp) + 1, color: hex(attacker.colorA), alpha: 1 - rp });
            if (!playedSound) {
              playedSound = true;
              if (soundEnabled) playSynthHit(attacker.id, showUltimate ? 'ultimate' : 'hit');
              burst(adx, cy, hex(attacker.colorB), light ? 22 : 46);
              burst(adx, cy, hex(defender.colorA), light ? 12 : 24);
            }
          }
          // Zarralar
          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.12; pt.life++;
            if (pt.life >= pt.max) { particles.splice(i, 1); continue; }
            fxG.circle(pt.x, pt.y, pt.size * (1 - pt.life / pt.max)).fill({ color: pt.color, alpha: 1 - pt.life / pt.max });
          }

          drawFighter(stage as unknown as Gfx, attacker, ax, cy, flipA, t, false);
          drawFighter(stage as unknown as Gfx, defender, adx, cy, flipD, t, hurt);

          // Kamera silkinishi (light da yo'q)
          if (!light && hurt) {
            pixiApp.stage.position.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8);
          } else pixiApp.stage.position.set(0, 0);

          ultText.alpha = showUltimate ? Math.max(0, Math.min(1, (p - 0.35) / 0.15)) * (p > 0.8 ? Math.max(0, 1 - (p - 0.8) / 0.2) : 1) : 0;
          const fade = p > 0.88 ? 1 - (p - 0.88) / 0.12 : 1;
          pixiApp.stage.alpha = fade;

          if (p >= 1) finish();
        });
      } catch {
        finish();
      }
    })();

    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(); };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
      try { (appRef.current as { destroy?: (c: boolean) => void } | null)?.destroy?.(true); } catch { /* ignore */ }
      appRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fx.ts, cinematicMode, reduceMotion]);

  if (!interesting || cinematicMode === 'off' || reduceMotion) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[130] flex items-center justify-center" role="img" aria-label={`${attacker.name[lang]} ${lang === 'uz' ? 'hujumi' : 'атака'}`}>
      <div ref={hostRef} className="max-h-[50vh] w-auto" />
      <button
        type="button"
        onClick={finish}
        className="pointer-events-auto absolute bottom-5 right-4 rounded-full bg-black/55 px-3.5 py-1.5 text-xs font-extrabold text-white backdrop-blur"
      >
        {lang === 'uz' ? "O'tkazib yuborish" : lang === 'ru' ? 'Пропустить' : 'Skip'}
      </button>
    </div>
  );
};
