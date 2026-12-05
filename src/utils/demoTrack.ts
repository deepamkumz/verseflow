import { parseLrc } from '../shared/lrcParser';
import type { LyricsPayload, MediaState } from '../shared/types';

const DEMO_ELRC = `
[00:00.00] <00:00.00> Neon <00:00.45> rain <00:00.85> falls <00:01.25> across <00:01.70> the <00:01.95> glass
[00:02.60] <00:02.60> Every <00:03.05> syllable <00:03.65> catches <00:04.15> the <00:04.45> midnight <00:05.05> flash
[00:05.70] <00:05.70> Windows <00:06.20> hum <00:06.60> along <00:07.00> with <00:07.30> the <00:07.60> stereo <00:08.15> glow
[00:08.80] <00:08.80> Word <00:09.20> by <00:09.50> word <00:09.85> we <00:10.15> watch <00:10.55> the <00:10.85> rhythm <00:11.35> flow
[00:12.00] <00:12.00> Hold <00:12.40> that <00:12.75> frequency <00:13.45> right <00:13.85> above <00:14.25> the <00:14.55> screen
[00:15.20] <00:15.20> Every <00:15.65> beat <00:16.05> alive <00:16.55> in <00:16.85> the <00:17.15> space <00:17.60> between
`;

const parsedDemo = parseLrc(DEMO_ELRC, 18500);

export const DEMO_MEDIA_BASE: MediaState = {
  connected: true,
  activeSessionId: 'Demo.Player',
  sessions: [],
  title: 'Midnight Telemetry (Preview)',
  artist: 'VerseFlow Studio',
  album: 'Windows Kinetic Sessions',
  playbackStatus: 'Playing',
  positionMs: 0,
  durationMs: 18500,
  lastUpdatedMs: Date.now(),
  emittedAtMs: Date.now(),
  artworkDataUrl: null
};

export const DEMO_LYRICS: LyricsPayload = {
  status: 'synced',
  source: 'Built-in Demo',
  trackKey: 'demo::preview',
  lines: parsedDemo.lines,
  hasWordTimestamps: true
};
