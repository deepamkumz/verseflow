import React, { useEffect, useRef } from 'react';
import type { AlbumPalette, AudioPulse, LyricsLine } from '../shared/types';

interface WordGraphCanvasProps {
  mode: 'constellation' | 'branches' | 'web';
  line: LyricsLine | null;
  activeWordIndex: number;
  wordProgress: number;
  palette: AlbumPalette;
  audioRef: React.MutableRefObject<AudioPulse>;
  isPlaying: boolean;
  fontCss: string;
  fontSize: number;
  compact?: boolean;
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export const WordGraphCanvas: React.FC<WordGraphCanvasProps> = ({
  mode,
  line,
  activeWordIndex,
  wordProgress,
  palette,
  audioRef,
  isPlaying,
  fontCss,
  fontSize,
  compact = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    mode,
    line,
    activeWordIndex,
    wordProgress,
    palette,
    isPlaying,
    fontCss,
    fontSize,
    compact
  });
  stateRef.current = {
    mode,
    line,
    activeWordIndex,
    wordProgress,
    palette,
    isPlaying,
    fontCss,
    fontSize,
    compact
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bgStars = Array.from({ length: compact ? 18 : 38 }, (_, idx) => ({
      x: seededRand(idx + 1),
      y: seededRand(idx + 101),
      r: 0.8 + seededRand(idx + 201) * 1.4,
      twinkle: seededRand(idx + 301) * Math.PI * 2
    }));

    let rafId = 0;
    let timerId = 0;
    let cancelled = false;
    let phase = 0;
    let beatDecay = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(160, Math.round(rect.width * dpr));
      const h = Math.max(90, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = () => {
      if (cancelled) return;
      const st = stateRef.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.width;
      const h = canvas.height;
      const pulse = audioRef.current;
      const bass = pulse.available ? pulse.bass : st.isPlaying ? 0.3 + 0.18 * Math.sin(phase * 2) : 0.05;
      if (pulse.beat) beatDecay = 1;
      else beatDecay *= 0.88;

      phase += st.isPlaying ? 0.03 + bass * 0.03 : 0.006;
      ctx.clearRect(0, 0, w, h);

      const words = st.line?.words ?? [];
      const lineIdx = st.line?.index ?? 0;

      if (st.mode === 'constellation') {
        // Transparent canvas with subtle floating starfield behind constellation lines
        for (const s of bgStars) {
          const alpha = 0.22 + 0.32 * Math.sin(phase * 1.5 + s.twinkle);
          ctx.fillStyle = `rgba(232,240,255,${Math.max(0.08, alpha).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(s.x * w, s.y * h, s.r * dpr, 0, Math.PI * 2);
          ctx.fill();
        }

        if (words.length > 0) {
          const padX = w * 0.11;
          const spanX = w - padX * 2;
          const pts = words.map((word, i) => {
            const t = words.length === 1 ? 0.5 : i / (words.length - 1);
            const jitterY = (seededRand(lineIdx * 31 + i + 7) - 0.5) * h * 0.44;
            const arcY = Math.sin(t * Math.PI) * -h * 0.08;
            return {
              x: padX + t * spanX,
              y: h * 0.54 + jitterY + arcY,
              text: word.text
            };
          });

          // Faint un-traced constellation guide
          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 1 * dpr;
          ctx.setLineDash([4 * dpr, 5 * dpr]);
          ctx.beginPath();
          pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.stroke();
          ctx.setLineDash([]);

          // Illuminated constellation segments traced star by star
          const litIdx = Math.max(0, st.activeWordIndex);
          if (st.activeWordIndex >= 0 && pts.length > 1) {
            ctx.strokeStyle = st.palette.primary;
            ctx.shadowColor = st.palette.glow;
            ctx.shadowBlur = (10 + beatDecay * 10) * dpr;
            ctx.lineWidth = (2.2 + beatDecay * 1.2) * dpr;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i <= litIdx && i < pts.length; i++) {
              if (i === litIdx) {
                const prev = pts[i - 1];
                const curr = pts[i];
                const prog = Math.min(1, st.wordProgress * 1.4);
                ctx.lineTo(prev.x + (curr.x - prev.x) * prog, prev.y + (curr.y - prev.y) * prog);
              } else {
                ctx.lineTo(pts[i].x, pts[i].y);
              }
            }
            ctx.stroke();
            ctx.shadowBlur = 0;
          }

          // Stars + word labels
          const labelSize = Math.max(11, Math.round((st.compact ? 12 : st.fontSize * 0.45) * dpr));
          ctx.font = `600 ${labelSize}px ${st.fontCss}`;
          ctx.textAlign = 'center';

          pts.forEach((p, i) => {
            const isPast = i < st.activeWordIndex;
            const isActive = i === st.activeWordIndex;
            const starR = (isActive ? 5.5 + beatDecay * 2.5 : isPast ? 4 : 2.6) * dpr;

            ctx.fillStyle = isActive ? '#ffffff' : isPast ? st.palette.secondary : 'rgba(255,255,255,0.28)';
            if (isActive || isPast) {
              ctx.shadowColor = st.palette.primary;
              ctx.shadowBlur = (isActive ? 16 : 8) * dpr;
            }
            ctx.beginPath();
            ctx.arc(p.x, p.y, starR, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;

            ctx.fillStyle = isActive
              ? '#ffffff'
              : isPast
                ? 'rgba(255,255,255,0.9)'
                : 'rgba(255,255,255,0.34)';
            const labelY = p.y - (i % 2 === 0 ? 14 * dpr : -22 * dpr);
            ctx.fillText(p.text, p.x, Math.max(labelSize + 4, Math.min(h - 8, labelY)));
          });
        }
      } else if (st.mode === 'branches') {
        if (words.length > 0) {
          const padX = w * 0.1;
          const spanX = w - padX * 2;
          const pts = words.map((word, i) => {
            const t = words.length === 1 ? 0.5 : i / (words.length - 1);
            const wave = Math.sin(t * Math.PI * 2.2 + lineIdx * 0.9) * h * 0.16;
            return {
              x: padX + t * spanX,
              y: h * 0.56 + wave,
              text: word.text
            };
          });

          // Ghost stem
          ctx.strokeStyle = 'rgba(255,255,255,0.14)';
          ctx.lineWidth = 2 * dpr;
          ctx.beginPath();
          pts.forEach((p, i) => {
            if (i === 0) ctx.moveTo(p.x, p.y);
            else {
              const prev = pts[i - 1];
              const cx = (prev.x + p.x) / 2;
              ctx.bezierCurveTo(cx, prev.y, cx, p.y, p.x, p.y);
            }
          });
          ctx.stroke();

          // Growing active branch
          if (st.activeWordIndex >= 0) {
            const grad = ctx.createLinearGradient(padX, 0, w - padX, 0);
            grad.addColorStop(0, st.palette.secondary);
            grad.addColorStop(1, st.palette.primary);
            ctx.strokeStyle = grad;
            ctx.lineWidth = (3 + beatDecay * 1.8) * dpr;
            ctx.shadowColor = st.palette.primary;
            ctx.shadowBlur = 12 * dpr;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            const limit = Math.min(pts.length - 1, st.activeWordIndex);
            for (let i = 1; i <= limit; i++) {
              const prev = pts[i - 1];
              const p = pts[i];
              const cx = (prev.x + p.x) / 2;
              ctx.bezierCurveTo(cx, prev.y, cx, p.y, p.x, p.y);
            }
            ctx.stroke();
            ctx.shadowBlur = 0;
          }

          // Blooming word nodes
          const labelSize = Math.max(11, Math.round((st.compact ? 12 : st.fontSize * 0.44) * dpr));
          ctx.font = `600 ${labelSize}px ${st.fontCss}`;
          ctx.textAlign = 'center';

          pts.forEach((p, i) => {
            const isPast = i < st.activeWordIndex;
            const isActive = i === st.activeWordIndex;
            const r = (isActive ? 7 + beatDecay * 3 : isPast ? 5 : 3.2) * dpr;

            // Sprout offshoot twig for lit nodes
            if (isPast || isActive) {
              ctx.strokeStyle = st.palette.primary;
              ctx.lineWidth = 1.5 * dpr;
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(p.x, p.y - 16 * dpr);
              ctx.stroke();
            }

            ctx.fillStyle = isActive ? '#ffffff' : isPast ? st.palette.primary : 'rgba(255,255,255,0.22)';
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = isActive ? '#ffffff' : isPast ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.34)';
            ctx.fillText(p.text, p.x, p.y - 22 * dpr);
          });
        }
      } else {
        // 'web': radial spider-web strands pulsing on bass
        const cx = w * 0.5;
        const cy = h * 0.5;
        const rings = st.compact ? 3 : 5;
        const spokes = 10;
        const maxR = Math.min(w, h) * 0.48;

        ctx.strokeStyle = st.palette.secondary;
        for (let r = 1; r <= rings; r++) {
          const baseRad = (r / rings) * maxR * (1 + bass * 0.14 + beatDecay * 0.08);
          ctx.globalAlpha = 0.12 + (r / rings) * 0.2 + bass * 0.15;
          ctx.lineWidth = 1 * dpr;
          ctx.beginPath();
          for (let s = 0; s <= spokes; s++) {
            const ang = (s / spokes) * Math.PI * 2 + phase * 0.15;
            const wobble = Math.sin(ang * 3 + phase * 2) * (4 + bass * 10) * dpr;
            const px = cx + Math.cos(ang) * (baseRad + wobble);
            const py = cy + Math.sin(ang) * (baseRad + wobble) * 0.65;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }

        for (let s = 0; s < spokes; s++) {
          const ang = (s / spokes) * Math.PI * 2 + phase * 0.15;
          ctx.globalAlpha = 0.16 + bass * 0.2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(ang) * maxR * 1.15, cy + Math.sin(ang) * maxR * 0.75);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      const fps = st.compact ? 18 : st.isPlaying ? 36 : 6;
      timerId = window.setTimeout(() => {
        if (!cancelled) rafId = requestAnimationFrame(draw);
      }, Math.round(1000 / fps));
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [audioRef, compact]);

  return <canvas ref={canvasRef} className="vf-motion-canvas" />;
};
