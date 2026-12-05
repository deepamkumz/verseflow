import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { app } from 'electron';
import { parseKrc } from '../src/shared/krcParser';
import { parseLrc } from '../src/shared/lrcParser';
import type { LyricsPayload, LyricsSearchCandidate } from '../src/shared/types';

interface LrclibRecord {
  id: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string;
  syncedLyrics?: string;
}

interface KugouSearchResponse {
  candidates?: Array<{
    id: string | number;
    accesskey: string;
    duration: number;
    song: string;
    singer?: string;
  }>;
}

interface KugouDownloadResponse {
  content?: string;
}

interface ItunesSearchResponse {
  results?: Array<{
    trackName?: string;
    artistName?: string;
    artworkUrl100?: string;
  }>;
}

interface DeezerSearchResponse {
  data?: Array<{
    title?: string;
    artist?: { name?: string };
    album?: { cover_xl?: string; cover_big?: string };
  }>;
}

interface MusicBrainzSearchResponse {
  releases?: Array<{ id?: string; title?: string }>;
}

interface CacheEntry {
  savedAt: number;
  payload: LyricsPayload;
  fallbackArt?: string | null;
}

const USER_AGENT = 'VerseFlow/1.2.0 (Windows Desktop Lyrics)';
const KRC_KEY = [64, 71, 97, 119, 94, 50, 116, 71, 81, 54, 49, 45, 206, 210, 110, 105];

