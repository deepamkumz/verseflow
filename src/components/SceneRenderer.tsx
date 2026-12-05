import React from 'react';
import { Disc3, Music2 } from 'lucide-react';
import {
  FONT_OPTIONS,
  type AlbumPalette,
  type AudioPulse,
  type FontId,
  type LyricsPayload,
  type MediaState,
  type StyleId
} from '../shared/types';
import type { ActiveLyricState } from '../utils/playbackTime';
import { WordGraphCanvas } from './WordGraphCanvas';
import { WordTokens } from './WordTokens';

interface SceneRendererProps {
  styleId: StyleId;
  fontId: FontId;
  fontSize: number;
  opacity: number;
  palette: AlbumPalette;
  media: MediaState;
  lyrics: LyricsPayload;
  lyricState: ActiveLyricState;
  audioRef: React.MutableRefObject<AudioPulse>;
  beatBoost: number;
  beatReactive: boolean;
  compact?: boolean;
  isOverlay?: boolean;
}

export const SceneRenderer: React.FC<SceneRendererProps> = ({
  styleId,
  fontId,
  fontSize,
  opacity,
  palette,
  media,
  lyrics,
  lyricState,
  audioRef,
  beatBoost,
  beatReactive,
  compact = false,
  isOverlay = false
}) => {
  const fontCss = FONT_OPTIONS.find((f) => f.id === fontId)?.cssFamily ?? FONT_OPTIONS[0].cssFamily;
  const effectiveFontSize = compact ? Math.max(15, Math.round(fontSize * 0.45)) : fontSize;
  const boost = beatReactive ? beatBoost : 0;
  const isPlaying = media.playbackStatus === 'Playing';
  const hasTrack = Boolean(media.title.trim());

  if (!hasTrack && isOverlay) {
    return null;
  }

  const renderStatusFallback = () => {
    if (!hasTrack) {
      return (
        <div className="vf-scene-empty">
          <Music2 size={compact ? 16 : 22} />
          <span>Play a track on Spotify, Apple Music, or browser to see live lyrics</span>
        </div>
      );
    }

    if (lyrics.status === 'loading') {
      return (
        <div className="vf-scene-status">
          <span className="vf-pulse-dot" style={{ background: palette.primary }} />
          <span>Syncing lyrics for {media.title}…</span>
        </div>
      );
    }

    if (lyrics.status === 'instrumental') {
      return (
        <div className="vf-scene-status">
          <Disc3 size={18} className="vf-spin-slow" style={{ color: palette.primary }} />
          <span>Instrumental · {media.title}</span>
        </div>
      );
    }

    if (lyrics.status === 'plain' && lyrics.lines.length > 0) {
      return (
        <div className="vf-plain-scroll">
          {lyrics.lines.slice(0, 3).map((l) => (
            <div key={l.index} className="vf-plain-line">
              {l.text}
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="vf-scene-status vf-scene-status--muted">
        <Music2 size={16} />
        <span>
          {media.title} — {media.artist || 'Unknown Artist'}
        </span>
      </div>
    );
  };

  const renderSyncedScene = () => {
    const { activeLine, prevLine, nextLine, activeWordIndex, wordProgress } = lyricState;

    if (!activeLine && nextLine) {
      return (
        <div className="vf-kinetic-stack">
          <div className="vf-line vf-line--next" style={{ fontSize: effectiveFontSize * 0.72 }}>
            {nextLine.text}
          </div>
        </div>
      );
    }

    if (!activeLine) return renderStatusFallback();

    // 1. CONSTELLATION & BRANCHES — true canvas word-node visualizers
    if (styleId === 'constellation' || styleId === 'branches') {
      return (
        <WordGraphCanvas
          mode={styleId}
          line={activeLine}
          activeWordIndex={activeWordIndex}
          wordProgress={wordProgress}
          palette={palette}
          audioRef={audioRef}
          isPlaying={isPlaying}
          fontCss={fontCss}
          fontSize={effectiveFontSize}
          compact={compact}
        />
      );
    }

    // 2. WEB — radial harmonic web behind glowing word tokens
    if (styleId === 'web') {
      return (
        <div className="vf-web-stage">
          <WordGraphCanvas
            mode="web"
            line={activeLine}
            activeWordIndex={activeWordIndex}
            wordProgress={wordProgress}
            palette={palette}
            audioRef={audioRef}
            isPlaying={isPlaying}
            fontCss={fontCss}
            fontSize={effectiveFontSize}
            compact={compact}
          />
          <div className="vf-web-words" style={{ fontSize: effectiveFontSize * 0.92 }}>
            <WordTokens
              line={activeLine}
              activeWordIndex={activeWordIndex}
              wordProgress={wordProgress}
              palette={palette}
              beatBoost={boost}
            />
          </div>
        </div>
      );
    }

    // 3. CODESTYLE & CODESTYLE VISUAL — character-by-character typewriter + blinking red cursor
    if (styleId === 'codestyle' || styleId === 'codestyle-visual') {
      const words = activeLine.words;
      const idx = Math.max(0, activeWordIndex);
      const currentWord = words[idx];
      const typedChars =
        activeWordIndex >= 0 && currentWord
          ? currentWord.text.slice(0, Math.max(1, Math.ceil(wordProgress * currentWord.text.length)))
          : '';
      const completedWords = activeWordIndex > 0 ? words.slice(0, activeWordIndex).map((w) => w.text) : [];
      const upcomingWords = activeWordIndex >= 0 ? words.slice(activeWordIndex + 1).map((w) => w.text) : words.map((w) => w.text);

      return (
        <div
          className="vf-codestyle-card"
          style={{
            borderColor: `${palette.primary}44`,
            boxShadow: `0 12px 42px rgba(0,0,0,0.48), 0 0 ${20 + boost * 20}px ${palette.primary}22`
          }}
        >
          <div className="vf-codestyle-bar">
            <span className="vf-dot vf-dot--red" />
            <span className="vf-dot vf-dot--amber" />
            <span className="vf-dot vf-dot--green" />
            <span className="vf-codestyle-file">
              {(media.artist || 'track').toLowerCase().replace(/\s+/g, '_')}.lrc
            </span>
            {styleId === 'codestyle-visual' && (
              <div className="vf-codestyle-badge">
                {media.artworkDataUrl && <img src={media.artworkDataUrl} alt="" />}
                <span>{media.title}</span>
              </div>
            )}
          </div>
          <div className="vf-codestyle-body" style={{ fontSize: Math.max(12, effectiveFontSize * 0.56) }}>
            {prevLine && (
              <div className="vf-code-row vf-code-row--dim">
                <span className="vf-code-ln">{String(prevLine.index + 1).padStart(2, '0')}</span>
                <span className="vf-code-comment">// {prevLine.text}</span>
              </div>
            )}
            <div className="vf-code-row vf-code-row--active">
              <span className="vf-code-ln" style={{ color: palette.primary }}>
                {String(activeLine.index + 1).padStart(2, '0')}
              </span>
              <span className="vf-code-typed">
                {completedWords.length > 0 && (
                  <span style={{ color: palette.secondary }}>{completedWords.join(' ')} </span>
                )}
                <span className="vf-code-typing" style={{ color: '#ffffff' }}>
                  {typedChars}
                </span>
                <span className="vf-red-cursor" />
                {upcomingWords.length > 0 && (
                  <span className="vf-code-ghost"> {upcomingWords.join(' ')}</span>
                )}
              </span>
            </div>
          </div>
        </div>
      );
    }

    // 4. FISHEYE & FISHEYE VISUAL — 3-word sliding window inside optical magnifying lens
    if (styleId === 'fisheye' || styleId === 'fisheye-visual') {
      const words = activeLine.words;
      const centerIdx = Math.max(0, activeWordIndex);
      const leftWord = centerIdx > 0 ? words[centerIdx - 1] : null;
      const midWord = words[centerIdx] ?? null;
      const rightWord = centerIdx + 1 < words.length ? words[centerIdx + 1] : null;

      return (
        <div className="vf-fisheye-stage">
          {styleId === 'fisheye-visual' && media.artworkDataUrl && (
            <img src={media.artworkDataUrl} alt="" className="vf-fisheye-art-bg" />
          )}
          <div
            className="vf-fisheye-lens"
            style={{
              borderColor: `${palette.primary}66`,
              boxShadow: `0 0 ${34 + boost * 24}px ${palette.primary}38, inset 0 0 32px rgba(255,255,255,0.08)`
            }}
          >
            {styleId === 'fisheye-visual' && (
              <div className="vf-lens-track-tag">
                <span>{media.title}</span>
              </div>
            )}
            <div className="vf-fisheye-stack">
              <span
                className="vf-lens-word vf-lens-word--side"
                style={{ fontSize: Math.max(12, effectiveFontSize * 0.56) }}
              >
                {leftWord?.text ?? '\u00A0'}
              </span>
              <span
                className="vf-lens-word vf-lens-word--center"
                style={{
                  fontSize: Math.max(18, effectiveFontSize * 1.18),
                  color: '#ffffff',
                  textShadow: `0 0 22px ${palette.glow}cc`,
                  transform: `scale(${(1.04 + boost * 0.08).toFixed(3)})`
                }}
              >
                {midWord?.text ?? activeLine.text}
              </span>
              <span
                className="vf-lens-word vf-lens-word--side"
                style={{ fontSize: Math.max(12, effectiveFontSize * 0.56) }}
              >
                {rightWord?.text ?? '\u00A0'}
              </span>
            </div>
          </div>
        </div>
      );
    }

    // 5. NATIVE DESIGN — Modern Message Thread (chat bubbles)
    if (styleId === 'native') {
      return (
        <div className="vf-thread-stage">
          {prevLine && (
            <div
              className="vf-chat-bubble vf-chat-bubble--past"
              style={{ fontSize: Math.max(12, effectiveFontSize * 0.44) }}
            >
              {prevLine.text}
            </div>
          )}
          <div
            className="vf-chat-bubble vf-chat-bubble--active"
            style={{
              background: `linear-gradient(135deg, ${palette.primary}d9, ${palette.secondary}cc)`,
              fontSize: Math.max(14, effectiveFontSize * 0.58)
            }}
          >
            <WordTokens
              line={activeLine}
              activeWordIndex={activeWordIndex}
              wordProgress={wordProgress}
              palette={{ primary: '#ffffff', secondary: '#ffffff', glow: '#ffffff' }}
              beatBoost={boost}
            />
          </div>
          {nextLine && (
            <div className="vf-chat-typing">
              <span />
              <span />
              <span />
            </div>
          )}
        </div>
      );
    }

    // 6. NOTIFICATIONS — Stacked OS Notification Toast Cards
    if (styleId === 'notifications') {
      return (
        <div className="vf-notif-stack">
          {prevLine && (
            <div className="vf-notif-card vf-notif-card--back">
              <span>{prevLine.text}</span>
            </div>
          )}
          <div
            className="vf-notif-card vf-notif-card--front"
            style={{ borderColor: `${palette.primary}44` }}
          >
            {media.artworkDataUrl ? (
              <img src={media.artworkDataUrl} alt="" className="vf-notif-art" />
            ) : (
              <div
                className="vf-notif-art vf-notif-art--fallback"
                style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
              >
                <Music2 size={16} />
              </div>
            )}
            <div className="vf-notif-content">
              <div className="vf-notif-top">
                <span className="vf-notif-app">{media.artist || 'Now Playing'}</span>
                <span className="vf-notif-time">now</span>
              </div>
              <div className="vf-notif-body" style={{ fontSize: Math.max(14, effectiveFontSize * 0.54) }}>
                <WordTokens
                  line={activeLine}
                  activeWordIndex={activeWordIndex}
                  wordProgress={wordProgress}
                  palette={palette}
                  beatBoost={boost}
                />
              </div>
            </div>
          </div>
        </div>
      );
    }

    // 7. VISUAL — Floating Album Card + Kinetic Typography
    if (styleId === 'visual') {
      return (
        <div className="vf-kinetic-wrap vf-kinetic-wrap--visual">
          <div className="vf-visual-badge" style={{ borderColor: `${palette.primary}44` }}>
            {media.artworkDataUrl ? (
              <img
                src={media.artworkDataUrl}
                alt=""
                className="vf-visual-art"
                style={{
                  boxShadow: `0 10px 28px ${palette.primary}66`,
                  transform: `scale(${(1 + boost * 0.06).toFixed(3)})`
                }}
              />
            ) : (
              <div
                className="vf-visual-art vf-visual-art--fallback"
                style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
              >
                <Disc3 size={compact ? 18 : 26} />
              </div>
            )}
            <div className="vf-visual-meta">
              <span className="vf-visual-song">{media.title}</span>
              <span className="vf-visual-artist">{media.artist}</span>
            </div>
          </div>

          <div className="vf-kinetic-stack vf-kinetic-stack--left">
            <div className="vf-line vf-line--active" style={{ fontSize: effectiveFontSize * 0.92 }}>
              <WordTokens
                line={activeLine}
                activeWordIndex={activeWordIndex}
                wordProgress={wordProgress}
                palette={palette}
                beatBoost={boost}
              />
            </div>
            {nextLine && (
              <div className="vf-line vf-line--next" style={{ fontSize: effectiveFontSize * 0.58 }}>
                {nextLine.text}
              </div>
            )}
          </div>
        </div>
      );
    }

    // 8. SHIP (default) — 3D Drifting Perspective Lyric Wall
    const driftDeg = isPlaying ? Math.sin(Date.now() * 0.0012) * 3.5 : 0;
    return (
      <div
        className="vf-ship-wall"
        style={{
          transform: `perspective(820px) rotateX(10deg) rotateY(${driftDeg.toFixed(2)}deg)`
        }}
      >
        {prevLine && (
          <div className="vf-line vf-line--prev" style={{ fontSize: effectiveFontSize * 0.6 }}>
            {prevLine.text}
          </div>
        )}
        <div className="vf-line vf-line--active" style={{ fontSize: effectiveFontSize }}>
          <WordTokens
            line={activeLine}
            activeWordIndex={activeWordIndex}
            wordProgress={wordProgress}
            palette={palette}
            beatBoost={boost}
          />
        </div>
        {nextLine && (
          <div className="vf-line vf-line--next" style={{ fontSize: effectiveFontSize * 0.64 }}>
            {nextLine.text}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`vf-scene vf-scene--${styleId} ${compact ? 'vf-scene--compact' : ''}`}
      style={{ fontFamily: fontCss, opacity }}
    >
      {(styleId === 'visual' || styleId === 'fisheye-visual') && (
        <div
          className="vf-ambient-aura"
          style={{
            background: `radial-gradient(circle at 50% 55%, ${palette.primary}38, ${palette.secondary}18 45%, transparent 72%)`
          }}
        />
      )}
      <div className="vf-scene-foreground">
        {lyrics.status === 'synced' ? renderSyncedScene() : renderStatusFallback()}
      </div>
    </div>
  );
};
