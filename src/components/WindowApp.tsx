import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Disc3,
  Eye,
  EyeOff,
  Home,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Lock,
  LockOpen,
  Maximize2,
  Minus,
  Monitor,
  Music,
  Palette,
  Pause,
  Pin,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Type,
  Upload,
  Video,
  Waves,
  X
} from 'lucide-react';
import {
  AUDIO_COLOR_SCHEMES,
  EDGE_GLOW_MODES,
  FONT_OPTIONS,
  FULLSCREEN_BG_PRESETS,
  FULLSCREEN_WORLDS,
  PLAYER_WIDGET_STYLES,
  STYLE_CATALOG,
  type AlbumPalette,
  type AppSettings,
  type AudioPulse,
  type EdgeGlowMode,
  type FullScreenLyricMode,
  type LyricsPayload,
  type LyricsSearchCandidate,
  type MediaState,
  type OverlayLayerMode,
  type OverlayLayout,
  type PlayerWidgetStyle,
  type StyleCategory,
  type StyleId
} from '../shared/types';
import { usePlaybackClock, useVerseFlowState } from '../hooks/useVerseFlowState';
import { DEMO_LYRICS, DEMO_MEDIA_BASE } from '../utils/demoTrack';
import { findActiveLyricState } from '../utils/playbackTime';
import { SceneRenderer } from './SceneRenderer';

type NavPage = 'dashboard' | 'styles' | 'fullscreen' | 'settings';
type SettingsSection = 'overlay' | 'widget' | 'edgelight' | 'colors' | 'typography' | 'diagnostics';

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface LiveStagePanelProps {
  settings: AppSettings;
  media: MediaState;
  rawMedia: MediaState;
  lyrics: LyricsPayload;
  rawLyrics: LyricsPayload;
  palette: AlbumPalette;
  audioRef: React.MutableRefObject<AudioPulse>;
  beatDecayRef: React.MutableRefObject<number>;
  isDemoActive: boolean;
  demoEnabled: boolean;
  onToggleDemo: () => void;
  onSelectStyle: (id: StyleId) => void;
  onAdjustTrackOffset: (trackKey: string, nextOffsetMs: number) => void;
}

