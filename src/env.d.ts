import type { BridgeSnapshot } from './hooks/useVerseFlowState';
import type {
  AppSettings,
  AudioPulse,
  DisplayOption,
  LyricsPayload,
  LyricsSearchCandidate
} from './shared/types';

export interface VerseFlowApi {
  getInitialState: () => Promise<BridgeSnapshot>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  setTrackOffset: (trackKey: string, offsetMs: number) => Promise<AppSettings>;
  sendMediaCommand: (
    cmd: 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'seek' | 'refresh',
    positionMs?: number
  ) => Promise<void>;
  selectSession: (sessionId: string | null) => Promise<void>;
  searchLyrics: (query: string) => Promise<LyricsSearchCandidate[]>;
  selectLyricsCandidate: (trackKey: string, candidate: LyricsSearchCandidate) => Promise<LyricsPayload>;
  refreshLyrics: () => Promise<LyricsPayload>;
  getDisplays: () => Promise<DisplayOption[]>;
  toggleFullScreen: (open?: boolean) => Promise<boolean>;
  pickBackgroundMedia: () => Promise<AppSettings | null>;
  windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
  onStateUpdate: (callback: (snapshot: BridgeSnapshot) => void) => () => void;
  onAudioPulse: (callback: (pulse: AudioPulse) => void) => () => void;
}

declare global {
  interface Window {
    verseflow?: VerseFlowApi;
  }
}
