import React, { useEffect, useRef } from 'react';
import type { AlbumPalette, AudioPulse } from '../shared/types';

interface MotionBackdropCanvasProps {
  mode: 'constellation' | 'branches' | 'web';
  palette: AlbumPalette;
  audioRef: React.MutableRefObject<AudioPulse>;
  isPlaying: boolean;
  compact?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export const MotionBackdropCanvas: React.FC<MotionBackdropCanvasProps> = ({
  mode,
  palette,
  audioRef,
  isPlaying,
  compact = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const count = compact ? 22 : 44;
    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.0007,
      vy: (Math.random() - 0.5) * 0.0007,
      r: 1.4 + Math.random() * 2.2
    }));

    let phase = 0;
    let rafId = 0;
    let beatDecay = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(100, Math.round(rect.width * dpr));
      const h = Math.max(80, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const tick = () => {
      const w = canvas.width;
      const h = canvas.height;
      const pulse = audioRef.current;
      const simEnergy = pulse.available ? pulse.level : isPlaying ? 0.35 + 0.15 * Math.sin(phase * 2.2) : 0.08;
      const bass = pulse.available ? pulse.bass : isPlaying ? 0.35 + 0.25 * Math.sin(phase * 1.8) : 0.05;
      if (pulse.beat) beatDecay = 1;
      else beatDecay *= 0.9;

      phase += 0.016 + simEnergy * 0.035;
      ctx.clearRect(0, 0, w, h);

      if (mode === 'constellation') {
        const speedMult = 1 + bass * 3.5 + beatDecay * 2.5;
        const maxDist = Math.min(w, h) * (compact ? 0.34 : 0.26);

        for (const p of particles) {
          p.x += p.vx * speedMult;
          p.y += p.vy * speedMult;
          if (p.x < 0 || p.x > 1) p.vx *= -1;
          if (p.y < 0 || p.y > 1) p.vy *= -1;
          p.x = Math.max(0, Math.min(1, p.x));
          p.y = Math.max(0, Math.min(1, p.y));
        }

        for (let i = 0; i < particles.length; i++) {
          const a = particles[i];
          const ax = a.x * w;
          const ay = a.y * h;
          for (let j = i + 1; j < particles.length; j++) {
            const b = particles[j];
            const bx = b.x * w;
            const by = b.y * h;
            const d = Math.hypot(ax - bx, ay - by);
            if (d < maxDist) {
              const alpha = (1 - d / maxDist) * (0.28 + bass * 0.45 + beatDecay * 0.25);
              ctx.strokeStyle = palette.secondary;
              ctx.globalAlpha = Math.min(0.85, alpha);
              ctx.lineWidth = 1 + beatDecay * 1.1;
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.lineTo(bx, by);
              ctx.stroke();
            }
          }
        }

        for (const p of particles) {
          const px = p.x * w;
          const py = p.y * h;
          ctx.globalAlpha = 0.55 + beatDecay * 0.4;
          ctx.fillStyle = palette.primary;
          ctx.beginPath();
          ctx.arc(px, py, p.r * (1 + beatDecay * 0.65), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (mode === 'branches') {
        const ribbonCount = compact ? 4 : 6;
        for (let r = 0; r < ribbonCount; r++) {
          const norm = r / ribbonCount;
          ctx.beginPath();
          ctx.strokeStyle = r % 2 === 0 ? palette.primary : palette.secondary;
          ctx.globalAlpha = 0.22 + bass * 0.35;
          ctx.lineWidth = 1.4 + beatDecay * 1.4;
          const baseY = h * (0.25 + norm * 0.52);
          const amp = (14 + bass * 42 + beatDecay * 22) * (compact ? 0.6 : 1);
          for (let x = 0; x <= w; x += 14) {
            const t = x / w;
            const y =
              baseY +
              Math.sin(t * 6.5 + phase * (1 + norm * 0.5) + r) * amp * Math.sin(t * Math.PI) +
              Math.cos(t * 13 - phase * 1.4) * (amp * 0.28);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else {
        // 'web': radial harmonic node mesh
        const cols = compact ? 6 : 9;
        const rows = compact ? 3 : 5;
        const pts: { x: number; y: number }[][] = [];

        for (let r = 0; r < rows; r++) {
          pts[r] = [];
          for (let c = 0; c < cols; c++) {
            const gx = (c / (cols - 1)) * w;
            const gy = (r / (rows - 1)) * h;
            const dx = gx - w * 0.5;
            const dy = gy - h * 0.5;
            const dist = Math.hypot(dx, dy) / Math.max(1, Math.hypot(w, h) * 0.5);
            const ripple = Math.sin(dist * 7 - phase * 2.2) * (8 + bass * 24 + beatDecay * 18);
            pts[r][c] = {
              x: gx + (dx / (dist + 0.4)) * ripple * 0.08,
              y: gy + (dy / (dist + 0.4)) * ripple * 0.08
            };
          }
        }

        ctx.strokeStyle = palette.primary;
        ctx.lineWidth = 1 + beatDecay * 0.8;
        ctx.globalAlpha = 0.24 + simEnergy * 0.35;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const p = pts[r][c];
            if (c + 1 < cols) {
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(pts[r][c + 1].x, pts[r][c + 1].y);
              ctx.stroke();
            }
            if (r + 1 < rows) {
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(pts[r + 1][c].x, pts[r + 1][c].y);
              ctx.stroke();
            }
          }
        }
        ctx.globalAlpha = 1;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [mode, palette.primary, palette.secondary, audioRef, isPlaying, compact]);

  return <canvas ref={canvasRef} className="vf-motion-canvas" />;
};