export function buildTrackKey(title: string, artist: string): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${norm(title)}::${norm(artist)}`;
}

function normAlpha(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function sameText(a: string, b: string): boolean {
  const na = normAlpha(a);
  const nb = normAlpha(b);
  return Boolean(na) && Boolean(nb) && (na.includes(nb) || nb.includes(na));
}

function nearDuration(candidateMs: number, targetMs: number, toleranceMs: number): boolean {
  if (!targetMs || targetMs < 5000) return true;
  if (!candidateMs) return false;
  return Math.abs(candidateMs - targetMs) <= toleranceMs;
}

export function cleanMetadata(title: string, artist: string, sessionId = ''): {
  title: string;
  bareTitle: string;
  altTitle: string;
  artist: string;
  primaryArtist: string;
} {
  let cleanArtist = (artist || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\bOfficial$/i, '')
    .trim();
  let cleanTitle = (title || '').trim();
  let altTitle = '';

  cleanTitle = cleanTitle
    .replace(/\s*\|.*$/g, '')
    .replace(/\s*[([][^)\]]*\b(official|lyrics?|audio|video|visuali[sz]er|music video|mv|hd|4k|8k|full song|full video|teaser)\b[^)\]]*[)\]]/gi, '')
    .replace(/\b(official\s*(music\s*)?video|lyric\s*video|official\s*audio|full\s*song|4k\s*remaster)\b/gi, '')
    .trim();

  // Handle YouTube / browser titles: "Artist - Song", "Artist - Album - Song", or "Artist \"Song\""
  const isSpotify = /spotify/i.test(sessionId);
  if (!isSpotify) {
    const quoted = cleanTitle.match(/^(.+?)\s+["“](.+?)["”]/);
    if (quoted) {
      cleanArtist = quoted[1].trim();
      cleanTitle = quoted[2].trim();
    } else {
      const segments = cleanTitle.split(/\s+[-–—:]\s+/).map((s) => s.trim()).filter(Boolean);
      if (segments.length >= 3) {
        // e.g. "The Local Train - Aalas Ka Pedh - Choo Lo"
        cleanArtist = segments[0];
        cleanTitle = segments[segments.length - 1];
        altTitle = segments[1];
      } else if (segments.length === 2) {
        cleanArtist = segments[0];
        cleanTitle = segments[1];
      }
    }
  }

  const bareTitle =
    cleanTitle
      .replace(/\s*\((?:feat\.?|ft\.?|with|from|remaster(?:ed)?|live)[^)]*\)/gi, '')
      .replace(/\s*\[(?:feat\.?|ft\.?|from|remaster(?:ed)?|live)[^\]]*\]/gi, '')
      .replace(/\s+\b(?:feat\.?|ft\.?)\s+.*$/gi, '')
      .replace(/\s+-\s+.*$/, '')
      .trim() || cleanTitle;

  const primaryArtist =
    cleanArtist.split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b)\s*/i)[0]?.trim() ||
    cleanArtist;

  return {
    title: cleanTitle,
    bareTitle,
    altTitle,
    artist: cleanArtist,
    primaryArtist
  };
}

export class LyricsFetcher {
  private readonly cachePath: string;
  private cache: Record<string, CacheEntry> = {};

  constructor() {
    this.cachePath = path.join(app.getPath('userData'), 'lyrics-cache-v4.json');
    this.loadCache();
  }

  private loadCache(): void {
    try {
      if (fs.existsSync(this.cachePath)) {
        const raw = fs.readFileSync(this.cachePath, 'utf-8');
        this.cache = JSON.parse(raw) as Record<string, CacheEntry>;
      }
    } catch {
      this.cache = {};
    }
  }

  private saveCache(): void {
    try {
      const entries = Object.entries(this.cache);
      if (entries.length > 350) {
        entries.sort((a, b) => b[1].savedAt - a[1].savedAt);
        this.cache = Object.fromEntries(entries.slice(0, 350));
      }
      fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
      fs.writeFileSync(this.cachePath, JSON.stringify(this.cache), 'utf-8');
    } catch {
      // Ignore cache write errors
    }
  }

  private async fetchJson<T>(url: string, timeoutMs = 6500): Promise<T | null> {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  }

  private async fetchImageAsDataUrl(url: string, timeoutMs = 5500): Promise<string | null> {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 512) return null;
      const mime = res.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  }

  private async fetchKugouWordSynced(
    trackKey: string,
    bareTitle: string,
    primaryArtist: string,
    durationMs: number
  ): Promise<LyricsPayload | null> {
    try {
      const kw = encodeURIComponent(`${primaryArtist} - ${bareTitle}`.trim());
      const durParam = durationMs > 5000 ? `&duration=${Math.round(durationMs)}` : '';
      const search = await this.fetchJson<KugouSearchResponse>(
        `https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=${kw}${durParam}`
      );
      const hit = (search?.candidates ?? []).find(
        (c) => nearDuration(c.duration, durationMs, 4000) && sameText(c.song, bareTitle)
      );
      if (!hit) return null;

      const dl = await this.fetchJson<KugouDownloadResponse>(
        `https://lyrics.kugou.com/download?ver=1&client=pc&id=${hit.id}&accesskey=${encodeURIComponent(hit.accesskey)}&fmt=krc&charset=utf8`
      );
      if (!dl?.content) return null;

      const raw = Buffer.from(dl.content, 'base64').subarray(4);
      for (let i = 0; i < raw.length; i++) {
        raw[i] ^= KRC_KEY[i % 16];
      }
      const krcText = zlib.inflateSync(raw).toString('utf-8');
      const lines = parseKrc(krcText, bareTitle, primaryArtist);
      if (lines.length < 3) return null;

      return {
        status: 'synced',
        source: 'Kugou Word-Sync',
        trackKey,
        lines,
        hasWordTimestamps: true
      };
    } catch {
      return null;
    }
  }

  private toLrclibPayload(trackKey: string, record: LrclibRecord, durationMs: number, source: string): LyricsPayload {
    if (record.instrumental) {
      return {
        status: 'instrumental',
        source,
        trackKey,
        lines: [],
        hasWordTimestamps: false
      };
    }

    if (record.syncedLyrics && record.syncedLyrics.trim()) {
      const parsed = parseLrc(record.syncedLyrics, durationMs);
      if (parsed.lines.length > 0) {
        return {
          status: 'synced',
          source,
          trackKey,
          lines: parsed.lines,
          hasWordTimestamps: parsed.hasWordTimestamps,
          plainText: record.plainLyrics
        };
      }
    }

    if (record.plainLyrics && record.plainLyrics.trim()) {
      const plainLines = record.plainLyrics
        .split(/\r?\n/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((text, index) => ({
          index,
          startMs: 0,
          endMs: 0,
          text,
          words: text.split(/\s+/).filter(Boolean).map((w) => ({ text: w, startMs: 0, endMs: 0 }))
        }));
      return {
        status: 'plain',
        source,
        trackKey,
        lines: plainLines,
        hasWordTimestamps: false,
        plainText: record.plainLyrics
      };
    }

    return {
      status: 'not_found',
      source,
      trackKey,
      lines: [],
      hasWordTimestamps: false
    };
  }

  private async fetchLrclib(
    trackKey: string,
    title: string,
    bareTitle: string,
    artist: string,
    primaryArtist: string,
    album: string,
    durationMs: number
  ): Promise<LyricsPayload | null> {
    try {
      const params = new URLSearchParams({
        track_name: title,
        artist_name: artist
      });
      if (album.trim()) params.set('album_name', album.trim());
      if (durationMs > 5000) params.set('duration', String(Math.round(durationMs / 1000)));

      const exact = await this.fetchJson<LrclibRecord>(`https://lrclib.net/api/get?${params.toString()}`);
      if (exact && (exact.syncedLyrics || exact.instrumental)) {
        const p = this.toLrclibPayload(trackKey, exact, durationMs, 'LRCLIB');
        if (p.status === 'synced' || p.status === 'instrumental') return p;
      }

      const searchQueries = [
        `track_name=${encodeURIComponent(bareTitle)}&artist_name=${encodeURIComponent(primaryArtist)}`,
        `q=${encodeURIComponent(`${bareTitle} ${primaryArtist}`.trim())}`,
        // Fallback when YouTube channel name replaces real artist
        `q=${encodeURIComponent(bareTitle)}`
      ];

      const targetSec = durationMs > 0 ? durationMs / 1000 : 0;

      for (const toleranceMs of [5000, 45000]) {
        for (const q of searchQueries) {
          const results = await this.fetchJson<LrclibRecord[]>(`https://lrclib.net/api/search?${q}`);
          if (!Array.isArray(results) || results.length === 0) continue;

          const ranked = results
            .filter((r) => r.syncedLyrics && nearDuration((r.duration ?? 0) * 1000, durationMs, toleranceMs))
            .sort((a, b) => {
              const aTitle = sameText(a.trackName ?? '', bareTitle) ? 0 : 12;
              const bTitle = sameText(b.trackName ?? '', bareTitle) ? 0 : 12;
              const aArt = sameText(a.artistName ?? '', primaryArtist) ? 0 : 8;
              const bArt = sameText(b.artistName ?? '', primaryArtist) ? 0 : 8;
              const aDiff = targetSec > 0 && a.duration ? Math.abs(a.duration - targetSec) : 0;
              const bDiff = targetSec > 0 && b.duration ? Math.abs(b.duration - targetSec) : 0;
              return aTitle + aArt + aDiff - (bTitle + bArt + bDiff);
            });

          if (ranked.length > 0) {
            return this.toLrclibPayload(trackKey, ranked[0], durationMs, 'LRCLIB');
          }
        }
      }

      if (exact) {
        return this.toLrclibPayload(trackKey, exact, durationMs, 'LRCLIB');
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Multi-tier High-Resolution Album Art pipeline:
   * 1. iTunes Search (600x600)
   * 2. Deezer Search (1000x1000 cover_xl)
   * 3. MusicBrainz Cover Art Archive (front-500)
   */
  public async fetchFallbackArtwork(title: string, artist: string, sessionId = ''): Promise<string | null> {
    const clean = cleanMetadata(title, artist, sessionId);
    const trackKey = buildTrackKey(title, artist);
    const cached = this.cache[trackKey]?.fallbackArt;
    if (cached) return cached;

    let artDataUrl: string | null = null;

    // Tier 1: iTunes Search (600x600)
    const artTerms = [
      `${clean.primaryArtist} ${clean.bareTitle}`.trim(),
      clean.altTitle ? `${clean.primaryArtist} ${clean.altTitle}`.trim() : '',
      clean.bareTitle
    ].filter(Boolean);

    for (const term of artTerms) {
      if (!term) continue;
      try {
        const res = await this.fetchJson<ItunesSearchResponse>(
          `https://itunes.apple.com/search?entity=song&limit=6&term=${encodeURIComponent(term)}`,
          5000
        );
        const hit =
          res?.results?.find(
            (x) => sameText(x.trackName ?? '', clean.bareTitle) && sameText(x.artistName ?? '', clean.primaryArtist)
          ) ??
          res?.results?.find((x) => sameText(x.trackName ?? '', clean.bareTitle)) ??
          res?.results?.[0];
        if (hit?.artworkUrl100) {
          artDataUrl = await this.fetchImageAsDataUrl(hit.artworkUrl100.replace('100x100', '600x600'));
          if (artDataUrl) break;
        }
      } catch {
        // Continue to next tier
      }
    }

    // Tier 2: Deezer API (1000x1000 cover_xl)
    if (!artDataUrl) {
      for (const term of artTerms) {
        if (!term) continue;
        try {
          const dz = await this.fetchJson<DeezerSearchResponse>(
            `https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=5`,
            5000
          );
          const hit =
            dz?.data?.find(
              (x) =>
                sameText(x.title ?? '', clean.bareTitle) &&
                sameText(x.artist?.name ?? '', clean.primaryArtist)
            ) ?? dz?.data?.[0];
          const url = hit?.album?.cover_xl || hit?.album?.cover_big;
          if (url) {
            artDataUrl = await this.fetchImageAsDataUrl(url);
            if (artDataUrl) break;
          }
        } catch {
          // Continue to next tier
        }
      }
    }

    // Tier 3: MusicBrainz Cover Art Archive
    if (!artDataUrl && clean.bareTitle) {
      try {
        const mbQuery = clean.primaryArtist
          ? `release:${clean.bareTitle} AND artist:${clean.primaryArtist}`
          : `release:${clean.bareTitle}`;
        const mb = await this.fetchJson<MusicBrainzSearchResponse>(
          `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(mbQuery)}&limit=3&fmt=json`,
          5000
        );
        const mbid = mb?.releases?.[0]?.id;
        if (mbid) {
          artDataUrl = await this.fetchImageAsDataUrl(
            `https://coverartarchive.org/release/${mbid}/front-500`
          );
        }
      } catch {
        // Ignore
      }
    }

    if (artDataUrl && this.cache[trackKey]) {
      this.cache[trackKey].fallbackArt = artDataUrl;
      this.saveCache();
    }
    return artDataUrl;
  }

  public async fetchForTrack(
    title: string,
    artist: string,
    album: string,
    durationMs: number,
    sessionId = '',
    forceRefresh = false
  ): Promise<LyricsPayload> {
    const trackKey = buildTrackKey(title, artist);
    if (!title.trim()) {
      return { status: 'idle', trackKey, lines: [], hasWordTimestamps: false };
    }

    const cached = this.cache[trackKey];
    if (!forceRefresh && cached) {
      if (cached.payload.status === 'synced' || cached.payload.status === 'instrumental') {
        return cached.payload;
      }
      if (Date.now() - cached.savedAt < 6 * 3600_000) {
        return cached.payload;
      }
    }

    const clean = cleanMetadata(title, artist, sessionId);

    const [kugouRes, lrclibRes] = await Promise.all([
      this.fetchKugouWordSynced(trackKey, clean.bareTitle, clean.primaryArtist, durationMs),
      this.fetchLrclib(trackKey, clean.title, clean.bareTitle, clean.artist, clean.primaryArtist, album, durationMs)
    ]);

    const best: LyricsPayload =
      (kugouRes && kugouRes.status === 'synced' ? kugouRes : null) ??
      (lrclibRes && lrclibRes.status === 'synced' ? lrclibRes : null) ??
      lrclibRes ?? {
        status: 'not_found',
        trackKey,
        lines: [],
        hasWordTimestamps: false
      };

    this.cache[trackKey] = { savedAt: Date.now(), payload: best, fallbackArt: cached?.fallbackArt };
    this.saveCache();
    return best;
  }

  public async searchCandidates(query: string): Promise<LyricsSearchCandidate[]> {
    if (!query.trim()) return [];
    const results = await this.fetchJson<LrclibRecord[]>(
      `https://lrclib.net/api/search?q=${encodeURIComponent(query.trim())}`
    );
    if (!Array.isArray(results)) return [];
    return results.slice(0, 15).map((r) => ({
      id: r.id,
      trackName: r.trackName ?? '',
      artistName: r.artistName ?? '',
      albumName: r.albumName ?? '',
      duration: r.duration ?? 0,
      instrumental: Boolean(r.instrumental),
      hasSynced: Boolean(r.syncedLyrics && r.syncedLyrics.trim()),
      syncedLyrics: r.syncedLyrics,
      plainLyrics: r.plainLyrics
    }));
  }

  public applyCandidate(trackKey: string, candidate: LyricsSearchCandidate, durationMs: number): LyricsPayload {
    const payload = this.toLrclibPayload(
      trackKey,
      {
        id: candidate.id,
        trackName: candidate.trackName,
        artistName: candidate.artistName,
        albumName: candidate.albumName,
        duration: candidate.duration,
        instrumental: candidate.instrumental,
        syncedLyrics: candidate.syncedLyrics,
        plainLyrics: candidate.plainLyrics
      },
      durationMs,
      'LRCLIB Manual'
    );
    this.cache[trackKey] = { savedAt: Date.now(), payload, fallbackArt: this.cache[trackKey]?.fallbackArt };
    this.saveCache();
    return payload;
  }
}
