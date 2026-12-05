import type { AlbumPalette } from '../shared/types';

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h * 360, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export const DEFAULT_PALETTE: AlbumPalette = {
  primary: '#a78bfa',
  secondary: '#38bdf8',
  glow: '#c084fc'
};

export async function extractAlbumPalette(dataUrl: string | null): Promise<AlbumPalette> {
  if (!dataUrl) return DEFAULT_PALETTE;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(DEFAULT_PALETTE);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        const buckets = new Map<number, { weight: number; h: number; s: number; l: number }>();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 128) continue;
          const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
          if (l < 0.08 || l > 0.94) continue;
          const bucket = Math.floor(h / 24);
          const weight = 0.2 + s * 2.5 + (1 - Math.abs(l - 0.55));
          const existing = buckets.get(bucket);
          if (!existing) {
            buckets.set(bucket, { weight, h, s, l });
          } else {
            const totalW = existing.weight + weight;
            existing.h = (existing.h * existing.weight + h * weight) / totalW;
            existing.s = (existing.s * existing.weight + s * weight) / totalW;
            existing.l = (existing.l * existing.weight + l * weight) / totalW;
            existing.weight = totalW;
          }
        }

        const ranked = [...buckets.values()].sort((a, b) => b.weight - a.weight);
        if (ranked.length === 0) {
          resolve(DEFAULT_PALETTE);
          return;
        }

        const top = ranked[0];
        const second = ranked.find((b) => Math.abs(b.h - top.h) > 35) ?? {
          h: (top.h + 45) % 360,
          s: Math.max(0.6, top.s),
          l: 0.66
        };

        const primary = hslToHex(top.h, Math.max(0.65, Math.min(0.95, top.s)), Math.max(0.58, Math.min(0.76, top.l)));
        const secondary = hslToHex(second.h, Math.max(0.65, Math.min(0.95, second.s)), 0.68);
        const glow = hslToHex(top.h, 0.9, 0.72);
        resolve({ primary, secondary, glow });
      } catch {
        resolve(DEFAULT_PALETTE);
      }
    };
    img.onerror = () => resolve(DEFAULT_PALETTE);
    img.src = dataUrl;
  });
}
