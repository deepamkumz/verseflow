import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  AudioPulse,
  DisplayOption,
  LyricsPayload,
  LyricsSearchCandidate,
  MediaState
} from '../src/shared/types';

export interface BridgeStateSnapshot {
  settings: AppSettings;
  media: MediaState;
  lyrics: LyricsPayload;
  audioAvailable: boolean;
  audioReason?: string;
  bridgeConnected: boolean;
  displays: DisplayOption[];
  fullScreenOpen: boolean;
}

contextBridge.exposeInMainWorld('verseflow', {
  getInitialState: (): Promise<BridgeStateSnapshot> => ipcRenderer.invoke('verseflow:getInitialState'),
  updateSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('verseflow:updateSettings', patch),
  setTrackOffset: (trackKey: string, offsetMs: number): Promise<AppSettings> =>
    ipcRenderer.invoke('verseflow:setTrackOffset', trackKey, offsetMs),
  sendMediaCommand: (cmd: 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'seek' | 'refresh', positionMs?: number) =>
    ipcRenderer.invoke('verseflow:mediaCommand', cmd, positionMs),
  selectSession: (sessionId: string | null) => ipcRenderer.invoke('verseflow:selectSession', sessionId),
  searchLyrics: (query: string): Promise<LyricsSearchCandidate[]> =>
    ipcRenderer.invoke('verseflow:searchLyrics', query),
  selectLyricsCandidate: (trackKey: string, candidate: LyricsSearchCandidate): Promise<LyricsPayload> =>
    ipcRenderer.invoke('verseflow:selectLyricsCandidate', trackKey, candidate),
  refreshLyrics: (): Promise<LyricsPayload> => ipcRenderer.invoke('verseflow:refreshLyrics'),
  getDisplays: (): Promise<DisplayOption[]> => ipcRenderer.invoke('verseflow:getDisplays'),
  toggleFullScreen: (open?: boolean): Promise<boolean> =>
    ipcRenderer.invoke('verseflow:toggleFullScreen', open),
  pickBackgroundMedia: (): Promise<AppSettings | null> =>
    ipcRenderer.invoke('verseflow:pickBackgroundMedia'),
  windowControl: (action: 'minimize' | 'maximize' | 'close') =>
    ipcRenderer.invoke('verseflow:windowControl', action),
  onStateUpdate: (callback: (snapshot: BridgeStateSnapshot) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: BridgeStateSnapshot) => callback(data);
    ipcRenderer.on('verseflow:state', handler);
    return () => ipcRenderer.removeListener('verseflow:state', handler);
  },
  onAudioPulse: (callback: (pulse: AudioPulse) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: AudioPulse) => callback(data);
    ipcRenderer.on('verseflow:audio', handler);
    return () => ipcRenderer.removeListener('verseflow:audio', handler);
  }
});
