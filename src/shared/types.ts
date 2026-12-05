export type StyleId =
  | 'ship'
  | 'fisheye'
  | 'visual'
  | 'fisheye-visual'
  | 'codestyle'
  | 'codestyle-visual'
  | 'constellation'
  | 'branches'
  | 'web'
  | 'native'
  | 'notifications';

export type StyleCategory = 'kinetic' | 'motion' | 'native';

export type OverlayLayout = 'fullscreen' | 'bottom' | 'top' | 'floating';

export type OverlayLayerMode = 'desktop' | 'auto-hide' | 'always-on-top';

export type EdgeLayerMode = 'always-on-top' | 'desktop';

export type EdgeGlowMode =
  | 'perimeter-wave'
  | 'aurora-sweep'
  | 'beat-pulse'
  | 'corner-orbs';

export type PlayerWidgetStyle = 'glass-bar' | 'vinyl-card' | 'minimal-pill' | 'album-stack';

export type FullScreenWorldId = 'lockscreen' | 'aurora' | 'vinyl' | 'poster';

export type FullScreenLyricMode = 'lines' | 'word' | 'off';

export type FullScreenBgPreset =
  | 'auto'
  | 'space'
  | 'aurora-waves'
  | 'neon-dusk'
  | 'obsidian'
  | 'custom-image'
  | 'custom-video';

export type AestheticMode = 'album' | 'audio-sync' | 'custom';

export type AudioColorScheme =
  | 'prism'
  | 'beat-shift'
  | 'album-reactive'
  | 'sunset-pulse'
  | 'cyberpunk'
  | 'aurora-borealis'
  | 'ember-gold'
  | 'arctic-ice'
  | 'midnight-mono';

export type FontId =
  | 'inter'
  | 'space-grotesk'
  | 'playfair'
  | 'jetbrains-mono'
  | 'outfit'
  | 'syne'
  | 'fraunces';

export interface MediaSessionSummary {
  id: string;
  status: string;
  title: string;
  artist: string;
}

export interface MediaState {
  connected: boolean;
  activeSessionId: string | null;
  sessions: MediaSessionSummary[];
  title: string;
  artist: string;
  album: string;
  playbackStatus: string;
  positionMs: number;
  durationMs: number;
  lastUpdatedMs: number;
  emittedAtMs: number;
  artworkChanged?: boolean;
  artworkDataUrl: string | null;
}

export interface AudioPulse {
  available: boolean;
  level: number;
  bass: number;
  mid: number;
  high: number;
  beat: boolean;
  ts: number;
  reason?: string;
}

export interface LyricsWord {
  text: string;
  startMs: number;
  endMs: number;
}

export interface LyricsLine {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
  words: LyricsWord[];
}

export interface LyricsPayload {
  status: 'idle' | 'loading' | 'synced' | 'plain' | 'instrumental' | 'not_found' | 'error';
  source?: string;
  trackKey: string;
  lines: LyricsLine[];
  hasWordTimestamps: boolean;
  plainText?: string;
  error?: string;
}

export interface LyricsSearchCandidate {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  instrumental: boolean;
  hasSynced: boolean;
  syncedLyrics?: string;
  plainLyrics?: string;
}

export interface DisplayOption {
  id: number;
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  workArea: { x: number; y: number; width: number; height: number };
  isPrimary: boolean;
}

export interface AlbumPalette {
  primary: string;
  secondary: string;
  glow: string;
}

export interface AppSettings {
  overlayVisible: boolean;
  overlayLayerMode: OverlayLayerMode;
  clickThrough: boolean;
  displayId: number | null;
  layout: OverlayLayout;
  activeStyle: StyleId;
  pinnedStyles: StyleId[];
  aestheticMode: AestheticMode;
  audioColorScheme: AudioColorScheme;
  customPrimaryColor: string;
  customSecondaryColor: string;
  fontId: FontId;
  fontSize: number;
  overlayOpacity: number;
  beatReactive: boolean;
  preferredSessionId: string | null;
  globalOffsetMs: number;
  trackOffsets: Record<string, number>;
  fullScreenWorld: FullScreenWorldId;
  fullScreenLyricMode: FullScreenLyricMode;
  fullScreenBgPreset: FullScreenBgPreset;
  customBgMediaUrl: string | null;
  customBgMediaType: 'image' | 'video' | null;
  customBgDim: number;
  // Lumn-inspired Edge Ambient Lighting
  edgeGlowEnabled: boolean;
  edgeGlowAutoHide: boolean;
  edgeGlowLayerMode: EdgeLayerMode;
  edgeGlowMode: EdgeGlowMode;
  edgeGlowMusicSync: boolean;
  edgeGlowColorStyle: '1-color' | '2-color';
  edgeGlowThickness: number;
  edgeGlowIntensity: number;
  edgeGlowReactivity: number;
  // Movable Desktop Player Widget
  playerWidgetEnabled: boolean;
  playerWidgetStyle: PlayerWidgetStyle;
  playerWidgetLayerMode: EdgeLayerMode;
  playerWidgetPosition: { x: number; y: number } | null;
}

