import React, { useEffect } from 'react';
import { Disc3, Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { usePlaybackClock, useVerseFlowState } from '../hooks/useVerseFlowState';

export const PlayerWidgetApp: React.FC = () => {
  const { settings, media, lyrics, palette, audioRef, beatDecayRef } = useVerseFlowState(false);

  const totalOffset = (settings.globalOffsetMs ?? 0) + (settings.trackOffsets[lyrics.trackKey] ?? 0);
  const { positionMs, beatBoost } = usePlaybackClock(
    media,
    lyrics,
    totalOffset,
    false,
    audioRef,
    beatDecayRef,
    settings.playerWidgetEnabled,
    12
  );

  useEffect(() => {
    document.documentElement.classList.add('is-overlay');
    document.body.classList.add('is-overlay');
    return () => {
      document.documentElement.classList.remove('is-overlay');
      document.body.classList.remove('is-overlay');
    };
  }, []);

  if (!settings.playerWidgetEnabled) return null;

  const isPlaying = media.playbackStatus === 'Playing';
  const durationMs = Math.max(1, media.durationMs || 1);
  const progressPct = media.durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;
  const style = settings.playerWidgetStyle ?? 'glass-bar';
  const boost = settings.beatReactive ? beatBoost : 0;

  const renderArt = (className: string, size = 18) =>
    media.artworkDataUrl ? (
      <img src={media.artworkDataUrl} alt="" className={className} />
    ) : (
      <div
        className={`${className} vf-widget-art--fallback`}
        style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
      >
        <Music2 size={size} />
      </div>
    );

  const renderTransport = (compact = false) => (
    <div className="vf-widget-controls">
      <button
        type="button"
        onClick={() => void window.verseflow?.sendMediaCommand('prev')}
        title="Previous"
      >
        <SkipBack size={compact ? 13 : 15} />
      </button>
      <button
        type="button"
        className="is-play"
        style={{ background: palette.primary, color: '#09090b' }}
        onClick={() => void window.verseflow?.sendMediaCommand('toggle')}
        title="Play / Pause"
      >
        {isPlaying ? <Pause size={compact ? 13 : 15} /> : <Play size={compact ? 13 : 15} />}
      </button>
      <button
        type="button"
        onClick={() => void window.verseflow?.sendMediaCommand('next')}
        title="Next"
      >
        <SkipForward size={compact ? 13 : 15} />
      </button>
    </div>
  );

  if (style === 'minimal-pill') {
    return (
      <div className="vf-widget-root">
        <div
          className="vf-widget vf-widget--minimal-pill"
          style={{ borderColor: `${palette.primary}44` }}
        >
          {renderArt('vf-widget-pill-art', 14)}
          <div className="vf-widget-pill-text">
            <strong>{media.title || 'Nothing Playing'}</strong>
            <span>{media.artist || 'VerseFlow'}</span>
          </div>
          <div className="vf-widget-controls">
            <button
              type="button"
              className="is-play"
              style={{ background: palette.primary, color: '#09090b' }}
              onClick={() => void window.verseflow?.sendMediaCommand('toggle')}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            </button>
            <button
              type="button"
              onClick={() => void window.verseflow?.sendMediaCommand('next')}
            >
              <SkipForward size={12} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (style === 'vinyl-card') {
    return (
      <div className="vf-widget-root">
        <div
          className="vf-widget vf-widget--vinyl-card"
          style={{
            borderColor: `${palette.primary}48`,
            boxShadow: `0 16px 40px rgba(0,0,0,0.55), 0 0 ${18 + boost * 22}px ${palette.primary}33`
          }}
        >
          <div className={`vf-widget-vinyl ${isPlaying ? 'is-spinning' : ''}`}>
            <div className="vf-widget-vinyl-grooves" />
            {media.artworkDataUrl ? (
              <img src={media.artworkDataUrl} alt="" className="vf-widget-vinyl-label" />
            ) : (
              <div
                className="vf-widget-vinyl-label vf-widget-art--fallback"
                style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
              >
                <Disc3 size={20} />
              </div>
            )}
            <div className="vf-widget-vinyl-dot" />
          </div>

          <div className="vf-widget-vinyl-meta">
            <strong>{media.title || 'Nothing Playing'}</strong>
            <span>{media.artist || 'Open Spotify or YouTube'}</span>
          </div>

          {renderTransport(true)}
        </div>
      </div>
    );
  }

  if (style === 'album-stack') {
    return (
      <div className="vf-widget-root">
        <div
          className="vf-widget vf-widget--album-stack"
          style={{ borderColor: `${palette.primary}44` }}
        >
          <div className="vf-widget-stack-art-wrap">
            {renderArt('vf-widget-stack-art', 36)}
            <div className="vf-widget-stack-grad" />
          </div>
          <div className="vf-widget-stack-body">
            <div className="vf-widget-stack-meta">
              <strong>{media.title || 'Nothing Playing'}</strong>
              <span>{media.artist || 'Open Spotify or YouTube'}</span>
            </div>
            <div className="vf-widget-progress">
              <div style={{ width: `${progressPct}%`, background: palette.primary }} />
            </div>
            {renderTransport(true)}
          </div>
        </div>
      </div>
    );
  }

  // Default: 'glass-bar'
  return (
    <div className="vf-widget-root">
      <div
        className="vf-widget vf-widget--glass-bar"
        style={{
          borderColor: `${palette.primary}44`,
          boxShadow: `0 14px 36px rgba(0,0,0,0.48), 0 0 ${16 + boost * 16}px ${palette.primary}22`
        }}
      >
        {renderArt('vf-widget-bar-art', 20)}
        <div className="vf-widget-bar-info">
          <div className="vf-widget-bar-title">{media.title || 'Nothing Playing'}</div>
          <div className="vf-widget-bar-artist">{media.artist || 'Open Spotify, Apple Music, or browser'}</div>
          <div className="vf-widget-progress">
            <div style={{ width: `${progressPct}%`, background: palette.primary }} />
          </div>
        </div>
        {renderTransport(false)}
      </div>
    </div>
  );
};
