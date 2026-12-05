import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AlbumPalette,
  type AppSettings,
  type AudioPulse,
  type DisplayOption,
  type LyricsPayload,
  type MediaState
} from '../shared/types';
import { createAudioColorState, stepAudioPalette } from '../utils/audioColors';
import { DEFAULT_PALETTE, extractAlbumPalette } from '../utils/colorPalette';
import { DEMO_LYRICS, DEMO_MEDIA_BASE } from '../utils/demoTrack';
import {
  computeTargetPositionMs,
  findActiveLyricState,
  glidePositionMs,
  type ActiveLyricState
} from '../utils/playbackTime';

export interface BridgeSnapshot {
  settings: AppSettings;
  media: MediaState;
  lyrics: LyricsPayload;
  audioAvailable: boolean;
  audioReason?: string;
  bridgeConnected: boolean;
  displays: DisplayOption[];
  fullScreenOpen: boolean;
}

const EMPTY_MEDIA: MediaState = {
  connected: false,
  activeSessionId: null,
  sessions: [],
  title: '',
  artist: '',
  album: '',
  playbackStatus: 'Closed',
  positionMs: 0,
  durationMs: 0,
  lastUpdatedMs: Date.now(),
  emittedAtMs: Date.now(),
  artworkDataUrl: null
};

const EMPTY_LYRICS: LyricsPayload = {
  status: 'idle',
  trackKey: '',
  lines: [],
  hasWordTimestamps: false
};

export function useVerseFlowState(allowDemoFallback = false) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [media, setMedia] = useState<MediaState>(EMPTY_MEDIA);
  const [lyrics, setLyrics] = useState<LyricsPayload>(EMPTY_LYRICS);
  const [audioAvailable, setAudioAvailable] = useState(false);
  const [audioReason, setAudioReason] = useState<string | undefined>(undefined);
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [displays, setDisplays] = useState<DisplayOption[]>([]);
  const [fullScreenOpen, setFullScreenOpen] = useState(false);
  const [albumPalette, setAlbumPalette] = useState<AlbumPalette>(DEFAULT_PALETTE);
  const [audioSyncPalette, setAudioSyncPalette] = useState<AlbumPalette>(DEFAULT_PALETTE);
  const [demoEnabled, setDemoEnabled] = useState(false);

  const audioRef = useRef<AudioPulse>({
    available: false,
    level: 0,
    bass: 0,
    mid: 0,
    high: 0,
    beat: false,
    ts: 0
  });
  const beatDecayRef = useRef(0);
  const colorStateRef = useRef(createAudioColorState());

  useEffect(() => {
    const api = window.verseflow;
    if (!api) {
      if (allowDemoFallback) setDemoEnabled(true);
      return;
    }

    const applySnapshot = (snap: BridgeSnapshot) => {
      setSettings(snap.settings);
      setMedia(snap.media);
      setLyrics(snap.lyrics);
      setAudioAvailable(snap.audioAvailable);
      setAudioReason(snap.audioReason);
      setBridgeConnected(snap.bridgeConnected);
      setDisplays(snap.displays);
      setFullScreenOpen(snap.fullScreenOpen);
    };

    void api.getInitialState().then(applySnapshot);
    const unsubState = api.onStateUpdate(applySnapshot);
    const unsubAudio = api.onAudioPulse((pulse) => {
      audioRef.current = pulse;
      if (pulse.beat) {
        beatDecayRef.current = 1;
      }
    });

    return () => {
      unsubState();
      unsubAudio();
    };
  }, [allowDemoFallback]);

  useEffect(() => {
    let active = true;
    void extractAlbumPalette(media.artworkDataUrl).then((pal) => {
      if (active) setAlbumPalette(pal);
    });
    return () => {
      active = false;
    };
  }, [media.artworkDataUrl]);

  const useDemo = demoEnabled || (allowDemoFallback && !media.title.trim());
  const effectiveMedia: MediaState = useDemo ? DEMO_MEDIA_BASE : media;
  const effectiveLyrics: LyricsPayload = useDemo ? DEMO_LYRICS : lyrics;

  useEffect(() => {
    if (settings.aestheticMode !== 'audio-sync') return;
    let lastAt = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const dtSec = Math.min(0.25, (now - lastAt) / 1000);
      lastAt = now;
      const isPlaying = useDemo || effectiveMedia.playbackStatus === 'Playing';
      const next = stepAudioPalette(
        colorStateRef.current,
        settings.audioColorScheme,
        audioRef.current,
        albumPalette,
        isPlaying,
        dtSec
      );
      setAudioSyncPalette(next);
    }, 66);
    return () => window.clearInterval(id);
  }, [settings.aestheticMode, settings.audioColorScheme, albumPalette, useDemo, effectiveMedia.playbackStatus]);

  const palette: AlbumPalette =
    settings.aestheticMode === 'custom'
      ? {
          primary: settings.customPrimaryColor,
          secondary: settings.customSecondaryColor,
          glow: settings.customPrimaryColor
        }
      : settings.aestheticMode === 'audio-sync'
        ? audioSyncPalette
        : albumPalette;

  const updateSettings = async (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    if (window.verseflow) {
      const updated = await window.verseflow.updateSettings(patch);
      setSettings(updated);
    }
  };

  const setTrackOffset = async (trackKey: string, offsetMs: number) => {
    setSettings((prev) => ({
      ...prev,
      trackOffsets: { ...prev.trackOffsets, [trackKey]: offsetMs }
    }));
    if (window.verseflow) {
      const updated = await window.verseflow.setTrackOffset(trackKey, offsetMs);
      setSettings(updated);
    }
  };

  return {
    settings,
    media: effectiveMedia,
    rawMedia: media,
    lyrics: effectiveLyrics,
    rawLyrics: lyrics,
    palette,
    albumPalette,
    audioAvailable,
    audioReason,
    bridgeConnected,
    displays,
    fullScreenOpen,
    audioRef,
    beatDecayRef,
    demoEnabled,
    setDemoEnabled,
    isDemoActive: useDemo,
    updateSettings,
    setTrackOffset
  };
}

