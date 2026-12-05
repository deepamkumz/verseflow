import type { LyricsLine, LyricsPayload, MediaState } from '../shared/types';

export function computeTargetPositionMs(media: MediaState, nowMs: number, trackOffsetMs: number): number {
  let base = media.positionMs;
  if (media.playbackStatus === 'Playing') {
    const refTime = media.lastUpdatedMs > 0 ? media.lastUpdatedMs : media.emittedAtMs;
    if (refTime > 0) {
      base += Math.max(0, nowMs - refTime);
    }
  }
  if (media.durationMs > 0) {
    base = Math.min(media.durationMs, base);
  }
  return Math.max(0, base + trackOffsetMs);
}

export function glidePositionMs(
  prevShownMs: number,
  prevFrameAtMs: number,
  targetMs: number,
  isPlaying: boolean,
  nowMs: number
): number {
  if (prevFrameAtMs <= 0) return targetMs;
  const dt = Math.max(0, Math.min(250, nowMs - prevFrameAtMs));
  const est = prevShownMs + (isPlaying ? dt : 0);
  const diff = targetMs - est;
  if (Math.abs(diff) > 280) {
    return targetMs;
  }
  return Math.max(0, est + diff * 0.08);
}

export interface ActiveLyricState {
  activeLineIndex: number;
  activeLine: LyricsLine | null;
  prevLine: LyricsLine | null;
  nextLine: LyricsLine | null;
  next2Line: LyricsLine | null;
  activeWordIndex: number;
  wordProgress: number;
}

export function findActiveLyricState(lyrics: LyricsPayload, positionMs: number): ActiveLyricState {
  const empty: ActiveLyricState = {
    activeLineIndex: -1,
    activeLine: null,
    prevLine: null,
    nextLine: null,
    next2Line: null,
    activeWordIndex: -1,
    wordProgress: 0
  };

  if (lyrics.status !== 'synced' || lyrics.lines.length === 0) {
    return empty;
  }

  const lines = lyrics.lines;
  let lo = 0;
  let hi = lines.length - 1;
  let activeIdx = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (positionMs >= lines[mid].startMs) {
      activeIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (activeIdx === -1) {
    return {
      ...empty,
      nextLine: lines[0] ?? null,
      next2Line: lines[1] ?? null
    };
  }

  const activeLine = lines[activeIdx];
  let activeWordIndex = -1;
  let wordProgress = 0;

  if (activeLine.words.length > 0) {
    for (let w = 0; w < activeLine.words.length; w++) {
      const word = activeLine.words[w];
      if (positionMs >= word.startMs) {
        activeWordIndex = w;
        const span = Math.max(80, word.endMs - word.startMs);
        wordProgress = Math.max(0, Math.min(1, (positionMs - word.startMs) / span));
      } else {
        break;
      }
    }
  }

  return {
    activeLineIndex: activeIdx,
    activeLine,
    prevLine: activeIdx > 0 ? lines[activeIdx - 1] : null,
    nextLine: activeIdx + 1 < lines.length ? lines[activeIdx + 1] : null,
    next2Line: activeIdx + 2 < lines.length ? lines[activeIdx + 2] : null,
    activeWordIndex,
    wordProgress
  };
}
