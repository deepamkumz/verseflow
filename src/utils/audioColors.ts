import type { AlbumPalette, AudioColorScheme, AudioPulse } from '../shared/types';

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const lit = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * lit - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lit - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToHue(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 260;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 260;
  const d = max - min;
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return h * 60;
}

export interface AudioColorState {
  hueOffset: number;
  beatStep: number;
  smoothEnergy: number;
}

export function createAudioColorState(): AudioColorState {
  return { hueOffset: 245, beatStep: 0, smoothEnergy: 0.2 };
}

export function stepAudioPalette(
  state: AudioColorState,
  scheme: AudioColorScheme,
  pulse: AudioPulse,
  albumPalette: AlbumPalette,
  isPlaying: boolean,
  dtSec: number
): AlbumPalette {
  const energy = pulse.available ? pulse.level : isPlaying ? 0.35 : 0.08;
  const bass = pulse.available ? pulse.bass : isPlaying ? 0.35 : 0.08;
  const high = pulse.available ? pulse.high : isPlaying ? 0.2 : 0.05;

  state.smoothEnergy += (energy - state.smoothEnergy) * 0.14;
  if (pulse.beat) {
    state.beatStep = (state.beatStep + 1) % 12;
  }

  const speed = isPlaying ? 20 + state.smoothEnergy * 95 + bass * 65 : 6;
  state.hueOffset = (state.hueOffset + speed * dtSec) % 360;

  if (scheme === 'beat-shift') {
    const h1 = (state.beatStep * 47 + high * 40) % 360;
    const h2 = (h1 + 72 + bass * 35) % 360;
    return {
      primary: hslToHex(h1, 0.9, 0.64),
      secondary: hslToHex(h2, 0.88, 0.62),
      glow: hslToHex(h1, 0.96, 0.72)
    };
  }

  if (scheme === 'album-reactive') {
    const baseHue = hexToHue(albumPalette.primary);
    const swing = Math.sin(state.hueOffset * 0.03) * 32 + bass * 28 + (pulse.beat ? 22 : 0);
    const h1 = (baseHue + swing) % 360;
    const h2 = (baseHue + swing + 55 + high * 45) % 360;
    return {
      primary: hslToHex(h1, 0.86, 0.62 + state.smoothEnergy * 0.12),
      secondary: hslToHex(h2, 0.85, 0.64),
      glow: hslToHex(h1, 0.94, 0.72)
    };
  }

  if (scheme === 'sunset-pulse') {
    const t = (Math.sin(state.hueOffset * 0.028) + 1) * 0.5;
    const h1 = 275 + t * 95 + bass * 18;
    const h2 = 185 + (1 - t) * 75 + high * 20;
    return {
      primary: hslToHex(h1, 0.9, 0.64),
      secondary: hslToHex(h2, 0.88, 0.62),
      glow: hslToHex(h1, 0.95, 0.72)
    };
  }

  if (scheme === 'cyberpunk') {
    const t = (Math.sin(state.hueOffset * 0.04) + 1) * 0.5;
    const h1 = 172 + t * 145 + (pulse.beat ? 18 : 0);
    const h2 = 315 - t * 65 + high * 24;
    return {
      primary: hslToHex(h1, 0.96, 0.58 + state.smoothEnergy * 0.1),
      secondary: hslToHex(h2, 0.95, 0.6),
      glow: hslToHex(h1, 1, 0.68)
    };
  }

  if (scheme === 'aurora-borealis') {
    const t = (Math.sin(state.hueOffset * 0.024) + 1) * 0.5;
    const h1 = 148 + t * 55 + bass * 16;
    const h2 = 195 + t * 50 + high * 18;
    return {
      primary: hslToHex(h1, 0.84, 0.56 + state.smoothEnergy * 0.12),
      secondary: hslToHex(h2, 0.86, 0.58),
      glow: hslToHex(h1, 0.92, 0.68)
    };
  }

  if (scheme === 'ember-gold') {
    const t = (Math.sin(state.hueOffset * 0.032) + 1) * 0.5;
    const h1 = 4 + t * 42 + bass * 12;
    const h2 = 38 + (1 - t) * 20 + high * 15;
    return {
      primary: hslToHex(h1, 0.92, 0.58 + state.smoothEnergy * 0.12),
      secondary: hslToHex(h2, 0.94, 0.62),
      glow: hslToHex(h2, 0.98, 0.7)
    };
  }

  if (scheme === 'arctic-ice') {
    const t = (Math.sin(state.hueOffset * 0.026) + 1) * 0.5;
    const h1 = 195 + t * 40;
    const h2 = 225 + (1 - t) * 25;
    return {
      primary: hslToHex(h1, 0.88, 0.68 + state.smoothEnergy * 0.14),
      secondary: hslToHex(h2, 0.8, 0.74),
      glow: hslToHex(195, 0.95, 0.82)
    };
  }

  if (scheme === 'midnight-mono') {
    const l = 0.72 + state.smoothEnergy * 0.24 + (pulse.beat ? 0.08 : 0);
    return {
      primary: hslToHex(220, 0.12, Math.min(0.98, l)),
      secondary: hslToHex(220, 0.15, 0.62),
      glow: '#ffffff'
    };
  }

  // 'prism': smooth full-spectrum flow accelerated by audio energy
  const h1 = state.hueOffset;
  const h2 = (h1 + 65 + bass * 55) % 360;
  return {
    primary: hslToHex(h1, 0.86, 0.62 + state.smoothEnergy * 0.1),
    secondary: hslToHex(h2, 0.85, 0.64),
    glow: hslToHex(h1, 0.95, 0.72)
  };
}