/**
 * Ref-driven playback clock so SMTC updates never tear down and restart the animation loop.
 */
export function usePlaybackClock(
  media: MediaState,
  lyrics: LyricsPayload,
  trackOffsetMs: number,
  isDemo: boolean,
  audioRef: React.MutableRefObject<AudioPulse>,
  beatDecayRef: React.MutableRefObject<number>,
  enabled = true,
  fpsCap = 40
): {
  positionMs: number;
  beatBoost: number;
  lyricState: ActiveLyricState;
} {
  const [frame, setFrame] = useState<{ positionMs: number; beatBoost: number }>({
    positionMs: 0,
    beatBoost: 0
  });

  const mediaRef = useRef(media);
  mediaRef.current = media;
  const offsetRef = useRef(trackOffsetMs);
  offsetRef.current = trackOffsetMs;
  const demoRef = useRef(isDemo);
  demoRef.current = isDemo;

  const demoStartRef = useRef(Date.now());
  const shownPosRef = useRef(0);
  const prevTickRef = useRef(0);
  const trackKeyRef = useRef('');

  useEffect(() => {
    if (trackKeyRef.current !== lyrics.trackKey) {
      trackKeyRef.current = lyrics.trackKey;
      shownPosRef.current = mediaRef.current.positionMs;
      prevTickRef.current = 0;
    }
  }, [lyrics.trackKey]);

  useEffect(() => {
    if (!enabled) return;

    let timerId = 0;
    let rafId = 0;
    let cancelled = false;
    const minIntervalMs = Math.round(1000 / fpsCap);

    const step = () => {
      if (cancelled) return;
      const now = Date.now();
      const curMedia = mediaRef.current;
      const demo = demoRef.current;
      const isPlaying = demo || curMedia.playbackStatus === 'Playing';

      let nextPos = 0;
      let nextBeat = 0;

      if (demo) {
        nextPos = (now - demoStartRef.current) % DEMO_MEDIA_BASE.durationMs;
        nextBeat = Math.max(0, Math.sin(nextPos * 0.0085)) * 0.45;
      } else {
        const target = computeTargetPositionMs(curMedia, now, offsetRef.current);
        nextPos = glidePositionMs(shownPosRef.current, prevTickRef.current, target, isPlaying, now);
        shownPosRef.current = nextPos;
        prevTickRef.current = now;

        beatDecayRef.current *= 0.86;
        const audioEnergy = audioRef.current.available ? audioRef.current.bass * 0.55 : 0;
        nextBeat = Math.min(1, Math.max(beatDecayRef.current, audioEnergy));
      }

      setFrame({ positionMs: nextPos, beatBoost: nextBeat });

      const delay = isPlaying ? minIntervalMs : 220;
      timerId = window.setTimeout(() => {
        if (!cancelled) {
          rafId = requestAnimationFrame(step);
        }
      }, delay);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      cancelAnimationFrame(rafId);
    };
  }, [enabled, fpsCap, audioRef, beatDecayRef]);

  const lyricState = findActiveLyricState(lyrics, frame.positionMs);
  return {
    positionMs: frame.positionMs,
    beatBoost: frame.beatBoost,
    lyricState
  };
}
