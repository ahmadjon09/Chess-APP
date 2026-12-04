import type { CSSProperties } from 'react';
import type { ShopItem } from '../types';

export function getUsernameEffectProps(effect?: ShopItem | null): {
  className: string;
  style: CSSProperties;
} {
  if (!effect) {
    return { className: '', style: {} };
  }
  const cfg = effect.cssConfig || {};
  const animClass =
    cfg.animation === 'shimmer'
      ? 'fx-anim-shimmer'
      : cfg.animation === 'pulse'
      ? 'fx-anim-pulse'
      : cfg.animation === 'rainbow'
      ? 'fx-anim-rainbow'
      : '';

  const style: CSSProperties = {};
  if (cfg.gradient) {
    style.backgroundImage = cfg.gradient;
  }
  if (cfg.glow) {
    style.textShadow = cfg.glow;
  }
  return {
    className: `${cfg.gradient ? 'fx-username-gradient' : ''} ${animClass} ${effect.cssClass || ''}`.trim(),
    style,
  };
}
