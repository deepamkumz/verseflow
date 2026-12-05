import type { LyricsLine, LyricsWord } from './types';

const CREDIT_RE =
  /[：]|作词|作曲|编曲|制作|混音|和声|监制|录音|母带|^(written|composed|produced|lyrics)\s+by\b/i;

function normStr(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

export function parseKrc(krcText: string, bareTitle = '', primaryArtist = ''): LyricsLine[] {
  if (!krcText || !krcText.trim()) return [];
  const lines: LyricsLine[] = [];

  for (const row of krcText.split(/\r?\n/)) {
    const m = row.match(/^\[(\d+),(\d+)\](.*)$/);
    if (!m) continue;
    const lineStart = parseInt(m[1], 10);
    const lineDur = parseInt(m[2], 10);
    const body = m[3];
    const words: (LyricsWord & { trailingSpace: boolean })[] = [];

    for (const seg of body.matchAll(/<(\d+),(\d+),\d+>([^<]*)/g)) {
      const offset = parseInt(seg[1], 10);
      const dur = parseInt(seg[2], 10);
      const rawToken = seg[3];
      if (!rawToken) continue;

      const tStart = lineStart + offset;
      const tEnd = Math.max(tStart + 80, tStart + dur);
      const tokenText = rawToken.trim();
      const trailingSpace = /\s$/.test(rawToken);
      const leadingSpace = /^\s/.test(rawToken);

      const prev = words[words.length - 1];
      if (prev && !prev.trailingSpace && tokenText && !leadingSpace) {
        prev.text += tokenText;
        prev.endMs = Math.max(prev.endMs, tEnd);
        prev.trailingSpace = trailingSpace;
      } else if (tokenText) {
        words.push({
          text: tokenText,
          startMs: tStart,
          endMs: tEnd,
          trailingSpace
        });
      }
    }

    const lineText = words.map((w) => w.text).join(' ').trim();
    if (!lineText || CREDIT_RE.test(lineText)) continue;

    if (
      lines.length < 2 &&
      bareTitle &&
      primaryArtist &&
      normStr(lineText).includes(normStr(bareTitle)) &&
      normStr(lineText).includes(normStr(primaryArtist))
    ) {
      continue;
    }

    lines.push({
      index: lines.length,
      startMs: lineStart,
      endMs: Math.max(lineStart + 400, lineStart + lineDur),
      text: lineText,
      words: words.map(({ text, startMs, endMs }) => ({ text, startMs, endMs }))
    });
  }

  return lines;
}
