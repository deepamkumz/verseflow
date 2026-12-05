import React, { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Image as ImageIcon,
  Layers,
  Minimize2,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Type,
  Upload,
  Video
} from 'lucide-react';
import {
  FONT_OPTIONS,
  FULLSCREEN_BG_PRESETS,
  FULLSCREEN_WORLDS,
  type AlbumPalette,
  type AudioPulse,
  type FullScreenBgPreset,
  type FullScreenLyricMode,
  type FullScreenWorldId
} from '../shared/types';
import { usePlaybackClock, useVerseFlowState } from '../hooks/useVerseFlowState';
import { WordTokens } from './WordTokens';

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const SpaceBackgroundCanvas: React.FC<{
  palette: AlbumPalette;
  audioRef: React.MutableRefObject<AudioPulse>;
  isPlaying: boolean;
}> = ({ palette, audioRef, isPlaying }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const palRef = useRef(palette);
  palRef.current = palette;
  const playRef = useRef(isPlaying);
  playRef.current = isPlaying;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const stars = Array.from({ length: 140 }, () => ({
      x: Math.random(),
      y: Math.random(),
      z: 0.25 + Math.random() * 0.9,
      r: 0.6 + Math.random() * 1.8,
      twinkle: Math.random() * Math.PI * 2
    }));

    let rafId = 0;
    let timerId = 0;
    let cancelled = false;
    let phase = 0;
    let beatDecay = 0;

    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.max(320, Math.round(window.innerWidth * dpr));
      canvas.height = Math.max(240, Math.round(window.innerHeight * dpr));
    };

    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      if (cancelled) return;
      const w = canvas.width;
      const h = canvas.height;
      const pal = palRef.current;
      const pulse = audioRef.current;
      const bass = pulse.available ? pulse.bass : playRef.current ? 0.3 : 0.06;
      if (pulse.beat) beatDecay = 1;
      else beatDecay *= 0.88;

      phase += playRef.current ? 0.015 + bass * 0.025 : 0.004;

      const grad = ctx.createRadialGradient(w * 0.35, h * 0.3, w * 0.05, w * 0.5, h * 0.5, w * 0.8);
      grad.addColorStop(0, '#12102c');
      grad.addColorStop(0.55, '#060714');
      grad.addColorStop(1, '#020207');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const nebA = ctx.createRadialGradient(w * 0.25, h * 0.35, 0, w * 0.25, h * 0.35, w * 0.45);
      nebA.addColorStop(0, `${pal.primary}${Math.round((0.18 + beatDecay * 0.14) * 255).toString(16).padStart(2, '0')}`);
      nebA.addColorStop(1, 'transparent');
      ctx.fillStyle = nebA;
      ctx.fillRect(0, 0, w, h);

      const nebB = ctx.createRadialGradient(w * 0.78, h * 0.68, 0, w * 0.78, h * 0.68, w * 0.45);
      nebB.addColorStop(0, `${pal.secondary}28`);
      nebB.addColorStop(1, 'transparent');
      ctx.fillStyle = nebB;
      ctx.fillRect(0, 0, w, h);

      for (const s of stars) {
        s.y -= (0.00018 + bass * 0.00045) * s.z;
        if (s.y < 0) s.y = 1;
        const alpha = 0.28 + 0.55 * (0.5 + 0.5 * Math.sin(phase * 2.2 + s.twinkle));
        ctx.fillStyle = `rgba(235,244,255,${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r * (1 + beatDecay * 0.25), 0, Math.PI * 2);
        ctx.fill();
      }

      const fps = playRef.current ? 30 : 8;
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

  return <canvas ref={canvasRef} className="vf-fs-space-canvas" />;
};

export const FullScreenApp: React.FC = () => {
  const {
    settings,
    media,
    lyrics,
    palette,
    audioRef,
    beatDecayRef,
    isDemoActive,
    updateSettings
  } = useVerseFlowState(true);

  const trackOffset = (settings.globalOffsetMs ?? 0) + (settings.trackOffsets[lyrics.trackKey] ?? 0);
  const { positionMs, beatBoost, lyricState } = usePlaybackClock(
    media,
    lyrics,
    trackOffset,
    isDemoActive,
    audioRef,
    beatDecayRef,
    true,
    45
  );

  const [hudVisible, setHudVisible] = useState(true);
  const [openMenu, setOpenMenu] = useState<'none' | 'bg' | 'world'>('none');
  const [clockText, setClockText] = useState(() => {
    const d = new Date();
    return {
      time: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      date: d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
    };
  });
  const hideTimerRef = useRef<number>(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date();
      setClockText({
        time: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        date: d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
      });
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const bumpHud = () => {
      setHudVisible(true);
      window.clearTimeout(hideTimerRef.current);
      if (openMenu === 'none') {
        hideTimerRef.current = window.setTimeout(() => setHudVisible(false), 2800);
      }
    };

    bumpHud();
    window.addEventListener('mousemove', bumpHud);

    const onKey = (e: KeyboardEvent) => {
      bumpHud();
      if (e.key === 'Escape') {
        if (openMenu !== 'none') setOpenMenu('none');
        else void window.verseflow?.toggleFullScreen(false);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!isDemoActive) void window.verseflow?.sendMediaCommand('toggle');
      } else if (e.key === 'ArrowLeft') {
        if (!isDemoActive) void window.verseflow?.sendMediaCommand('prev');
      } else if (e.key === 'ArrowRight') {
        if (!isDemoActive) void window.verseflow?.sendMediaCommand('next');
      } else if (e.key >= '1' && e.key <= '4') {
        const idx = parseInt(e.key, 10) - 1;
        const w = FULLSCREEN_WORLDS[idx];
        if (w) void updateSettings({ fullScreenWorld: w.id });
      } else if (e.key.toLowerCase() === 'l') {
        const order: FullScreenLyricMode[] = ['lines', 'word', 'off'];
        const next = order[(order.indexOf(settings.fullScreenLyricMode) + 1) % order.length];
        void updateSettings({ fullScreenLyricMode: next });
      } else if (e.key.toLowerCase() === 'b') {
        setOpenMenu((m) => (m === 'bg' ? 'none' : 'bg'));
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousemove', bumpHud);
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(hideTimerRef.current);
    };
  }, [openMenu, isDemoActive, settings.fullScreenLyricMode, updateSettings]);

  const world: FullScreenWorldId = settings.fullScreenWorld ?? 'lockscreen';
  const lyricMode: FullScreenLyricMode = settings.fullScreenLyricMode ?? 'lines';
  const bgPreset: FullScreenBgPreset = settings.fullScreenBgPreset ?? 'auto';
  const fontCss =
    FONT_OPTIONS.find((f) => f.id === settings.fontId)?.cssFamily ?? FONT_OPTIONS[0].cssFamily;
  const durationMs = Math.max(1, media.durationMs || 18500);
  const progress = Math.min(1, Math.max(0, positionMs / durationMs));
  const boost = settings.beatReactive ? beatBoost : 0;
  const isPlaying = media.playbackStatus === 'Playing' || isDemoActive;

  const renderBackdrop = () => {
    if (bgPreset === 'custom-video' && settings.customBgMediaUrl) {
      return (
        <div className="vf-fs-backdrop">
          <video
            src={settings.customBgMediaUrl}
            autoPlay
            loop
            muted
            playsInline
            className="vf-fs-media-bg"
          />
          <div className="vf-fs-dim-veil" style={{ opacity: settings.customBgDim }} />
        </div>
      );
    }

    if (bgPreset === 'custom-image' && settings.customBgMediaUrl) {
      return (
        <div className="vf-fs-backdrop">
          <img src={settings.customBgMediaUrl} alt="" className="vf-fs-media-bg" />
          <div className="vf-fs-dim-veil" style={{ opacity: settings.customBgDim }} />
        </div>
      );
    }

    if (bgPreset === 'space') {
      return (
        <div className="vf-fs-backdrop">
          <SpaceBackgroundCanvas palette={palette} audioRef={audioRef} isPlaying={isPlaying} />
        </div>
      );
    }

    if (bgPreset === 'aurora-waves') {
      return (
        <div className="vf-fs-backdrop vf-fs-bg--aurora-waves">
          <div
            className="vf-fs-aurora-blob vf-fs-aurora-blob--a"
            style={{ background: '#10b981', transform: `scale(${(1 + boost * 0.22).toFixed(3)})` }}
          />
          <div
            className="vf-fs-aurora-blob vf-fs-aurora-blob--b"
            style={{ background: '#6366f1', transform: `scale(${(1.06 + boost * 0.18).toFixed(3)})` }}
          />
          <div
            className="vf-fs-aurora-blob vf-fs-aurora-blob--c"
            style={{ background: palette.primary, transform: `scale(${(0.95 + boost * 0.2).toFixed(3)})` }}
          />
        </div>
      );
    }

    if (bgPreset === 'neon-dusk') {
      return (
        <div className="vf-fs-backdrop vf-fs-bg--neon-dusk">
          <div
            className="vf-fs-aurora-blob vf-fs-aurora-blob--a"
            style={{ background: '#ec4899', transform: `scale(${(1 + boost * 0.18).toFixed(3)})` }}
          />
          <div
            className="vf-fs-aurora-blob vf-fs-aurora-blob--b"
            style={{ background: '#f97316', transform: `scale(${(1.05 + boost * 0.14).toFixed(3)})` }}
          />
        </div>
      );
    }

    if (bgPreset === 'obsidian') {
      return <div className="vf-fs-backdrop vf-fs-bg--obsidian" />;
    }

    return (
      <div className="vf-fs-backdrop">
        {media.artworkDataUrl && world !== 'poster' && (
          <img src={media.artworkDataUrl} alt="" className="vf-fs-blur-art" />
        )}
        <div
          className="vf-fs-aurora-blob vf-fs-aurora-blob--a"
          style={{
            background: palette.primary,
            transform: `scale(${(1 + boost * 0.16).toFixed(3)})`
          }}
        />
        <div
          className="vf-fs-aurora-blob vf-fs-aurora-blob--b"
          style={{
            background: palette.secondary,
            transform: `scale(${(1.05 + boost * 0.12).toFixed(3)})`
          }}
        />
      </div>
    );
  };

  const renderLyricsSheet = (centered: boolean) => {
    if (lyricMode === 'off') return null;

    if (lyrics.status === 'instrumental') {
      return (
        <div className="vf-fs-empty">
          <Disc3 size={24} className="vf-spin-slow" style={{ color: palette.primary }} />
          <span>Instrumental</span>
        </div>
      );
    }

    if (lyrics.status !== 'synced' || lyrics.lines.length === 0) {
      return (
        <div className="vf-fs-empty">
          <Music2 size={20} />
          <span>{lyrics.status === 'loading' ? 'Syncing lyrics…' : 'Listening without synced lyrics'}</span>
        </div>
      );
    }

    const { activeLineIndex, activeLine, activeWordIndex, wordProgress } = lyricState;

    if (lyricMode === 'word' && activeLine) {
      const w = activeLine.words[Math.max(0, activeWordIndex)];
      return (
        <div
          className={`vf-fs-single-word ${centered ? 'is-centered' : ''}`}
          style={{ fontFamily: fontCss }}
        >
          <span
            style={{
              textShadow: `0 0 ${34 + boost * 38}px ${palette.glow}cc`,
              transform: `scale(${(1 + boost * 0.08).toFixed(3)})`
            }}
          >
            {w?.text ?? activeLine.text}
          </span>
        </div>
      );
    }

    const center = Math.max(0, activeLineIndex);
    const start = Math.max(0, center - 2);
    const end = Math.min(lyrics.lines.length, center + 5);
    const visibleLines = lyrics.lines.slice(start, end);

    return (
      <div
        className={`vf-fs-lines ${centered ? 'is-centered' : ''}`}
        style={{ fontFamily: fontCss }}
      >
        {visibleLines.map((line) => {
          const dist = line.index - center;
          const isCurrent = line.index === activeLineIndex;
          return (
            <div
              key={line.index}
              className={`vf-fs-line ${isCurrent ? 'is-active' : ''}`}
              style={{
                opacity: isCurrent ? 1 : Math.max(0.16, 0.54 - Math.abs(dist) * 0.14),
                transform: isCurrent ? 'scale(1.03)' : `scale(${Math.max(0.88, 1 - Math.abs(dist) * 0.035)})`
              }}
              onClick={() => {
                if (!isDemoActive) {
                  void window.verseflow?.sendMediaCommand('seek', line.startMs);
                }
              }}
            >
              {isCurrent ? (
                <WordTokens
                  line={line}
                  activeWordIndex={activeWordIndex}
                  wordProgress={wordProgress}
                  palette={palette}
                  beatBoost={boost}
                />
              ) : (
                line.text
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className={`vf-fs-root vf-fs-world--${world} ${
        hudVisible || openMenu !== 'none' ? 'hud-visible' : 'hud-hidden'
      }`}
    >
      {renderBackdrop()}

      {/* Top Corner Track Badge (for Aurora / Vinyl / Poster) */}
      {world !== 'lockscreen' && (
        <div className="vf-fs-corner-track">
          {media.artworkDataUrl ? (
            <img src={media.artworkDataUrl} alt="" />
          ) : (
            <div
              className="vf-fs-corner-fallback"
              style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
            >
              <Music2 size={18} />
            </div>
          )}
          <div>
            <strong>{media.title || 'Nothing Playing'}</strong>
            <span>{media.artist || 'VerseFlow'}</span>
          </div>
        </div>
      )}

      {/* Clean Full-Bleed Stage */}
      <div className="vf-fs-stage-main">
        {world === 'lockscreen' && (
          <div className="vf-fs-lock-layout">
            <div className="vf-fs-lock-clock">
              <div className="vf-fs-lock-date">{clockText.date}</div>
              <div className="vf-fs-lock-time">{clockText.time}</div>
            </div>

            <div className="vf-fs-lock-song-pill">
              {media.artworkDataUrl ? (
                <img src={media.artworkDataUrl} alt="" />
              ) : (
                <div
                  className="vf-fs-lock-art-fb"
                  style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
                >
                  <Music2 size={18} />
                </div>
              )}
              <div>
                <strong>{media.title || 'Nothing Playing'}</strong>
                <span>{media.artist || 'Play a song to sync'}</span>
              </div>
            </div>

            <div className="vf-fs-lock-lyrics">{renderLyricsSheet(true)}</div>
          </div>
        )}

        {world === 'vinyl' && (
          <div className="vf-fs-vinyl-layout">
            <div className="vf-vinyl-stage">
              <div
                className={`vf-vinyl-disc ${isPlaying ? 'is-spinning' : ''}`}
                style={{
                  boxShadow: `0 24px 70px rgba(0,0,0,0.72), 0 0 ${40 + boost * 35}px ${palette.primary}44`
                }}
              >
                <div className="vf-vinyl-grooves" />
                {media.artworkDataUrl ? (
                  <img src={media.artworkDataUrl} alt="" className="vf-vinyl-label" />
                ) : (
                  <div
                    className="vf-vinyl-label vf-vinyl-label--fallback"
                    style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
                  >
                    <Disc3 size={42} />
                  </div>
                )}
                <div className="vf-vinyl-spindle" />
              </div>
              <div
                className="vf-vinyl-arm"
                style={{ transform: `rotate(${(-26 + progress * 24).toFixed(1)}deg)` }}
              />
            </div>

            <div className="vf-fs-vinyl-lyrics">{renderLyricsSheet(false)}</div>
          </div>
        )}

        {(world === 'aurora' || world === 'poster') && (
          <div className="vf-fs-centered-layout">
            {world === 'poster' && (
              <div
                className="vf-poster-ambient-ring"
                style={{
                  borderColor: `${palette.primary}55`,
                  transform: `scale(${(1 + boost * 0.12).toFixed(3)})`
                }}
              />
            )}
            {renderLyricsSheet(true)}
          </div>
        )}
      </div>

      {/* Background Switcher Popover */}
      {openMenu === 'bg' && (
        <div className="vf-fs-popover">
          <div className="vf-fs-bg-pop-head">
            <span>Background</span>
            <button type="button" onClick={() => setOpenMenu('none')}>
              Done
            </button>
          </div>

          <div className="vf-fs-preset-grid">
            {FULLSCREEN_BG_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`vf-fs-preset-btn ${bgPreset === p.id ? 'is-active' : ''}`}
                onClick={() => void updateSettings({ fullScreenBgPreset: p.id })}
              >
                <span className="vf-fs-preset-swatch" style={{ background: p.previewGradient }} />
                <span>{p.name}</span>
              </button>
            ))}

            {settings.customBgMediaUrl && (
              <button
                type="button"
                className={`vf-fs-preset-btn ${
                  bgPreset === 'custom-image' || bgPreset === 'custom-video' ? 'is-active' : ''
                }`}
                onClick={() =>
                  void updateSettings({
                    fullScreenBgPreset:
                      settings.customBgMediaType === 'video' ? 'custom-video' : 'custom-image'
                  })
                }
              >
                <span className="vf-fs-preset-swatch vf-fs-preset-swatch--custom">
                  {settings.customBgMediaType === 'video' ? <Video size={14} /> : <ImageIcon size={14} />}
                </span>
                <span>My {settings.customBgMediaType === 'video' ? 'Video' : 'Photo'}</span>
              </button>
            )}
          </div>

          <div className="vf-fs-bg-pop-actions">
            <button
              type="button"
              className="vf-fs-upload-btn"
              onClick={() => void window.verseflow?.pickBackgroundMedia()}
            >
              <Upload size={14} /> Upload Photo or Video…
            </button>

            <label className="vf-fs-dim-slider">
              <span>Dim ({Math.round(settings.customBgDim * 100)}%)</span>
              <input
                type="range"
                min={0}
                max={0.85}
                step={0.05}
                value={settings.customBgDim}
                onChange={(e) => void updateSettings({ customBgDim: parseFloat(e.target.value) })}
              />
            </label>
          </div>
        </div>
      )}

      {/* World Picker Popover */}
      {openMenu === 'world' && (
        <div className="vf-fs-popover vf-fs-popover--compact">
          <div className="vf-fs-bg-pop-head">
            <span>Full-Screen Layout</span>
            <button type="button" onClick={() => setOpenMenu('none')}>
              Done
            </button>
          </div>
          <div className="vf-fs-world-list">
            {FULLSCREEN_WORLDS.map((w, i) => (
              <button
                key={w.id}
                type="button"
                className={`vf-fs-world-btn ${world === w.id ? 'is-active' : ''}`}
                onClick={() => {
                  void updateSettings({ fullScreenWorld: w.id });
                  setOpenMenu('none');
                }}
              >
                <strong>
                  {i + 1}. {w.name}
                </strong>
                <span>{w.subtitle}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Minimal Floating Auto-Hiding HUD */}
      <div className="vf-fs-hud-dock">
        <div
          className="vf-fs-scrub"
          onClick={(e) => {
            if (isDemoActive) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            void window.verseflow?.sendMediaCommand('seek', Math.round(pct * durationMs));
          }}
        >
          <div
            className="vf-fs-scrub-fill"
            style={{ width: `${progress * 100}%`, background: palette.primary }}
          />
        </div>

        <div className="vf-fs-dock-row">
          <div className="vf-fs-hud-times">
            <span>{formatTime(positionMs)}</span>
            <span>/</span>
            <span>{formatTime(durationMs)}</span>
          </div>

          <div className="vf-fs-hud-transport">
            <button
              type="button"
              disabled={isDemoActive}
              onClick={() => void window.verseflow?.sendMediaCommand('prev')}
            >
              <SkipBack size={16} />
            </button>
            <button
              type="button"
              className="vf-fs-play-btn"
              disabled={isDemoActive}
              onClick={() => void window.verseflow?.sendMediaCommand('toggle')}
            >
              {isPlaying ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button
              type="button"
              disabled={isDemoActive}
              onClick={() => void window.verseflow?.sendMediaCommand('next')}
            >
              <SkipForward size={16} />
            </button>
          </div>

          <div className="vf-fs-dock-actions">
            <button
              type="button"
              className={openMenu === 'world' ? 'is-active' : ''}
              onClick={() => setOpenMenu((m) => (m === 'world' ? 'none' : 'world'))}
              title="Switch Full-Screen World (1–4)"
            >
              <Layers size={14} /> {FULLSCREEN_WORLDS.find((w) => w.id === world)?.name}
            </button>

            <button
              type="button"
              className={openMenu === 'bg' ? 'is-active' : ''}
              onClick={() => setOpenMenu((m) => (m === 'bg' ? 'none' : 'bg'))}
              title="Background Presets & Custom Photo/Video (B)"
            >
              <ImageIcon size={14} /> Background
            </button>

            <button
              type="button"
              onClick={() => {
                const order: FullScreenLyricMode[] = ['lines', 'word', 'off'];
                const next = order[(order.indexOf(lyricMode) + 1) % order.length];
                void updateSettings({ fullScreenLyricMode: next });
              }}
              title="Toggle Lyrics Mode (L)"
            >
              <Type size={14} /> {lyricMode}
            </button>

            <button
              type="button"
              className="vf-fs-exit"
              onClick={() => void window.verseflow?.toggleFullScreen(false)}
              title="Exit Full Screen (Esc)"
            >
              <Minimize2 size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