const LiveStagePanel: React.FC<LiveStagePanelProps> = ({
  settings,
  media,
  rawMedia,
  lyrics,
  rawLyrics,
  palette,
  audioRef,
  beatDecayRef,
  isDemoActive,
  demoEnabled,
  onToggleDemo,
  onSelectStyle,
  onAdjustTrackOffset
}) => {
  const trackOffset = settings.trackOffsets[rawLyrics.trackKey] ?? 0;
  const totalOffset = (settings.globalOffsetMs ?? 0) + trackOffset;
  const { positionMs, beatBoost, lyricState } = usePlaybackClock(
    media,
    lyrics,
    totalOffset,
    isDemoActive,
    audioRef,
    beatDecayRef,
    true,
    36
  );

  const durationMs = Math.max(1, media.durationMs || 18500);
  const progressPct = Math.min(100, Math.max(0, (positionMs / durationMs) * 100));

  const handleTapSync = () => {
    if (isDemoActive || rawLyrics.status !== 'synced' || rawLyrics.lines.length === 0) return;
    const nearest = rawLyrics.lines.reduce((best, line) =>
      Math.abs(line.startMs - positionMs) < Math.abs(best.startMs - positionMs) ? line : best
    );
    const delta = nearest.startMs - positionMs;
    if (Math.abs(delta) < 5000) {
      onAdjustTrackOffset(rawLyrics.trackKey, trackOffset + delta);
    }
  };

  return (
    <section className="vf-live-stage">
      <div className="vf-stage-header">
        <div className="vf-stage-track">
          {media.artworkDataUrl ? (
            <img src={media.artworkDataUrl} alt="" className="vf-stage-art" />
          ) : (
            <div
              className="vf-stage-art vf-stage-art--fallback"
              style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
            >
              <Music size={16} />
            </div>
          )}
          <div className="vf-stage-track-info">
            <div className="vf-stage-song">{media.title || 'Nothing Playing'}</div>
            <div className="vf-stage-artist">
              {media.artist || 'Open Spotify, Apple Music, or browser'} · {formatTime(positionMs)} /{' '}
              {formatTime(durationMs)}
            </div>
          </div>

          <div className="vf-stage-transport">
            <button
              type="button"
              disabled={isDemoActive}
              onClick={() => void window.verseflow?.sendMediaCommand('prev')}
              title="Previous Track"
            >
              <SkipBack size={14} />
            </button>
            <button
              type="button"
              className="is-play"
              disabled={isDemoActive}
              onClick={() => void window.verseflow?.sendMediaCommand('toggle')}
              title="Play / Pause"
            >
              {rawMedia.playbackStatus === 'Playing' ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <button
              type="button"
              disabled={isDemoActive}
              onClick={() => void window.verseflow?.sendMediaCommand('next')}
              title="Next Track"
            >
              <SkipForward size={14} />
            </button>
          </div>
        </div>

        <div className="vf-stage-right">
          {!isDemoActive && rawLyrics.status === 'synced' && rawLyrics.trackKey && (
            <div className="vf-quick-sync">
              <button
                type="button"
                onClick={() => onAdjustTrackOffset(rawLyrics.trackKey, trackOffset - 250)}
                title="Lyrics appeared too early (-0.25s)"
              >
                -0.25s
              </button>
              <button
                type="button"
                onClick={handleTapSync}
                title="Click right when you hear the active line start"
              >
                Sync Now
              </button>
              <button
                type="button"
                onClick={() => onAdjustTrackOffset(rawLyrics.trackKey, trackOffset + 250)}
                title="Lyrics appeared too late (+0.25s)"
              >
                +0.25s
              </button>
            </div>
          )}

          <div className="vf-stage-pinned">
            {settings.pinnedStyles.map((pid) => {
              const def = STYLE_CATALOG.find((s) => s.id === pid);
              if (!def) return null;
              return (
                <button
                  key={pid}
                  type="button"
                  className={`vf-pin-pill ${settings.activeStyle === pid ? 'is-active' : ''}`}
                  onClick={() => onSelectStyle(pid)}
                >
                  {def.name}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={`vf-demo-pill ${demoEnabled ? 'is-on' : ''}`}
            onClick={onToggleDemo}
          >
            {demoEnabled ? 'Exit Demo' : 'Play Demo'}
          </button>
        </div>
      </div>

      <div className="vf-stage-progress-bar">
        <div style={{ width: `${progressPct}%`, background: palette.primary }} />
      </div>

      <div className="vf-stage-canvas">
        <SceneRenderer
          styleId={settings.activeStyle}
          fontId={settings.fontId}
          fontSize={Math.min(34, Math.round(settings.fontSize * 0.85))}
          opacity={1}
          palette={palette}
          media={media}
          lyrics={lyrics}
          lyricState={lyricState}
          audioRef={audioRef}
          beatBoost={beatBoost}
          beatReactive={settings.beatReactive}
        />
      </div>
    </section>
  );
};

export const WindowApp: React.FC = () => {
  const {
    settings,
    media,
    rawMedia,
    lyrics,
    rawLyrics,
    palette,
    audioAvailable,
    audioReason,
    bridgeConnected,
    displays,
    fullScreenOpen,
    audioRef,
    beatDecayRef,
    demoEnabled,
    setDemoEnabled,
    isDemoActive,
    updateSettings,
    setTrackOffset
  } = useVerseFlowState(true);

  const [page, setPage] = useState<NavPage>('dashboard');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('overlay');
  const [styleFilter, setStyleFilter] = useState<'all' | 'pinned' | StyleCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<LyricsSearchCandidate[]>([]);
  const [searching, setSearching] = useState(false);

  const staticThumbState = useMemo(() => findActiveLyricState(DEMO_LYRICS, 3950), []);
  const currentTrackOffset = settings.trackOffsets[rawLyrics.trackKey] ?? 0;

  const togglePin = (id: StyleId, e: React.MouseEvent) => {
    e.stopPropagation();
    const exists = settings.pinnedStyles.includes(id);
    const next = exists
      ? settings.pinnedStyles.filter((s) => s !== id)
      : [...settings.pinnedStyles, id];
    void updateSettings({ pinnedStyles: next });
  };

  const filteredStyles = STYLE_CATALOG.filter((st) => {
    if (styleFilter === 'pinned') return settings.pinnedStyles.includes(st.id);
    if (styleFilter === 'all') return true;
    return st.category === styleFilter;
  });

  const handleSearchLyrics = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim() || `${rawMedia.title} ${rawMedia.artist}`.trim();
    if (!q || !window.verseflow) return;
    setSearching(true);
    try {
      const results = await window.verseflow.searchLyrics(q);
      setSearchResults(results);
    } finally {
      setSearching(false);
    }
  };

  const handlePickCandidate = async (candidate: LyricsSearchCandidate) => {
    if (!window.verseflow || !rawLyrics.trackKey) return;
    await window.verseflow.selectLyricsCandidate(rawLyrics.trackKey, candidate);
    setSearchResults([]);
  };

  const openSettingsAt = (sec: SettingsSection) => {
    setSettingsSection(sec);
    setPage('settings');
  };

  const activeStyleName = STYLE_CATALOG.find((s) => s.id === settings.activeStyle)?.name ?? 'Ship';
  const activeEdgeModeName = EDGE_GLOW_MODES.find((m) => m.id === settings.edgeGlowMode)?.name ?? 'Perimeter Wave';
  const activeWidgetName = PLAYER_WIDGET_STYLES.find((w) => w.id === settings.playerWidgetStyle)?.name ?? 'Glass Bar';
  const activeWorldName = FULLSCREEN_WORLDS.find((w) => w.id === settings.fullScreenWorld)?.name ?? 'Lock Screen';
  const activeBgLabel =
    settings.fullScreenBgPreset === 'custom-video'
      ? 'My Video'
      : settings.fullScreenBgPreset === 'custom-image'
        ? 'My Photo'
        : FULLSCREEN_BG_PRESETS.find((b) => b.id === settings.fullScreenBgPreset)?.name ?? 'Album Aura';

  return (
    <div className="vf-window-shell">
      <header className="vf-titlebar">
        <div className="vf-titlebar-drag">
          <div
            className="vf-brand-orb"
            style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
          />
          <span className="vf-brand-name">verseflow</span>
        </div>

        <nav className="vf-top-tabs">
          <button
            type="button"
            className={page === 'dashboard' ? 'is-active' : ''}
            onClick={() => setPage('dashboard')}
          >
            <Home size={14} /> Dashboard
          </button>
          <button
            type="button"
            className={page === 'styles' ? 'is-active' : ''}
            onClick={() => setPage('styles')}
          >
            <Sparkles size={14} /> Styles
          </button>
          <button
            type="button"
            className={page === 'fullscreen' ? 'is-active' : ''}
            onClick={() => setPage('fullscreen')}
          >
            <Maximize2 size={14} /> Full Screen
          </button>
          <button
            type="button"
            className={page === 'settings' ? 'is-active' : ''}
            onClick={() => setPage('settings')}
          >
            <SettingsIcon size={14} /> Settings
          </button>
        </nav>

        <div className="vf-titlebar-actions">
          <button
            type="button"
            className={`vf-chip-btn ${settings.playerWidgetEnabled ? 'is-active' : ''}`}
            onClick={() => void updateSettings({ playerWidgetEnabled: !settings.playerWidgetEnabled })}
            title="Toggle Desktop Player Widget (Ctrl+Alt+P)"
          >
            <Disc3 size={13} />
            <span>Widget</span>
          </button>

          <button
            type="button"
            className={`vf-chip-btn ${settings.edgeGlowEnabled ? 'is-active' : ''}`}
            onClick={() => void updateSettings({ edgeGlowEnabled: !settings.edgeGlowEnabled })}
            title="Toggle Ambient Screen Edge Light (Ctrl+Alt+E)"
          >
            <Sun size={13} />
            <span>Edge</span>
          </button>

          <button
            type="button"
            className={`vf-chip-btn ${settings.overlayVisible ? 'is-active' : ''}`}
            onClick={() => void updateSettings({ overlayVisible: !settings.overlayVisible })}
            title="Toggle Lyrics Overlay (Ctrl+Alt+L)"
          >
            {settings.overlayVisible ? <Eye size={13} /> : <EyeOff size={13} />}
            <span>Lyrics</span>
          </button>

          <button
            type="button"
            className={`vf-chip-btn ${!settings.clickThrough ? 'is-warn' : ''}`}
            onClick={() => void updateSettings({ clickThrough: !settings.clickThrough })}
            title="Toggle Click-Through Lock (Ctrl+Alt+K)"
          >
            {settings.clickThrough ? <Lock size={13} /> : <LockOpen size={13} />}
          </button>

          <div className="vf-win-controls">
            <button type="button" onClick={() => void window.verseflow?.windowControl('minimize')} aria-label="Minimize">
              <Minus size={14} />
            </button>
            <button type="button" onClick={() => void window.verseflow?.windowControl('maximize')} aria-label="Maximize">
              <Square size={12} />
            </button>
            <button
              type="button"
              className="is-close"
              onClick={() => void window.verseflow?.windowControl('close')}
              aria-label="Hide to Tray"
              title="Hide to System Tray"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      </header>

      <main className="vf-main">
        {/* ======================== DASHBOARD PAGE (DEFAULT) ======================== */}
        {page === 'dashboard' && (
          <div className="vf-dashboard">
            <LiveStagePanel
              settings={settings}
              media={media}
              rawMedia={rawMedia}
              lyrics={lyrics}
              rawLyrics={rawLyrics}
              palette={palette}
              audioRef={audioRef}
              beatDecayRef={beatDecayRef}
              isDemoActive={isDemoActive}
              demoEnabled={demoEnabled}
              onToggleDemo={() => setDemoEnabled((v) => !v)}
              onSelectStyle={(id) => void updateSettings({ activeStyle: id })}
              onAdjustTrackOffset={(key, ms) => void setTrackOffset(key, ms)}
            />

            <section className="vf-dash-grid vf-dash-grid--4">
              {/* Card 1: Desktop Lyrics */}
              <div className="vf-dash-card">
                <div className="vf-dash-card-top">
                  <div className="vf-dash-icon">
                    <Sparkles size={17} />
                  </div>
                  <div className="vf-dash-title">
                    <h3>Desktop Lyrics</h3>
                    <span>Style: {activeStyleName}</span>
                  </div>
                  <button
                    type="button"
                    className={`vf-toggle-pill ${settings.overlayVisible ? 'is-on' : ''}`}
                    onClick={() => void updateSettings({ overlayVisible: !settings.overlayVisible })}
                  >
                    {settings.overlayVisible ? 'On' : 'Off'}
                  </button>
                </div>

                <label className="vf-field-label">Where lyrics appear</label>
                <div className="vf-segmented">
                  {(
                    [
                      ['desktop', 'Desktop'],
                      ['auto-hide', 'Auto-Hide'],
                      ['always-on-top', 'Over Apps']
                    ] as [OverlayLayerMode, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={settings.overlayLayerMode === val ? 'is-active' : ''}
                      onClick={() => void updateSettings({ overlayLayerMode: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="vf-dash-card-foot">
                  <button type="button" className="vf-link-btn" onClick={() => setPage('styles')}>
                    Browse Styles <ArrowRight size={13} />
                  </button>
                  <button
                    type="button"
                    className="vf-link-btn vf-link-btn--muted"
                    onClick={() => openSettingsAt('overlay')}
                  >
                    Settings
                  </button>
                </div>
              </div>

              {/* Card 2: Movable Desktop Player Widget */}
              <div className="vf-dash-card">
                <div className="vf-dash-card-top">
                  <div className="vf-dash-icon">
                    <Disc3 size={17} />
                  </div>
                  <div className="vf-dash-title">
                    <h3>Player Widget</h3>
                    <span>{activeWidgetName} · Drag on desktop</span>
                  </div>
                  <button
                    type="button"
                    className={`vf-toggle-pill ${settings.playerWidgetEnabled ? 'is-on' : ''}`}
                    onClick={() =>
                      void updateSettings({ playerWidgetEnabled: !settings.playerWidgetEnabled })
                    }
                  >
                    {settings.playerWidgetEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                <label className="vf-field-label">Widget Style</label>
                <div className="vf-segmented">
                  {PLAYER_WIDGET_STYLES.map((ws) => (
                    <button
                      key={ws.id}
                      type="button"
                      className={settings.playerWidgetStyle === ws.id ? 'is-active' : ''}
                      onClick={() => void updateSettings({ playerWidgetStyle: ws.id })}
                    >
                      {ws.name.split(' ')[0]}
                    </button>
                  ))}
                </div>

                <div className="vf-dash-card-foot">
                  <button
                    type="button"
                    className="vf-link-btn"
                    onClick={() => openSettingsAt('widget')}
                  >
                    Widget Options <ArrowRight size={13} />
                  </button>
                  <button
                    type="button"
                    className="vf-link-btn vf-link-btn--muted"
                    onClick={() => void updateSettings({ playerWidgetPosition: null })}
                  >
                    Reset Pos
                  </button>
                </div>
              </div>

              {/* Card 3: Lumn Edge Light */}
              <div className="vf-dash-card">
                <div className="vf-dash-card-top">
                  <div className="vf-dash-icon">
                    <Sun size={17} />
                  </div>
                  <div className="vf-dash-title">
                    <h3>Edge Light</h3>
                    <span>
                      {activeEdgeModeName} · {settings.edgeGlowAutoHide ? 'Auto-fade' : 'Always'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`vf-toggle-pill ${settings.edgeGlowEnabled ? 'is-on' : ''}`}
                    onClick={() => void updateSettings({ edgeGlowEnabled: !settings.edgeGlowEnabled })}
                  >
                    {settings.edgeGlowEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="vf-edge-mini-preview">
                  <div
                    className="vf-edge-preview-rim"
                    style={{
                      boxShadow: `inset 0 0 ${Math.round(settings.edgeGlowThickness * 0.55)}px ${palette.primary}, inset 0 0 ${Math.round(settings.edgeGlowThickness * 0.3)}px ${
                        settings.edgeGlowColorStyle === '2-color' ? palette.secondary : palette.primary
                      }`,
                      opacity: settings.edgeGlowEnabled ? settings.edgeGlowIntensity : 0.16
                    }}
                  >
                    <span>
                      {settings.edgeGlowEnabled
                        ? `Reactivity ${settings.edgeGlowReactivity.toFixed(1)}×`
                        : 'Edge Light off'}
                    </span>
                  </div>
                </div>

                <div className="vf-dash-card-foot">
                  <button
                    type="button"
                    className="vf-link-btn"
                    onClick={() => openSettingsAt('edgelight')}
                  >
                    Modes & Sensitivity <ArrowRight size={13} />
                  </button>
                </div>
              </div>

              {/* Card 4: Full-Screen Mode */}
              <div className="vf-dash-card">
                <div className="vf-dash-card-top">
                  <div className="vf-dash-icon">
                    <Maximize2 size={17} />
                  </div>
                  <div className="vf-dash-title">
                    <h3>Full-Screen Mode</h3>
                    <span>
                      {activeWorldName} · {activeBgLabel}
                    </span>
                  </div>
                </div>

                <p className="vf-muted-note">
                  High-res album art, masked scrolling lyrics, and custom photo/video backgrounds.
                </p>

                <button
                  type="button"
                  className="vf-primary-btn"
                  onClick={() => void window.verseflow?.toggleFullScreen(true)}
                >
                  <Maximize2 size={14} /> Launch Full Screen
                </button>

                <div className="vf-dash-card-foot">
                  <button type="button" className="vf-link-btn" onClick={() => setPage('fullscreen')}>
                    Worlds & Backgrounds <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            </section>

            {/* Compact System Health Strip */}
            <section className="vf-dash-status-strip">
              <div className="vf-status-pills">
                <span className={`vf-status-chip ${bridgeConnected ? 'is-ok' : 'is-err'}`}>
                  {bridgeConnected ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
                  SMTC: {rawMedia.activeSessionId || (bridgeConnected ? 'Ready' : 'Offline')}
                </span>
                <span className={`vf-status-chip ${audioAvailable ? 'is-ok' : 'is-warn'}`}>
                  <Waves size={13} />
                  WASAPI Audio: {audioAvailable ? 'Live Beat Engine' : 'Idle'}
                </span>
                <span className={`vf-status-chip ${rawLyrics.status === 'synced' ? 'is-ok' : ''}`}>
                  <Music size={13} />
                  Lyrics: {rawLyrics.status === 'synced' ? `${rawLyrics.lines.length} lines (${rawLyrics.source})` : rawLyrics.status}
                </span>
                <span className="vf-status-chip">
                  <Palette size={13} />
                  Colors: {settings.aestheticMode === 'audio-sync' ? settings.audioColorScheme : settings.aestheticMode === 'album' ? 'Album Art' : 'Custom'}
                </span>
              </div>
              <button
                type="button"
                className="vf-link-btn vf-link-btn--muted"
                onClick={() => openSettingsAt('diagnostics')}
              >
                Sync & Diagnostics <ArrowRight size={13} />
              </button>
            </section>
          </div>
        )}

        {/* ======================== STYLES PAGE ======================== */}
        {page === 'styles' && (
          <div className="vf-stack-page">
            <LiveStagePanel
              settings={settings}
              media={media}
              rawMedia={rawMedia}
              lyrics={lyrics}
              rawLyrics={rawLyrics}
              palette={palette}
              audioRef={audioRef}
              beatDecayRef={beatDecayRef}
              isDemoActive={isDemoActive}
              demoEnabled={demoEnabled}
              onToggleDemo={() => setDemoEnabled((v) => !v)}
              onSelectStyle={(id) => void updateSettings({ activeStyle: id })}
              onAdjustTrackOffset={(key, ms) => void setTrackOffset(key, ms)}
            />

            <section className="vf-panel">
              <div className="vf-panel-head">
                <div>
                  <h2>Style Browser</h2>
                  <p>All styles render transparently over your desktop without dark boxes.</p>
                </div>
                <div className="vf-filter-pills">
                  {(
                    [
                      ['all', `All (${STYLE_CATALOG.length})`],
                      ['pinned', `Pinned (${settings.pinnedStyles.length})`],
                      ['kinetic', 'Kinetic Type'],
                      ['motion', 'Motion Scenes'],
                      ['native', 'Native Design']
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={styleFilter === key ? 'is-active' : ''}
                      onClick={() => setStyleFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="vf-style-grid">
                {filteredStyles.map((st) => {
                  const active = settings.activeStyle === st.id;
                  const pinned = settings.pinnedStyles.includes(st.id);
                  return (
                    <div
                      key={st.id}
                      role="button"
                      tabIndex={0}
                      className={`vf-style-card ${active ? 'is-active' : ''}`}
                      style={active ? { borderColor: palette.primary } : undefined}
                      onClick={() => void updateSettings({ activeStyle: st.id })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          void updateSettings({ activeStyle: st.id });
                        }
                      }}
                    >
                      <div className="vf-style-preview">
                        <SceneRenderer
                          styleId={st.id}
                          fontId={settings.fontId}
                          fontSize={32}
                          opacity={1}
                          palette={palette}
                          media={DEMO_MEDIA_BASE}
                          lyrics={DEMO_LYRICS}
                          lyricState={staticThumbState}
                          audioRef={audioRef}
                          beatBoost={0.22}
                          beatReactive={false}
                          compact
                        />
                      </div>

                      <div className="vf-style-meta">
                        <div className="vf-style-title-row">
                          <span className="vf-style-name">{st.name}</span>
                          <div className="vf-style-badges">
                            <span className="vf-cat-badge">{st.category}</span>
                            <button
                              type="button"
                              className={`vf-pin-btn ${pinned ? 'is-pinned' : ''}`}
                              onClick={(e) => togglePin(st.id, e)}
                              title={pinned ? 'Unpin style' : 'Pin style'}
                            >
                              <Pin size={13} />
                            </button>
                          </div>
                        </div>
                        <p className="vf-style-desc">{st.description}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ======================== FULL SCREEN STUDIO PAGE ======================== */}
        {page === 'fullscreen' && (
          <div className="vf-stack-page">
            <div className="vf-panel-head">
              <div>
                <h2>Full-Screen Visualizer</h2>
                <p>Choose your fullscreen layout, background preset, or upload your own photo/video.</p>
              </div>
              <button
                type="button"
                className="vf-primary-btn"
                onClick={() => void window.verseflow?.toggleFullScreen(true)}
              >
                <Maximize2 size={14} /> Enter Full Screen (Ctrl+Alt+F)
              </button>
            </div>

            <div className="vf-customize-grid">
              <div className="vf-setting-card">
                <div className="vf-setting-title">
                  <Layers size={16} />
                  <span>Full-Screen Worlds</span>
                </div>
                <div className="vf-option-list">
                  {FULLSCREEN_WORLDS.map((w, idx) => (
                    <button
                      key={w.id}
                      type="button"
                      className={`vf-choice-btn ${settings.fullScreenWorld === w.id ? 'is-active' : ''}`}
                      onClick={() => void updateSettings({ fullScreenWorld: w.id })}
                    >
                      <strong>
                        {idx + 1}. {w.name}
                      </strong>{' '}
                      — <span className="vf-muted-inline">{w.subtitle}</span>
                    </button>
                  ))}
                </div>

                <label className="vf-field-label">Lyric Display Mode (Key L)</label>
                <div className="vf-segmented">
                  {(
                    [
                      ['lines', 'Scrolling Lines'],
                      ['word', 'Single Big Word'],
                      ['off', 'Hidden']
                    ] as [FullScreenLyricMode, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={settings.fullScreenLyricMode === val ? 'is-active' : ''}
                      onClick={() => void updateSettings({ fullScreenLyricMode: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="vf-setting-card">
                <div className="vf-setting-title">
                  <ImageIcon size={16} />
                  <span>Backgrounds & Custom Media (Key B)</span>
                </div>

                <div className="vf-fs-preset-grid">
                  {FULLSCREEN_BG_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`vf-fs-preset-btn ${
                        settings.fullScreenBgPreset === p.id ? 'is-active' : ''
                      }`}
                      onClick={() => void updateSettings({ fullScreenBgPreset: p.id })}
                    >
                      <span className="vf-fs-preset-swatch" style={{ background: p.previewGradient }} />
                      <span>{p.name}</span>
                    </button>
                  ))}

                  {settings.customBgMediaUrl && (
                    <button
                      type="button"
                      className={`vf-fs-preset-btn ${
                        settings.fullScreenBgPreset === 'custom-image' ||
                        settings.fullScreenBgPreset === 'custom-video'
                          ? 'is-active'
                          : ''
                      }`}
                      onClick={() =>
                        void updateSettings({
                          fullScreenBgPreset:
                            settings.customBgMediaType === 'video' ? 'custom-video' : 'custom-image'
                        })
                      }
                    >
                      <span className="vf-fs-preset-swatch vf-fs-preset-swatch--custom">
                        {settings.customBgMediaType === 'video' ? <Video size={14} /> : <ImageIcon size={14} />}
                      </span>
                      <span>My {settings.customBgMediaType === 'video' ? 'Video' : 'Photo'}</span>
                    </button>
                  )}
                </div>

                <div className="vf-fs-bg-pop-actions">
                  <button
                    type="button"
                    className="vf-fs-upload-btn"
                    onClick={() => void window.verseflow?.pickBackgroundMedia()}
                  >
                    <Upload size={14} /> Upload Photo or Video…
                  </button>

                  <label className="vf-fs-dim-slider">
                    <span>Dim ({Math.round(settings.customBgDim * 100)}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={0.85}
                      step={0.05}
                      value={settings.customBgDim}
                      onChange={(e) =>
                        void updateSettings({ customBgDim: parseFloat(e.target.value) })
                      }
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ======================== DEDICATED SETTINGS PAGE ======================== */}
        {page === 'settings' && (
          <div className="vf-settings-shell">
            <aside className="vf-settings-nav">
              {(
                [
                  ['overlay', 'Overlay & Layering', Monitor],
                  ['widget', 'Player Widget', Disc3],
                  ['edgelight', 'Edge Light (Lumn)', Sun],
                  ['colors', 'Color Engine', Palette],
                  ['typography', 'Typography', Type],
                  ['diagnostics', 'Sync & Diagnostics', Activity]
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  className={settingsSection === id ? 'is-active' : ''}
                  onClick={() => setSettingsSection(id)}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </button>
              ))}
            </aside>

            <div className="vf-settings-content">
              {settingsSection === 'overlay' && (
                <div className="vf-setting-card">
                  <div className="vf-setting-title">
                    <Monitor size={16} />
                    <span>Overlay & Desktop Layering</span>
                  </div>

                  <label className="vf-switch-row">
                    <span>Show Desktop Lyrics Overlay (Ctrl+Alt+L)</span>
                    <input
                      type="checkbox"
                      checked={settings.overlayVisible}
                      onChange={(e) => void updateSettings({ overlayVisible: e.target.checked })}
                    />
                  </label>

                  <label className="vf-switch-row">
                    <span>Click-Through Lock (Ctrl+Alt+K)</span>
                    <input
                      type="checkbox"
                      checked={settings.clickThrough}
                      onChange={(e) => void updateSettings({ clickThrough: e.target.checked })}
                    />
                  </label>

                  <label className="vf-field-label">Window Layering Behavior</label>
                  <div className="vf-option-list">
                    {(
                      [
                        ['desktop', 'Desktop Only (Behind Apps)', 'Keeps lyrics on your desktop behind open Chrome/editor windows'],
                        ['auto-hide', 'Auto-Hide Behind Active Apps', 'Hides automatically when any app maximizes or covers the monitor'],
                        ['always-on-top', 'Always on Top (Over All Apps)', 'Floats above every window like a karaoke bar']
                      ] as [OverlayLayerMode, string, string][]
                    ).map(([val, title, desc]) => (
                      <button
                        key={val}
                        type="button"
                        className={`vf-choice-btn ${settings.overlayLayerMode === val ? 'is-active' : ''}`}
                        onClick={() => void updateSettings({ overlayLayerMode: val })}
                      >
                        <strong>{title}</strong>
                        <div className="vf-muted-inline">{desc}</div>
                      </button>
                    ))}
                  </div>

                  <label className="vf-field-label">Monitor</label>
                  <div className="vf-option-list">
                    {displays.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        className={`vf-choice-btn ${
                          (settings.displayId ?? displays.find((x) => x.isPrimary)?.id) === d.id
                            ? 'is-active'
                            : ''
                        }`}
                        onClick={() => void updateSettings({ displayId: d.id })}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>

                  <label className="vf-field-label">Overlay Region</label>
                  <div className="vf-segmented">
                    {(
                      [
                        ['bottom', 'Bottom'],
                        ['floating', 'Floating'],
                        ['top', 'Top'],
                        ['fullscreen', 'Center']
                      ] as [OverlayLayout, string][]
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={settings.layout === val ? 'is-active' : ''}
                        onClick={() => void updateSettings({ layout: val })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <label className="vf-field-label">
                    Overlay Opacity ({Math.round(settings.overlayOpacity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0.35}
                    max={1}
                    step={0.05}
                    value={settings.overlayOpacity}
                    onChange={(e) =>
                      void updateSettings({ overlayOpacity: parseFloat(e.target.value) })
                    }
                  />
                </div>
              )}

              {settingsSection === 'widget' && (
                <div className="vf-setting-card">
                  <div className="vf-setting-title">
                    <Disc3 size={16} />
                    <span>Movable Desktop Player Widget</span>
                  </div>

                  <label className="vf-switch-row">
                    <span>Show Desktop Player Widget (Ctrl+Alt+P)</span>
                    <input
                      type="checkbox"
                      checked={settings.playerWidgetEnabled}
                      onChange={(e) =>
                        void updateSettings({ playerWidgetEnabled: e.target.checked })
                      }
                    />
                  </label>

                  <label className="vf-field-label">Widget Layering</label>
                  <div className="vf-segmented">
                    <button
                      type="button"
                      className={settings.playerWidgetLayerMode === 'desktop' ? 'is-active' : ''}
                      onClick={() => void updateSettings({ playerWidgetLayerMode: 'desktop' })}
                    >
                      Desktop Only (Behind Apps)
                    </button>
                    <button
                      type="button"
                      className={
                        settings.playerWidgetLayerMode === 'always-on-top' ? 'is-active' : ''
                      }
                      onClick={() =>
                        void updateSettings({ playerWidgetLayerMode: 'always-on-top' })
                      }
                    >
                      Always on Top
                    </button>
                  </div>

                  <label className="vf-field-label">Widget Style</label>
                  <div className="vf-option-list">
                    {PLAYER_WIDGET_STYLES.map((ws) => (
                      <button
                        key={ws.id}
                        type="button"
                        className={`vf-choice-btn ${
                          settings.playerWidgetStyle === ws.id ? 'is-active' : ''
                        }`}
                        onClick={() =>
                          void updateSettings({ playerWidgetStyle: ws.id as PlayerWidgetStyle })
                        }
                      >
                        <strong>{ws.name}</strong>
                        <div className="vf-muted-inline">{ws.description}</div>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="vf-fs-upload-btn"
                    onClick={() => void updateSettings({ playerWidgetPosition: null })}
                  >
                    <RotateCcw size={14} /> Reset Widget Position to Corner
                  </button>
                </div>
              )}

              {settingsSection === 'edgelight' && (
                <div className="vf-setting-card">
                  <div className="vf-setting-title">
                    <Sun size={16} />
                    <span>Ambient Screen Edge Lighting (Lumn)</span>
                  </div>

                  <label className="vf-switch-row">
                    <span>Enable Screen Edge Lighting (Ctrl+Alt+E)</span>
                    <input
                      type="checkbox"
                      checked={settings.edgeGlowEnabled}
                      onChange={(e) => void updateSettings({ edgeGlowEnabled: e.target.checked })}
                    />
                  </label>

                  <label className="vf-switch-row">
                    <span>Fade Out After ~2.5s When Music Pauses</span>
                    <input
                      type="checkbox"
                      checked={settings.edgeGlowAutoHide}
                      onChange={(e) => void updateSettings({ edgeGlowAutoHide: e.target.checked })}
                    />
                  </label>

                  <label className="vf-switch-row">
                    <span>React & Flow with Music Beats</span>
                    <input
                      type="checkbox"
                      checked={settings.edgeGlowMusicSync}
                      onChange={(e) => void updateSettings({ edgeGlowMusicSync: e.target.checked })}
                    />
                  </label>

                  <label className="vf-field-label">Edge Light Mode</label>
                  <div className="vf-option-list">
                    {EDGE_GLOW_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`vf-choice-btn ${settings.edgeGlowMode === m.id ? 'is-active' : ''}`}
                        onClick={() => void updateSettings({ edgeGlowMode: m.id as EdgeGlowMode })}
                      >
                        <strong>{m.name}</strong>
                        <div className="vf-muted-inline">{m.description}</div>
                      </button>
                    ))}
                  </div>

                  <label className="vf-field-label">Edge Light Layering</label>
                  <div className="vf-segmented">
                    <button
                      type="button"
                      className={settings.edgeGlowLayerMode === 'always-on-top' ? 'is-active' : ''}
                      onClick={() => void updateSettings({ edgeGlowLayerMode: 'always-on-top' })}
                    >
                      Rim Over Apps
                    </button>
                    <button
                      type="button"
                      className={settings.edgeGlowLayerMode === 'desktop' ? 'is-active' : ''}
                      onClick={() => void updateSettings({ edgeGlowLayerMode: 'desktop' })}
                    >
                      Desktop Only
                    </button>
                  </div>

                  <label className="vf-field-label">Gradient Style</label>
                  <div className="vf-segmented">
                    <button
                      type="button"
                      className={settings.edgeGlowColorStyle === '1-color' ? 'is-active' : ''}
                      onClick={() => void updateSettings({ edgeGlowColorStyle: '1-color' })}
                    >
                      1-Color Rim
                    </button>
                    <button
                      type="button"
                      className={settings.edgeGlowColorStyle === '2-color' ? 'is-active' : ''}
                      onClick={() => void updateSettings({ edgeGlowColorStyle: '2-color' })}
                    >
                      2-Color Flowing
                    </button>
                  </div>

                  <label className="vf-field-label">
                    Light Visibility — How much light shows ({Math.round(settings.edgeGlowIntensity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={settings.edgeGlowIntensity}
                    onChange={(e) =>
                      void updateSettings({ edgeGlowIntensity: parseFloat(e.target.value) })
                    }
                  />

                  <label className="vf-field-label">
                    Beat Reactivity — How strongly it reacts to beats ({settings.edgeGlowReactivity.toFixed(1)}×)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={2.2}
                    step={0.1}
                    value={settings.edgeGlowReactivity}
                    onChange={(e) =>
                      void updateSettings({ edgeGlowReactivity: parseFloat(e.target.value) })
                    }
                  />

                  <label className="vf-field-label">
                    Rim Thickness ({settings.edgeGlowThickness}px)
                  </label>
                  <input
                    type="range"
                    min={12}
                    max={96}
                    step={2}
                    value={settings.edgeGlowThickness}
                    onChange={(e) =>
                      void updateSettings({ edgeGlowThickness: parseInt(e.target.value, 10) })
                    }
                  />
                </div>
              )}

              {settingsSection === 'colors' && (
                <div className="vf-setting-card">
                  <div className="vf-setting-title">
                    <Palette size={16} />
                    <span>Color Engine & Beat Reactivity</span>
                  </div>

                  <label className="vf-field-label">Palette Source</label>
                  <div className="vf-segmented">
                    <button
                      type="button"
                      className={settings.aestheticMode === 'album' ? 'is-active' : ''}
                      onClick={() => void updateSettings({ aestheticMode: 'album' })}
                    >
                      Album Artwork
                    </button>
                    <button
                      type="button"
                      className={settings.aestheticMode === 'audio-sync' ? 'is-active' : ''}
                      onClick={() => void updateSettings({ aestheticMode: 'audio-sync' })}
                    >
                      Audio Sync
                    </button>
                    <button
                      type="button"
                      className={settings.aestheticMode === 'custom' ? 'is-active' : ''}
                      onClick={() => void updateSettings({ aestheticMode: 'custom' })}
                    >
                      Custom
                    </button>
                  </div>

                  {settings.aestheticMode === 'audio-sync' && (
                    <div className="vf-scheme-grid">
                      {AUDIO_COLOR_SCHEMES.map((sch) => (
                        <button
                          key={sch.id}
                          type="button"
                          className={`vf-scheme-card ${
                            settings.audioColorScheme === sch.id ? 'is-active' : ''
                          }`}
                          onClick={() => void updateSettings({ audioColorScheme: sch.id })}
                        >
                          <span className="vf-scheme-swatch" style={{ background: sch.swatch }} />
                          <div>
                            <strong>{sch.name}</strong>
                            <span>{sch.description}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {settings.aestheticMode === 'custom' && (
                    <div className="vf-color-row">
                      <label>
                        Primary
                        <input
                          type="color"
                          value={settings.customPrimaryColor}
                          onChange={(e) =>
                            void updateSettings({ customPrimaryColor: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Secondary
                        <input
                          type="color"
                          value={settings.customSecondaryColor}
                          onChange={(e) =>
                            void updateSettings({ customSecondaryColor: e.target.value })
                          }
                        />
                      </label>
                    </div>
                  )}

                  <label className="vf-switch-row">
                    <span>
                      <Waves size={15} /> WASAPI Beat Reactivity for Lyric Scenes
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.beatReactive}
                      onChange={(e) => void updateSettings({ beatReactive: e.target.checked })}
                    />
                  </label>
                </div>
              )}

              {settingsSection === 'typography' && (
                <div className="vf-setting-card">
                  <div className="vf-setting-title">
                    <Type size={16} />
                    <span>Typography & Scale</span>
                  </div>

                  <label className="vf-field-label">Font Size ({settings.fontSize}px)</label>
                  <input
                    type="range"
                    min={24}
                    max={72}
                    step={2}
                    value={settings.fontSize}
                    onChange={(e) =>
                      void updateSettings({ fontSize: parseInt(e.target.value, 10) })
                    }
                  />

                  <div className="vf-font-grid">
                    {FONT_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`vf-font-card ${settings.fontId === f.id ? 'is-active' : ''}`}
                        style={{ fontFamily: f.cssFamily }}
                        onClick={() => void updateSettings({ fontId: f.id })}
                      >
                        <span className="vf-font-label">{f.label}</span>
                        <span className="vf-font-sample">{f.sample}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {settingsSection === 'diagnostics' && (
                <div className="vf-diagnostics-stack">
                  <div className="vf-setting-card">
                    <div className="vf-setting-title">
                      <Activity size={16} />
                      <span>Player Status & Sessions</span>
                    </div>

                    <ul className="vf-checklist">
                      <li className={bridgeConnected ? 'is-ok' : 'is-err'}>
                        {bridgeConnected ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                        <div>
                          <strong>Windows Media Bridge (SMTC)</strong>
                          <span>
                            {bridgeConnected ? 'Connected to Windows media sessions' : 'Bridge offline'}
                          </span>
                        </div>
                      </li>
                      <li className={rawMedia.activeSessionId ? 'is-ok' : 'is-warn'}>
                        {rawMedia.activeSessionId ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                        <div>
                          <strong>Active Player Session</strong>
                          <span>
                            {rawMedia.activeSessionId
                              ? `${rawMedia.activeSessionId} (${rawMedia.playbackStatus})`
                              : 'No active player detected yet'}
                          </span>
                        </div>
                      </li>
                      <li className={audioAvailable ? 'is-ok' : 'is-warn'}>
                        {audioAvailable ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                        <div>
                          <strong>WASAPI System Audio Loopback</strong>
                          <span>
                            {audioAvailable
                              ? 'Adaptive peak-normalized beat & frequency stream active'
                              : audioReason || 'Waiting for audio output device'}
                          </span>
                        </div>
                      </li>
                      <li className={rawLyrics.status === 'synced' ? 'is-ok' : 'is-warn'}>
                        {rawLyrics.status === 'synced' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                        <div>
                          <strong>Lyrics Sync Engine</strong>
                          <span>
                            {rawLyrics.status === 'synced'
                              ? `${rawLyrics.lines.length} synced lines (${rawLyrics.source})`
                              : `Status: ${rawLyrics.status}`}
                          </span>
                        </div>
                      </li>
                    </ul>

                    {rawMedia.sessions.length > 0 && (
                      <>
                        <label className="vf-field-label">Switch Windows Media Session</label>
                        <div className="vf-option-list">
                          <button
                            type="button"
                            className={`vf-choice-btn ${!settings.preferredSessionId ? 'is-active' : ''}`}
                            onClick={() => void window.verseflow?.selectSession(null)}
                          >
                            Auto (Follow Windows Active Player)
                          </button>
                          {rawMedia.sessions.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              className={`vf-choice-btn ${
                                settings.preferredSessionId === s.id ? 'is-active' : ''
                              }`}
                              onClick={() => void window.verseflow?.selectSession(s.id)}
                            >
                              {s.id} · {s.status}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="vf-setting-card">
                    <div className="vf-setting-title">
                      <Sliders size={16} />
                      <span>Global Calibration, Track Nudge & Manual Lyrics</span>
                    </div>

                    <label className="vf-field-label">
                      Global Audio Latency Offset ({settings.globalOffsetMs >= 0 ? '+' : ''}
                      {settings.globalOffsetMs} ms) — useful for Bluetooth headphones
                    </label>
                    <input
                      type="range"
                      min={-1500}
                      max={1500}
                      step={50}
                      value={settings.globalOffsetMs}
                      onChange={(e) =>
                        void updateSettings({ globalOffsetMs: parseInt(e.target.value, 10) })
                      }
                    />

                    <label className="vf-field-label">
                      Per-Song Timing Offset ({currentTrackOffset >= 0 ? '+' : ''}
                      {currentTrackOffset} ms)
                    </label>
                    <div className="vf-nudge-row">
                      {[-500, -200, 0, 200, 500].map((delta) => (
                        <button
                          key={delta}
                          type="button"
                          disabled={!rawLyrics.trackKey}
                          onClick={() =>
                            void setTrackOffset(
                              rawLyrics.trackKey,
                              delta === 0 ? 0 : currentTrackOffset + delta
                            )
                          }
                        >
                          {delta === 0 ? 'Reset' : `${delta > 0 ? '+' : ''}${delta}ms`}
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={-5000}
                      max={5000}
                      step={50}
                      disabled={!rawLyrics.trackKey}
                      value={currentTrackOffset}
                      onChange={(e) =>
                        void setTrackOffset(rawLyrics.trackKey, parseInt(e.target.value, 10))
                      }
                    />

                    <form onSubmit={handleSearchLyrics} className="vf-search-form">
                      <input
                        type="text"
                        placeholder={
                          rawMedia.title
                            ? `${rawMedia.title} ${rawMedia.artist}`
                            : 'Search LRCLIB manually…'
                        }
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                      <button type="submit" disabled={searching}>
                        <Search size={14} />
                        <span>{searching ? 'Searching…' : 'Search'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void window.verseflow?.refreshLyrics()}
                        title="Force Re-fetch Lyrics"
                      >
                        <RefreshCw size={14} />
                      </button>
                    </form>

                    {searchResults.length > 0 && (
                      <div className="vf-search-results">
                        {searchResults.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className="vf-result-row"
                            onClick={() => void handlePickCandidate(c)}
                          >
                            <div>
                              <strong>{c.trackName}</strong> — {c.artistName}
                            </div>
                            <span className="vf-result-tag">
                              {c.hasSynced ? 'Synced' : c.instrumental ? 'Instrumental' : 'Plain'} ·{' '}
                              {Math.round(c.duration)}s
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="vf-setting-card">
                    <div className="vf-setting-title">
                      <Keyboard size={16} />
                      <span>Global Keyboard Shortcuts</span>
                    </div>
                    <div className="vf-shortcuts-list">
                      <div><kbd>Ctrl + Alt + W</kbd><span>Show / hide VerseFlow window</span></div>
                      <div><kbd>Ctrl + Alt + F</kbd><span>Enter / exit Full-Screen mode</span></div>
                      <div><kbd>Ctrl + Alt + L</kbd><span>Show / hide desktop lyrics overlay</span></div>
                      <div><kbd>Ctrl + Alt + P</kbd><span>Show / hide movable desktop player widget</span></div>
                      <div><kbd>Ctrl + Alt + E</kbd><span>Toggle ambient screen edge light</span></div>
                      <div><kbd>Ctrl + Alt + K</kbd><span>Lock / unlock click-through</span></div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