export interface StyleDefinition {
  id: StyleId;
  name: string;
  category: StyleCategory;
  description: string;
  supportsBeat: boolean;
}

export const STYLE_CATALOG: StyleDefinition[] = [
  {
    id: 'ship',
    name: 'Ship',
    category: 'kinetic',
    description: 'Words land one by one on an angled 3D lyric wall that drifts gently through space.',
    supportsBeat: true
  },
  {
    id: 'fisheye',
    name: 'Fisheye',
    category: 'kinetic',
    description: 'A tight 3-word sliding window magnified inside a glowing optical lens ring.',
    supportsBeat: true
  },
  {
    id: 'visual',
    name: 'Visual',
    category: 'kinetic',
    description: 'Floating album artwork stage paired with album-palette word-by-word typography.',
    supportsBeat: true
  },
  {
    id: 'fisheye-visual',
    name: 'Fisheye Visual',
    category: 'kinetic',
    description: 'Optical 3-word lens focus layered over a blurred ambient album cover aura.',
    supportsBeat: true
  },
  {
    id: 'codestyle',
    name: 'Codestyle',
    category: 'motion',
    description: 'Lyrics typed character-by-character like live code beneath a blinking red cursor.',
    supportsBeat: true
  },
  {
    id: 'codestyle-visual',
    name: 'Codestyle Visual',
    category: 'motion',
    description: 'Typewriter code-editor lyrics paired with an inline album cover and beat meter.',
    supportsBeat: true
  },
  {
    id: 'constellation',
    name: 'Constellation',
    category: 'motion',
    description: 'Each lyric line is traced out star by star as a glowing constellation over your desktop.',
    supportsBeat: true
  },
  {
    id: 'branches',
    name: 'Branches',
    category: 'motion',
    description: 'An organic spline grows across the screen while each word blooms as a glowing node.',
    supportsBeat: true
  },
  {
    id: 'web',
    name: 'Web',
    category: 'motion',
    description: 'Harmonic node-web strands rippling on system bass behind anchored lyric tokens.',
    supportsBeat: true
  },
  {
    id: 'native',
    name: 'Native Design',
    category: 'native',
    description: 'A modern message thread where each lyric arrives as a sleek conversational bubble.',
    supportsBeat: false
  },
  {
    id: 'notifications',
    name: 'Notifications',
    category: 'native',
    description: 'Crisp stacked desktop notification cards with artwork, track header, and live words.',
    supportsBeat: false
  }
];

export const EDGE_GLOW_MODES: { id: EdgeGlowMode; name: string; description: string }[] = [
  { id: 'perimeter-wave', name: 'Perimeter Wave', description: 'Flowing 4-lobe color waves gliding around all edges' },
  { id: 'aurora-sweep', name: 'Aurora Sweep', description: 'Luminous comet beam sweeping smoothly around the monitor bezel' },
  { id: 'beat-pulse', name: 'Beat Pulse', description: 'Full-frame rim that breathes and surges inward on kicks' },
  { id: 'corner-orbs', name: 'Corner Orbs', description: '4 corner spotlights reacting separately to bass, mid, high & beats' }
];

export const PLAYER_WIDGET_STYLES: { id: PlayerWidgetStyle; name: string; description: string }[] = [
  { id: 'glass-bar', name: 'Glass Bar', description: 'Sleek horizontal frosted card with cover art, progress & controls' },
  { id: 'vinyl-card', name: 'Vinyl Card', description: 'Compact square widget with spinning vinyl disc & overlay controls' },
  { id: 'minimal-pill', name: 'Minimal Pill', description: 'Ultra-compact floating pill with micro artwork & quick transport' },
  { id: 'album-stack', name: 'Album Stack', description: 'Tall high-res album art hero card with frosted bottom controls' }
];

export const FULLSCREEN_WORLDS: { id: FullScreenWorldId; name: string; subtitle: string }[] = [
  { id: 'lockscreen', name: 'Lock Screen', subtitle: 'Clean OS clock, corner cover & scrolling lyrics' },
  { id: 'aurora', name: 'Aurora', subtitle: 'Liquid album-color aura pulsing on every beat' },
  { id: 'vinyl', name: 'Vinyl Lounge', subtitle: 'Spinning cover turntable, tonearm & serif lyrics' },
  { id: 'poster', name: 'Editorial', subtitle: 'High-contrast Swiss typography & beat ring' }
];

export const FULLSCREEN_BG_PRESETS: { id: FullScreenBgPreset; name: string; previewGradient: string }[] = [
  { id: 'auto', name: 'Album Aura', previewGradient: 'linear-gradient(135deg, #6d28d9, #0ea5e9)' },
  { id: 'space', name: 'Deep Space', previewGradient: 'radial-gradient(circle at 30% 30%, #312e81, #03040a 75%)' },
  { id: 'aurora-waves', name: 'Aurora Waves', previewGradient: 'linear-gradient(135deg, #10b981, #3b82f6, #8b5cf6)' },
  { id: 'neon-dusk', name: 'Neon Dusk', previewGradient: 'linear-gradient(135deg, #ec4899, #f97316, #1e1b4b)' },
  { id: 'obsidian', name: 'Studio Obsidian', previewGradient: 'linear-gradient(160deg, #18181b, #09090b)' }
];

