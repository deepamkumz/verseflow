import React, { useEffect } from 'react';
import { LockOpen, Move } from 'lucide-react';
import { usePlaybackClock, useVerseFlowState } from '../hooks/useVerseFlowState';
import { SceneRenderer } from './SceneRenderer';

export const OverlayApp: React.FC = () => {
  const {
    settings,
    media,
    lyrics,
    palette,
    audioRef,
    beatDecayRef,
    updateSettings
  } = useVerseFlowState(false);

  const trackOffset = (settings.globalOffsetMs ?? 0) + (settings.trackOffsets[lyrics.trackKey] ?? 0);
  const { lyricState, beatBoost } = usePlaybackClock(
    media,
    lyrics,
    trackOffset,
    false,
    audioRef,
    beatDecayRef,
    settings.overlayVisible,
    40
  );

  useEffect(() => {
    document.documentElement.classList.add('is-overlay');
    document.body.classList.add('is-overlay');
    return () => {
      document.documentElement.classList.remove('is-overlay');
      document.body.classList.remove('is-overlay');
    };
  }, []);

  const unlocked = !settings.clickThrough;

  return (
    <div
      className={`vf-overlay-root vf-overlay-root--${settings.layout} ${unlocked ? 'is-unlocked' : ''}`}
    >
      {unlocked && (
        <div className="vf-overlay-unlock-bar">
          <Move size={13} />
          <span>Overlay Unlocked (Ctrl+Alt+K to lock click-through)</span>
          <button
            type="button"
            className="vf-overlay-lock-btn"
            onClick={() => void updateSettings({ clickThrough: true })}
          >
            <LockOpen size={12} /> Lock Click-Through
          </button>
        </div>
      )}

      <SceneRenderer
        styleId={settings.activeStyle}
        fontId={settings.fontId}
        fontSize={settings.fontSize}
        opacity={settings.overlayOpacity}
        palette={palette}
        media={media}
        lyrics={lyrics}
        lyricState={lyricState}
        audioRef={audioRef}
        beatBoost={beatBoost}
        beatReactive={settings.beatReactive}
        isOverlay
      />
    </div>
  );
};
