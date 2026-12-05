import React, { useEffect, useRef } from 'react';
import { useVerseFlowState } from '../hooks/useVerseFlowState';

function perimeterPoint(tNorm: number, w: number, h: number): [number, number] {
  const t = ((tNorm % 1) + 1) % 1;
  const perim = 2 * (w + h);
  let d = t * perim;
  if (d <= w) return [d, 0];
  d -= w;
  if (d <= h) return [w, d];
  d -= h;
  if (d <= w) return [w - d, h];
  d -= w;
  return [0, h - d];
}

export const EdgeGlowApp: React.FC = () => {
  const { settings, media, palette, audioRef } = useVerseFlowState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef({ settings, media, palette });
  stateRef.current = { settings, media, palette };

  useEffect(() => {
    document.documentElement.classList.add('is-overlay');
    document.body.classList.add('is-overlay');
    return () => {
      document.documentElement.classList.remove('is-overlay');
      document.body.classList.remove('is-overlay');
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let timerId = 0;
    let cancelled = false;
    let phase = 0;
    let beatDecay = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothHigh = 0;
    let idleFade = 0;
    let lastActiveAt = Date.now();
    let prevFrameAt = Date.now();

    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const w = Math.max(100, Math.round(window.innerWidth * dpr));
      const h = Math.max(100, Math.round(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      if (cancelled) return;
      const now = Date.now();
      const dtSec = Math.min(0.15, (now - prevFrameAt) / 1000);
      prevFrameAt = now;

      const { settings: st, media: m, palette: pal } = stateRef.current;
      const w = canvas.width;
      const h = canvas.height;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);

      ctx.clearRect(0, 0, w, h);

      if (!st.edgeGlowEnabled) {
        idleFade = 0;
        timerId = window.setTimeout(() => {
          if (!cancelled) rafId = requestAnimationFrame(draw);
        }, 250);
        return;
      }

      const isPlaying = m.playbackStatus === 'Playing';
      const pulse = audioRef.current;
      const hasAudio = pulse.available && pulse.level > 0.008;

      if (isPlaying || hasAudio) {
        lastActiveAt = now;
      }

      const silentForMs = now - lastActiveAt;
      const targetVisibility = !st.edgeGlowAutoHide || isPlaying || hasAudio || silentForMs < 2500 ? 1 : 0;
      idleFade += (targetVisibility - idleFade) * Math.min(1, dtSec * (targetVisibility === 1 ? 7 : 2.5));

      if (idleFade < 0.015) {
        timerId = window.setTimeout(() => {
          if (!cancelled) rafId = requestAnimationFrame(draw);
        }, 220);
        return;
      }

      const react = Math.max(0, st.edgeGlowReactivity ?? 1.15);
      const visibility = Math.max(0.1, Math.min(1, st.edgeGlowIntensity ?? 0.85));

      const rawBass = hasAudio ? pulse.bass : isPlaying ? 0.36 + 0.25 * Math.sin(phase * 14) : 0.05;
      const rawMid = hasAudio ? pulse.mid : isPlaying ? 0.3 + 0.2 * Math.cos(phase * 11) : 0.04;
      const rawHigh = hasAudio ? pulse.high : isPlaying ? 0.24 + 0.2 * Math.sin(phase * 18) : 0.03;

      smoothBass += (rawBass - smoothBass) * 0.32;
      smoothMid += (rawMid - smoothMid) * 0.28;
      smoothHigh += (rawHigh - smoothHigh) * 0.28;

      if (pulse.beat && st.edgeGlowMusicSync) beatDecay = 1;
      else beatDecay *= 0.82;

      const bassBoost = st.edgeGlowMusicSync ? Math.min(2.0, smoothBass * react) : 0;
      const midBoost = st.edgeGlowMusicSync ? Math.min(1.8, smoothMid * react) : 0;
      const highBoost = st.edgeGlowMusicSync ? Math.min(1.8, smoothHigh * react) : 0;
      const kickBoost = st.edgeGlowMusicSync ? beatDecay * react : 0;

      const travelSpeed = st.edgeGlowMusicSync
        ? isPlaying || hasAudio
          ? 0.0018 + smoothBass * 0.0045 * react + beatDecay * 0.0025
          : 0.0005
        : 0.0006;
      phase = (phase + travelSpeed) % 1;

      // Visibility sets base presence; Reactivity drives beat-to-beat swell & surge
      const baseThick = st.edgeGlowThickness * dpr * (0.65 + visibility * 0.55);
      const reactiveThick = st.edgeGlowMusicSync
        ? baseThick * (0.62 + bassBoost * 0.65 + kickBoost * 0.55)
        : baseThick;

      const steadyFloor = visibility * 0.55;
      const dynamicPulse = visibility * (bassBoost * 0.32 + kickBoost * 0.38);
      const masterAlpha = Math.min(0.98, steadyFloor + dynamicPulse) * idleFade;

      const c1 = pal.primary;
      const c2 = st.edgeGlowColorStyle === '2-color' ? pal.secondary : pal.primary;
      const c3 = st.edgeGlowColorStyle === '2-color' ? pal.glow : pal.primary;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      const drawEdge = (
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        rx: number,
        ry: number,
        rw: number,
        rh: number,
        colorA: string,
        colorB: string
      ) => {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, colorA);
        g.addColorStop(0.38, `${colorB}80`);
        g.addColorStop(1, 'transparent');
        ctx.fillStyle = g;
        ctx.fillRect(rx, ry, rw, rh);
      };

      const mode = st.edgeGlowMode === 'beat-pulse' || st.edgeGlowMode === 'corner-orbs' || st.edgeGlowMode === 'aurora-sweep'
        ? st.edgeGlowMode
        : 'perimeter-wave';

      if (mode === 'beat-pulse') {
        ctx.globalAlpha = masterAlpha;
        drawEdge(0, 0, 0, reactiveThick, 0, 0, w, reactiveThick, c1, c2);
        drawEdge(0, h, 0, h - reactiveThick, 0, h - reactiveThick, w, reactiveThick, c2, c1);
        drawEdge(0, 0, reactiveThick, 0, 0, 0, reactiveThick, h, c1, c2);
        drawEdge(w, 0, w - reactiveThick, 0, w - reactiveThick, 0, reactiveThick, h, c2, c1);
      } else if (mode === 'corner-orbs') {
        const corners = [
          { x: 0, y: 0, color: c1, e: bassBoost + kickBoost * 0.8 },
          { x: w, y: 0, color: c2, e: midBoost + kickBoost * 0.4 },
          { x: w, y: h, color: c3, e: bassBoost + kickBoost * 0.7 },
          { x: 0, y: h, color: c2, e: highBoost + kickBoost * 0.5 }
        ];
        for (const c of corners) {
          const rad = Math.max(w, h) * (0.18 + visibility * 0.08 + Math.min(0.26, c.e * 0.14));
          const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, rad);
          g.addColorStop(0, c.color);
          g.addColorStop(0.45, `${c.color}66`);
          g.addColorStop(1, 'transparent');
          ctx.globalAlpha = Math.min(0.96, visibility * (0.32 + c.e * 0.52)) * idleFade;
          ctx.fillStyle = g;
          ctx.fillRect(c.x - rad, c.y - rad, rad * 2, rad * 2);
        }
      } else if (mode === 'aurora-sweep') {
        ctx.globalAlpha = masterAlpha * 0.36;
        drawEdge(0, 0, 0, reactiveThick * 0.7, 0, 0, w, reactiveThick * 0.7, c1, c2);
        drawEdge(0, h, 0, h - reactiveThick * 0.7, 0, h - reactiveThick * 0.7, w, reactiveThick * 0.7, c2, c1);
        drawEdge(0, 0, reactiveThick * 0.7, 0, 0, 0, reactiveThick * 0.7, h, c2, c1);
        drawEdge(w, 0, w - reactiveThick * 0.7, 0, w - reactiveThick * 0.7, 0, reactiveThick * 0.7, h, c1, c2);

        const trailPoints = 5;
        for (let t = 0; t < trailPoints; t++) {
          const [lx, ly] = perimeterPoint(phase - t * 0.032, w, h);
          const rad = Math.max(w, h) * (0.24 + visibility * 0.08 - t * 0.035) * (0.9 + bassBoost * 0.22 + kickBoost * 0.18);
          const col = t % 2 === 0 ? c1 : c2;
          const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad);
          lg.addColorStop(0, col);
          lg.addColorStop(0.5, `${col}55`);
          lg.addColorStop(1, 'transparent');
          ctx.globalAlpha = Math.min(0.96, visibility * (0.85 - t * 0.13) + kickBoost * 0.2) * idleFade;
          ctx.fillStyle = lg;
          ctx.fillRect(lx - rad, ly - rad, rad * 2, rad * 2);
        }
      } else {
        // 'perimeter-wave'
        ctx.globalAlpha = masterAlpha * 0.65;
        drawEdge(0, 0, 0, reactiveThick, 0, 0, w, reactiveThick, c1, c2);
        drawEdge(0, h, 0, h - reactiveThick, 0, h - reactiveThick, w, reactiveThick, c2, c1);
        drawEdge(0, 0, reactiveThick, 0, 0, 0, reactiveThick, h, c2, c1);
        drawEdge(w, 0, w - reactiveThick, 0, w - reactiveThick, 0, reactiveThick, h, c1, c2);

        if (st.edgeGlowMusicSync) {
          const lobes = [
            { offset: 0, color: c1, energy: bassBoost + kickBoost * 0.75 },
            { offset: 0.25, color: c2, energy: midBoost + kickBoost * 0.45 },
            { offset: 0.5, color: c3, energy: bassBoost + kickBoost * 0.7 },
            { offset: 0.75, color: c2, energy: highBoost + kickBoost * 0.4 }
          ];
          for (const lobe of lobes) {
            const [lx, ly] = perimeterPoint(phase + lobe.offset, w, h);
            const rad = Math.max(w, h) * (0.18 + visibility * 0.05 + Math.min(0.22, lobe.energy * 0.14));
            const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad);
            lg.addColorStop(0, lobe.color);
            lg.addColorStop(0.45, `${lobe.color}55`);
            lg.addColorStop(1, 'transparent');
            ctx.globalAlpha = Math.min(0.96, visibility * (0.28 + lobe.energy * 0.56)) * idleFade;
            ctx.fillStyle = lg;
            ctx.fillRect(lx - rad, ly - rad, rad * 2, rad * 2);
          }
        }
      }

      // Mask interior cleanly so only the monitor perimeter glows
      const innerPad = reactiveThick * 1.45;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      const innerW = Math.max(0, w - innerPad * 2);
      const innerH = Math.max(0, h - innerPad * 2);
      if (innerW > 0 && innerH > 0) {
        ctx.fillStyle = 'rgba(0,0,0,1)';
        ctx.filter = `blur(${Math.round(reactiveThick * 0.45)}px)`;
        ctx.beginPath();
        ctx.roundRect(innerPad, innerPad, innerW, innerH, reactiveThick * 0.8);
        ctx.fill();
        ctx.filter = 'none';
      }

      ctx.restore();

      const fps = st.edgeGlowMusicSync && (isPlaying || hasAudio) ? 45 : 16;
      timerId = window.setTimeout(() => {
        if (!cancelled) rafId = requestAnimationFrame(draw);
      }, Math.round(1000 / fps));
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', resize);
      window.clearTimeout(timerId);
      cancelAnimationFrame(rafId);
    };
  }, [audioRef]);

  return (
    <div className="vf-edge-root">
      <canvas ref={canvasRef} className="vf-edge-canvas" />
    </div>
  );
};