export const AUDIO_COLOR_SCHEMES: { id: AudioColorScheme; name: string; description: string; swatch: string }[] = [
  { id: 'prism', name: 'Prism Flow', description: 'Cycles full spectrum hues driven by song energy & beats', swatch: 'linear-gradient(135deg, #8b5cf6, #ec4899, #06b6d4)' },
  { id: 'beat-shift', name: 'Beat Jump', description: 'Snaps to a vibrant complementary hue on every kick', swatch: 'linear-gradient(135deg, #f43f5e, #fbbf24)' },
  { id: 'album-reactive', name: 'Album Pulse', description: 'Shifts dynamically around the current album cover colors', swatch: 'linear-gradient(135deg, #a78bfa, #38bdf8)' },
  { id: 'sunset-pulse', name: 'Neon Horizon', description: 'Sweeps between magenta, coral, violet, and cyan', swatch: 'linear-gradient(135deg, #ec4899, #f97316, #8b5cf6)' },
  { id: 'cyberpunk', name: 'Cyberpunk', description: 'Electric cyan, hot magenta, and ultraviolet pulses', swatch: 'linear-gradient(135deg, #00f5d4, #ff007f, #7b2cbf)' },
  { id: 'aurora-borealis', name: 'Aurora Borealis', description: 'Emerald green, arctic teal, and deep indigo waves', swatch: 'linear-gradient(135deg, #10b981, #06b6d4, #4f46e5)' },
  { id: 'ember-gold', name: 'Ember & Gold', description: 'Warm amber, crimson glow, and molten gold highlights', swatch: 'linear-gradient(135deg, #ef4444, #f59e0b, #fde047)' },
  { id: 'arctic-ice', name: 'Arctic Ice', description: 'Crisp glacier blue, cobalt, and frost white energy', swatch: 'linear-gradient(135deg, #38bdf8, #818cf8, #e0f2fe)' },
  { id: 'midnight-mono', name: 'Midnight Mono', description: 'Clean monochrome silver and pure white luminance', swatch: 'linear-gradient(135deg, #ffffff, #94a3b8)' }
];

export const FONT_OPTIONS: { id: FontId; label: string; cssFamily: string; sample: string }[] = [
  { id: 'inter', label: 'Inter', cssFamily: "'Inter', 'Segoe UI Variable', 'Segoe UI', sans-serif", sample: 'Clean Modern' },
  { id: 'space-grotesk', label: 'Space Grotesk', cssFamily: "'Space Grotesk', 'Segoe UI', sans-serif", sample: 'Geometric Tech' },
  { id: 'outfit', label: 'Outfit', cssFamily: "'Outfit', 'Segoe UI', sans-serif", sample: 'Soft Rounded' },
  { id: 'playfair', label: 'Playfair Display', cssFamily: "'Playfair Display', Georgia, serif", sample: 'Editorial Serif' },
  { id: 'fraunces', label: 'Fraunces', cssFamily: "'Fraunces', Georgia, serif", sample: 'Expressive Display' },
  { id: 'syne', label: 'Syne', cssFamily: "'Syne', 'Segoe UI', sans-serif", sample: 'Bold Avant-Garde' },
  { id: 'jetbrains-mono', label: 'JetBrains Mono', cssFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace", sample: 'Code & Terminal' }
];

export const DEFAULT_SETTINGS: AppSettings = {
  overlayVisible: true,
  overlayLayerMode: 'desktop',
  clickThrough: true,
  displayId: null,
  layout: 'bottom',
  activeStyle: 'ship',
  pinnedStyles: ['ship', 'fisheye', 'codestyle', 'constellation', 'native'],
  aestheticMode: 'album',
  audioColorScheme: 'prism',
  customPrimaryColor: '#8B5CF6',
  customSecondaryColor: '#38BDF8',
  fontId: 'space-grotesk',
  fontSize: 40,
  overlayOpacity: 0.94,
  beatReactive: true,
  preferredSessionId: null,
  globalOffsetMs: 0,
  trackOffsets: {},
  fullScreenWorld: 'lockscreen',
  fullScreenLyricMode: 'lines',
  fullScreenBgPreset: 'auto',
  customBgMediaUrl: null,
  customBgMediaType: null,
  customBgDim: 0.45,
  edgeGlowEnabled: true,
  edgeGlowAutoHide: true,
  edgeGlowLayerMode: 'always-on-top',
  edgeGlowMode: 'perimeter-wave',
  edgeGlowMusicSync: true,
  edgeGlowColorStyle: '2-color',
  edgeGlowThickness: 36,
  edgeGlowIntensity: 0.85,
  edgeGlowReactivity: 1.15,
  playerWidgetEnabled: true,
  playerWidgetStyle: 'glass-bar',
  playerWidgetLayerMode: 'desktop',
  playerWidgetPosition: null
};
