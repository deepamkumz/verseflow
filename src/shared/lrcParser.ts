import type { LyricsLine, LyricsWord } from './types';

const LINE_TAG_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TAG_RE = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
const OFFSET_TAG_RE = /^\[offset:\s*([+-]?\d+)\s*\]$/i;

function toMs(minStr: string, secStr: string, fracStr?: string): number {
  const mins = parseInt(minStr, 10) || 0;
  const secs = parseInt(secStr, 10) || 0;
  let ms = 0;
  if (fracStr) {
    if (fracStr.length === 1) ms = parseInt(fracStr, 10) * 100;
    else if (fracStr.length === 2) ms = parseInt(fracStr, 10) * 10;
    else ms = parseInt(fracStr.slice(0, 3), 10);
  }
  return mins * 60_000 + secs * 1000 + ms;
}

function wordWeight(word: string): number {
  const cleaned = word.replace(/[^\p{L}\p{N}]/gu, '');
  const base = Math.max(1.5, cleaned.length * 0.85);
  const vowels = (cleaned.match(/[aeiouyAEIOUY]/g) || []).length;
  let pause = 0;
  if (/[,;:]$/.test(word)) pause = 1.4;
  else if (/[.!?]$/.test(word)) pause = 2.2;
  return base + vowels * 0.4 + pause;
}

export function distributeWordsAcrossLine(text: string, startMs: number, endMs: number): LyricsWord[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const totalSpan = Math.max(400, endMs - startMs);
  const weights = tokens.map(wordWeight);
  const weightSum = weights.reduce((acc, w) => acc + w, 0) || tokens.length;

  const words: LyricsWord[] = [];
  let cursor = startMs;
  for (let i = 0; i < tokens.length; i++) {
    const slice = (weights[i] / weightSum) * totalSpan;
    const wStart = Math.round(cursor);
    const wEnd = i === tokens.length - 1 ? Math.round(startMs + totalSpan) : Math.round(cursor + slice);
    words.push({
      text: tokens[i],
      startMs: wStart,
      endMs: Math.max(wStart + 80, wEnd)
    });
    cursor += slice;
  }
  return words;
}

function parseEnhancedWords(rawContent: string, lineStartMs: number, lineEndMs: number): { text: string; words: LyricsWord[] } | null {
  WORD_TAG_RE.lastIndex = 0;
  const matches = [...rawContent.matchAll(WORD_TAG_RE)];
  if (matches.length === 0) return null;

  const rawWords: { text: string; startMs: number }[] = [];
  const prefix = rawContent.slice(0, matches[0].index).trim();
  if (prefix) {
    rawWords.push({ text: prefix, startMs: lineStartMs });
  }

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const startMs = toMs(m[1], m[2], m[3]);
    const segStart = (m.index ?? 0) + m[0].length;
    const segEnd = i + 1 < matches.length ? (matches[i + 1].index ?? rawContent.length) : rawContent.length;
    const segment = rawContent.slice(segStart, segEnd).trim();
    if (!segment) continue;

    // If multiple space-separated words share one timestamp tag, distribute them slightly
    const subTokens = segment.split(/\s+/).filter(Boolean);
    if (subTokens.length === 1) {
      rawWords.push({ text: subTokens[0], startMs });
    } else {
      const nextTagMs =
        i + 1 < matches.length ? toMs(matches[i + 1][1], matches[i + 1][2], matches[i + 1][3]) : lineEndMs;
      const distributed = distributeWordsAcrossLine(segment, startMs, Math.max(startMs + 300, nextTagMs));
      for (const dw of distributed) {
        rawWords.push({ text: dw.text, startMs: dw.startMs });
      }
    }
  }

  if (rawWords.length === 0) return null;

  const words: LyricsWord[] = rawWords.map((rw, idx) => {
    const nextStart = idx + 1 < rawWords.length ? rawWords[idx + 1].startMs : Math.max(rw.startMs + 400, lineEndMs);
    return {
      text: rw.text,
      startMs: rw.startMs,
      endMs: Math.max(rw.startMs + 100, nextStart)
    };
  });

  return {
    text: words.map((w) => w.text).join(' '),
    words
  };
}

export interface ParsedLrcResult {
  lines: LyricsLine[];
  hasWordTimestamps: boolean;
}

export function parseLrc(lrcText: string, trackDurationMs = 0): ParsedLrcResult {
  if (!lrcText || !lrcText.trim()) {
    return { lines: [], hasWordTimestamps: false };
  }

  let globalOffsetMs = 0;
  const rawEntries: { startMs: number; content: string }[] = [];

  for (const rawLine of lrcText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = trimmed.match(OFFSET_TAG_RE);
    if (offsetMatch) {
      globalOffsetMs = parseInt(offsetMatch[1], 10) || 0;
      continue;
    }

    LINE_TAG_RE.lastIndex = 0;
    const tags = [...trimmed.matchAll(LINE_TAG_RE)];
    if (tags.length === 0) continue;

    const lastTag = tags[tags.length - 1];
    const content = trimmed.slice((lastTag.index ?? 0) + lastTag[0].length).trim();

    for (const tag of tags) {
      const ts = Math.max(0, toMs(tag[1], tag[2], tag[3]) - globalOffsetMs);
      rawEntries.push({ startMs: ts, content });
    }
  }

  rawEntries.sort((a, b) => a.startMs - b.startMs);

  // Filter out empty trailing/instrumental markers unless between lines
  const nonEmpty = rawEntries.filter((e) => e.content.length > 0);
  let hasWordTimestamps = false;

  const lines: LyricsLine[] = nonEmpty.map((entry, idx) => {
    const nextStart = idx + 1 < nonEmpty.length ? nonEmpty[idx + 1].startMs : 0;
    const approxNaturalDuration = Math.max(1800, entry.content.split(/\s+/).length * 520);
    let endMs: number;
    if (nextStart > entry.startMs) {
      endMs = Math.min(nextStart, entry.startMs + Math.max(approxNaturalDuration, 3500));
    } else if (trackDurationMs > entry.startMs) {
      endMs = Math.min(trackDurationMs, entry.startMs + approxNaturalDuration);
    } else {
      endMs = entry.startMs + approxNaturalDuration;
    }

    const enhanced = parseEnhancedWords(entry.content, entry.startMs, endMs);
    if (enhanced) {
      hasWordTimestamps = true;
      return {
        index: idx,
        startMs: entry.startMs,
        endMs: Math.max(endMs, enhanced.words[enhanced.words.length - 1]?.endMs ?? endMs),
        text: enhanced.text,
        words: enhanced.words
      };
    }

    return {
      index: idx,
      startMs: entry.startMs,
      endMs,
      text: entry.content,
      words: distributeWordsAcrossLine(entry.content, entry.startMs, endMs)
    };
  });

  return { lines, hasWordTimestamps };
}
