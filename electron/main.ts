import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { pathToFileURL } from 'url';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  protocol,
  screen,
  Tray
} from 'electron';
import { LyricsFetcher, buildTrackKey } from './lyricsFetcher';
import { SettingsStore } from './settingsStore';
import type {
  AppSettings,
  AudioPulse,
  DisplayOption,
  LyricsPayload,
  LyricsSearchCandidate,
  MediaState
} from '../src/shared/types';

// Prevent VerseFlow's Chromium renderer from registering itself in Windows SMTC
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'verseflow-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  }
]);

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let edgeWindow: BrowserWindow | null = null;
let playerWidgetWindow: BrowserWindow | null = null;
let fullScreenWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let bridgeProc: ChildProcessWithoutNullStreams | null = null;
let isQuitting = false;

let settingsStore: SettingsStore;
let lyricsFetcher: LyricsFetcher;

let currentMedia: MediaState = {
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

let currentLyrics: LyricsPayload = {
  status: 'idle',
  trackKey: '',
  lines: [],
  hasWordTimestamps: false
};

let cachedTrackArtworkKey = '';
let cachedTrackArtworkUrl: string | null = null;
let cachedDisplays: DisplayOption[] = [];
let audioAvailable = false;
let audioReason: string | undefined;
let bridgeConnected = false;
let desktopCovered = false;
let activeFetchToken = 0;

function readHwndNumber(win: BrowserWindow | null): number {
  if (!win || win.isDestroyed()) return 0;
  try {
    const buf = win.getNativeWindowHandle();
    if (buf.length >= 8) return Number(buf.readBigUInt64LE(0));
    if (buf.length >= 4) return buf.readUInt32LE(0);
  } catch {
    // Ignore native handle error
  }
  return 0;
}

function syncDesktopBottomWindows(): void {
  const settings = settingsStore.get();
  const hwnds: number[] = [];

  if (settings.overlayLayerMode === 'desktop' && settings.overlayVisible && !isFullScreenOpen()) {
    const h = readHwndNumber(overlayWindow);
    if (h) hwnds.push(h);
  }
  if (settings.edgeGlowLayerMode === 'desktop' && settings.edgeGlowEnabled && !isFullScreenOpen()) {
    const h = readHwndNumber(edgeWindow);
    if (h) hwnds.push(h);
  }
  if (settings.playerWidgetLayerMode === 'desktop' && settings.playerWidgetEnabled && !isFullScreenOpen()) {
    const h = readHwndNumber(playerWidgetWindow);
    if (h) hwnds.push(h);
  }

  sendBridgeCommand({ cmd: 'setDesktopBottomHwnds', hwnds });
}

function getRendererUrl(hashRoute: string): string {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    return `${devUrl.replace(/\/$/, '')}/#${hashRoute}`;
  }
  const indexPath = path.resolve(__dirname, '../../dist/index.html');
  return `file://${indexPath}#${hashRoute}`;
}

function getBackgroundsDir(): string {
  return path.join(app.getPath('userData'), 'backgrounds');
}

function isBrowserSession(sessionId?: string | null): boolean {
  return /chrome|msedge|brave|firefox|opera|vivaldi/i.test(sessionId || '');
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.resolve(__dirname, '../../build/icon.png'),
    path.resolve(app.getAppPath(), 'build/icon.png')
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function refreshDisplaysList(): DisplayOption[] {
  const primaryId = screen.getPrimaryDisplay().id;
  cachedDisplays = screen.getAllDisplays().map((d, idx) => ({
    id: d.id,
    label:
      d.id === primaryId
        ? `Display ${idx + 1} (Primary · ${d.size.width}×${d.size.height})`
        : `Display ${idx + 1} (${d.size.width}×${d.size.height})`,
    bounds: d.bounds,
    workArea: d.workArea,
    isPrimary: d.id === primaryId
  }));
  return cachedDisplays;
}

function isFullScreenOpen(): boolean {
  return Boolean(fullScreenWindow && !fullScreenWindow.isDestroyed());
}

function buildSnapshot() {
  if (cachedDisplays.length === 0) refreshDisplaysList();
  return {
    settings: settingsStore.get(),
    media: currentMedia,
    lyrics: currentLyrics,
    audioAvailable,
    audioReason,
    bridgeConnected,
    displays: cachedDisplays,
    fullScreenOpen: isFullScreenOpen()
  };
}

function broadcastState(): void {
  const snapshot = buildSnapshot();
  for (const win of [mainWindow, overlayWindow, edgeWindow, playerWidgetWindow, fullScreenWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send('verseflow:state', snapshot);
    }
  }
}

function broadcastAudio(pulse: AudioPulse): void {
  if (fullScreenWindow && !fullScreenWindow.isDestroyed()) {
    fullScreenWindow.webContents.send('verseflow:audio', pulse);
  } else {
    if (edgeWindow && !edgeWindow.isDestroyed() && edgeWindow.isVisible()) {
      edgeWindow.webContents.send('verseflow:audio', pulse);
    }
    if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
      overlayWindow.webContents.send('verseflow:audio', pulse);
    }
    if (playerWidgetWindow && !playerWidgetWindow.isDestroyed() && playerWidgetWindow.isVisible()) {
      playerWidgetWindow.webContents.send('verseflow:audio', pulse);
    }
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      mainWindow.webContents.send('verseflow:audio', pulse);
    }
  }
}

function getTargetDisplay(settings: AppSettings): Electron.Display {
  const displays = screen.getAllDisplays();
  return displays.find((d) => d.id === settings.displayId) ?? screen.getPrimaryDisplay();
}

function computeOverlayBounds(settings: AppSettings): Electron.Rectangle {
  const target = getTargetDisplay(settings);
  const area = target.workArea;
  const full = target.bounds;

  switch (settings.layout) {
    case 'fullscreen':
      return { x: full.x, y: full.y, width: full.width, height: full.height };
    case 'top': {
      const h = Math.min(340, Math.round(area.height * 0.34));
      return { x: area.x, y: area.y, width: area.width, height: h };
    }
    case 'floating': {
      const w = Math.min(920, Math.round(area.width * 0.68));
      const h = 280;
      return {
        x: area.x + Math.round((area.width - w) / 2),
        y: area.y + area.height - h - 36,
        width: w,
        height: h
      };
    }
    case 'bottom':
    default: {
      const h = Math.min(340, Math.round(area.height * 0.34));
      return {
        x: area.x,
        y: area.y + area.height - h,
        width: area.width,
        height: h
      };
    }
  }
}

function applyEdgeSettings(): void {
  if (!edgeWindow || edgeWindow.isDestroyed()) return;
  const settings = settingsStore.get();
  const target = getTargetDisplay(settings);
  edgeWindow.setBounds(target.bounds);
  edgeWindow.setIgnoreMouseEvents(true, { forward: true });

  if (settings.edgeGlowEnabled && !isFullScreenOpen()) {
    if (!edgeWindow.isVisible()) edgeWindow.showInactive();
    if (settings.edgeGlowLayerMode === 'always-on-top') {
      edgeWindow.setAlwaysOnTop(true, 'screen-saver');
    } else {
      edgeWindow.setAlwaysOnTop(false);
    }
  } else {
    if (edgeWindow.isVisible()) edgeWindow.hide();
  }
}

function getWidgetDimensions(style: AppSettings['playerWidgetStyle']): { width: number; height: number } {
  switch (style) {
    case 'minimal-pill':
      return { width: 326, height: 68 };
    case 'vinyl-card':
      return { width: 224, height: 228 };
    case 'album-stack':
      return { width: 236, height: 304 };
    case 'glass-bar':
    default:
      return { width: 376, height: 96 };
  }
}

function computeWidgetBounds(settings: AppSettings): Electron.Rectangle {
  const target = getTargetDisplay(settings);
  const area = target.workArea;
  const { width, height } = getWidgetDimensions(settings.playerWidgetStyle);
  const pos = settings.playerWidgetPosition;
  const x = pos
    ? Math.max(area.x, Math.min(area.x + area.width - width, pos.x))
    : area.x + area.width - width - 28;
  const y = pos
    ? Math.max(area.y, Math.min(area.y + area.height - height, pos.y))
    : area.y + 28;
  return { x, y, width, height };
}

let ignoreWidgetMoveSave = false;

function applyPlayerWidgetSettings(): void {
  if (!playerWidgetWindow || playerWidgetWindow.isDestroyed()) return;
  const settings = settingsStore.get();
  const bounds = computeWidgetBounds(settings);
  ignoreWidgetMoveSave = true;
  playerWidgetWindow.setBounds(bounds);
  setTimeout(() => {
    ignoreWidgetMoveSave = false;
  }, 120);

  if (settings.playerWidgetEnabled && !isFullScreenOpen()) {
    if (!playerWidgetWindow.isVisible()) playerWidgetWindow.showInactive();
    if (settings.playerWidgetLayerMode === 'always-on-top') {
      playerWidgetWindow.setAlwaysOnTop(true, 'screen-saver');
    } else {
      playerWidgetWindow.setAlwaysOnTop(false);
    }
  } else {
    if (playerWidgetWindow.isVisible()) playerWidgetWindow.hide();
  }
}

function applyOverlaySettings(): void {
  applyEdgeSettings();
  applyPlayerWidgetSettings();

  if (!overlayWindow || overlayWindow.isDestroyed()) {
    syncDesktopBottomWindows();
    return;
  }
  const settings = settingsStore.get();
  const bounds = computeOverlayBounds(settings);
  overlayWindow.setBounds(bounds);

  if (settings.clickThrough) {
    overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  } else {
    overlayWindow.setIgnoreMouseEvents(false);
  }

  const hiddenByApp = settings.overlayLayerMode === 'auto-hide' && desktopCovered;
  if (settings.overlayVisible && !isFullScreenOpen() && !hiddenByApp) {
    if (!overlayWindow.isVisible()) overlayWindow.showInactive();
    if (settings.overlayLayerMode === 'desktop') {
      overlayWindow.setAlwaysOnTop(false);
    } else {
      overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    }
  } else {
    if (overlayWindow.isVisible()) overlayWindow.hide();
  }

  syncDesktopBottomWindows();
}

function createEdgeWindow(): void {
  const settings = settingsStore.get();
  const target = getTargetDisplay(settings);

  edgeWindow = new BrowserWindow({
    ...target.bounds,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    minimizable: false,
    hasShadow: false,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  edgeWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  edgeWindow.setAlwaysOnTop(true, 'screen-saver');
  edgeWindow.setIgnoreMouseEvents(true, { forward: true });
  void edgeWindow.loadURL(getRendererUrl('/edge'));

  edgeWindow.once('ready-to-show', () => {
    applyEdgeSettings();
    broadcastState();
  });

  edgeWindow.on('closed', () => {
    edgeWindow = null;
  });
}

function createOverlayWindow(): void {
  const settings = settingsStore.get();
  const bounds = computeOverlayBounds(settings);

  overlayWindow = new BrowserWindow({
    ...bounds,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    minimizable: false,
    hasShadow: false,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  void overlayWindow.loadURL(getRendererUrl('/overlay'));

  overlayWindow.once('ready-to-show', () => {
    applyOverlaySettings();
    broadcastState();
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
}

function createPlayerWidgetWindow(): void {
  const settings = settingsStore.get();
  const bounds = computeWidgetBounds(settings);

  playerWidgetWindow = new BrowserWindow({
    ...bounds,
    transparent: true,
    frame: false,
    alwaysOnTop: false,
    skipTaskbar: true,
    resizable: false,
    minimizable: false,
    hasShadow: false,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  playerWidgetWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  void playerWidgetWindow.loadURL(getRendererUrl('/widget'));

  let moveSaveTimer: NodeJS.Timeout | null = null;
  playerWidgetWindow.on('moved', () => {
    if (ignoreWidgetMoveSave || !playerWidgetWindow || playerWidgetWindow.isDestroyed()) return;
    if (moveSaveTimer) clearTimeout(moveSaveTimer);
    moveSaveTimer = setTimeout(() => {
      if (!playerWidgetWindow || playerWidgetWindow.isDestroyed()) return;
      const b = playerWidgetWindow.getBounds();
      settingsStore.update({ playerWidgetPosition: { x: b.x, y: b.y } });
      broadcastState();
    }, 200);
  });

  playerWidgetWindow.once('ready-to-show', () => {
    applyPlayerWidgetSettings();
    syncDesktopBottomWindows();
    broadcastState();
  });

  playerWidgetWindow.on('closed', () => {
    playerWidgetWindow = null;
  });
}

function openFullScreen(): void {
  if (fullScreenWindow && !fullScreenWindow.isDestroyed()) {
    fullScreenWindow.focus();
    return;
  }

  const settings = settingsStore.get();
  const displays = screen.getAllDisplays();
  const target =
    displays.find((d) => d.id === settings.displayId) ??
    screen.getDisplayNearestPoint(screen.getCursorScreenPoint());

  fullScreenWindow = new BrowserWindow({
    x: target.bounds.x,
    y: target.bounds.y,
    width: target.bounds.width,
    height: target.bounds.height,
    frame: false,
    fullscreen: true,
    backgroundColor: '#060609',
    show: false,
    title: 'VerseFlow · Full Screen',
    icon: resolveAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  void fullScreenWindow.loadURL(getRendererUrl('/fullscreen'));

  fullScreenWindow.once('ready-to-show', () => {
    applyOverlaySettings();
    fullScreenWindow?.show();
    fullScreenWindow?.focus();
    broadcastState();
    updateTrayMenu();
  });

  fullScreenWindow.on('closed', () => {
    fullScreenWindow = null;
    applyOverlaySettings();
    broadcastState();
    updateTrayMenu();
  });
}

function closeFullScreen(): void {
  if (fullScreenWindow && !fullScreenWindow.isDestroyed()) {
    fullScreenWindow.close();
  }
}

function toggleFullScreen(forceOpen?: boolean): boolean {
  const currentlyOpen = isFullScreenOpen();
  const wantOpen = forceOpen ?? !currentlyOpen;
  if (wantOpen && !currentlyOpen) {
    openFullScreen();
    return true;
  }
  if (!wantOpen && currentlyOpen) {
    closeFullScreen();
    return false;
  }
  return currentlyOpen;
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 760,
    minHeight: 540,
    frame: false,
    backgroundColor: '#09090b',
    title: 'VerseFlow',
    icon: resolveAppIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  void mainWindow.loadURL(getRendererUrl('/window'));

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    broadcastState();
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTrayIcon() {
  const iconFile = resolveAppIconPath();
  if (iconFile) {
    const img = nativeImage.createFromPath(iconFile);
    if (!img.isEmpty()) return img.resize({ width: 16, height: 16 });
  }
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x - 7.5;
      const dy = y - 7.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= 7.2) {
        const t = x / size;
        buf[idx + 0] = Math.round(248 - t * 20);
        buf[idx + 1] = Math.round(92 + t * 90);
        buf[idx + 2] = Math.round(139 - t * 60);
        buf[idx + 3] = dist > 6.2 ? 180 : 255;
      } else {
        buf[idx + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function updateTrayMenu(): void {
  if (!tray) return;
  const s = settingsStore.get();
  const menu = Menu.buildFromTemplate([
    {
      label: mainWindow?.isVisible() ? 'Hide VerseFlow Window' : 'Open VerseFlow Window (Ctrl+Alt+W)',
      click: () => {
        if (!mainWindow) createMainWindow();
        if (mainWindow?.isVisible()) mainWindow.hide();
        else {
          mainWindow?.show();
          mainWindow?.focus();
        }
      }
    },
    {
      label: isFullScreenOpen() ? 'Exit Full-Screen Mode (Ctrl+Alt+F)' : 'Enter Full-Screen Mode (Ctrl+Alt+F)',
      click: () => toggleFullScreen()
    },
    { type: 'separator' },
    {
      label: s.overlayVisible ? 'Hide Lyrics Overlay (Ctrl+Alt+L)' : 'Show Lyrics Overlay (Ctrl+Alt+L)',
      click: () => {
        settingsStore.update({ overlayVisible: !settingsStore.get().overlayVisible });
        applyOverlaySettings();
        broadcastState();
        updateTrayMenu();
      }
    },
    {
      label: s.edgeGlowEnabled ? 'Disable Edge Light (Ctrl+Alt+E)' : 'Enable Edge Light (Ctrl+Alt+E)',
      click: () => {
        settingsStore.update({ edgeGlowEnabled: !settingsStore.get().edgeGlowEnabled });
        applyOverlaySettings();
        broadcastState();
        updateTrayMenu();
      }
    },
    {
      label: s.playerWidgetEnabled ? 'Hide Desktop Player Widget (Ctrl+Alt+P)' : 'Show Desktop Player Widget (Ctrl+Alt+P)',
      click: () => {
        settingsStore.update({ playerWidgetEnabled: !settingsStore.get().playerWidgetEnabled });
        applyOverlaySettings();
        broadcastState();
        updateTrayMenu();
      }
    },
    {
      label: s.clickThrough ? 'Click-Through Locked (Ctrl+Alt+K)' : 'Click-Through Unlocked (Ctrl+Alt+K)',
      type: 'checkbox',
      checked: s.clickThrough,
      click: () => {
        settingsStore.update({ clickThrough: !settingsStore.get().clickThrough });
        applyOverlaySettings();
        broadcastState();
        updateTrayMenu();
      }
    },
    { type: 'separator' },
    {
      label: 'Play / Pause',
      click: () => sendBridgeCommand({ cmd: 'toggle' })
    },
    {
      label: 'Next Track',
      click: () => sendBridgeCommand({ cmd: 'next' })
    },
    { type: 'separator' },
    {
      label: 'Quit VerseFlow',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
}

function setupTray(): void {
  try {
    tray = new Tray(createTrayIcon());
    tray.setToolTip('VerseFlow — Synced Lyrics & Edge Light');
    tray.on('double-click', () => {
      if (!mainWindow) createMainWindow();
      mainWindow?.show();
      mainWindow?.focus();
    });
    updateTrayMenu();
  } catch {
    // Ignore tray setup failure in headless environments
  }
}

function sendBridgeCommand(payload: Record<string, unknown>): void {
  if (bridgeProc && bridgeProc.stdin.writable) {
    bridgeProc.stdin.write(`${JSON.stringify(payload)}\n`);
  }
}

async function triggerLyricsLookup(forceRefresh = false): Promise<void> {
  const { title, artist, album, durationMs, activeSessionId } = currentMedia;
  const trackKey = buildTrackKey(title, artist);
  if (!title.trim()) {
    currentLyrics = { status: 'idle', trackKey: '', lines: [], hasWordTimestamps: false };
    broadcastState();
    return;
  }

  if (!forceRefresh && currentLyrics.trackKey === trackKey && currentLyrics.status !== 'idle') {
    return;
  }

  const token = ++activeFetchToken;
  currentLyrics = { status: 'loading', trackKey, lines: [], hasWordTimestamps: false };
  broadcastState();

  const browserSource = isBrowserSession(activeSessionId);
  const needArtworkFetch = browserSource || !currentMedia.artworkDataUrl;

  const [result, fallbackArt] = await Promise.all([
    lyricsFetcher.fetchForTrack(title, artist, album, durationMs, activeSessionId ?? '', forceRefresh),
    needArtworkFetch
      ? lyricsFetcher.fetchFallbackArtwork(title, artist, activeSessionId ?? '')
      : Promise.resolve(null)
  ]);

  if (token !== activeFetchToken) return;
  currentLyrics = result;
  if (fallbackArt) {
    cachedTrackArtworkKey = trackKey;
    cachedTrackArtworkUrl = fallbackArt;
    currentMedia = { ...currentMedia, artworkDataUrl: fallbackArt };
  }
  broadcastState();
}

function resolveBridgeExecutable(): string {
  const candidates = app.isPackaged
    ? [
        path.resolve(process.resourcesPath || '', 'dist-bridge/WindowsMediaBridge.exe'),
        path.resolve(__dirname, '../../dist-bridge/WindowsMediaBridge.exe')
      ]
    : [
        path.resolve(__dirname, '../../dist-bridge/WindowsMediaBridge.exe'),
        path.resolve(app.getAppPath(), 'dist-bridge/WindowsMediaBridge.exe'),
        path.resolve(process.resourcesPath || '', 'dist-bridge/WindowsMediaBridge.exe')
      ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

function startNativeBridge(): void {
  const exePath = resolveBridgeExecutable();
  if (!fs.existsSync(exePath)) {
    bridgeConnected = false;
    return;
  }

  bridgeProc = spawn(exePath, [], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  });

  bridgeConnected = true;
  let buffer = '';

  bridgeProc.stdout.setEncoding('utf-8');
  bridgeProc.stdout.on('data', (chunk: string) => {
    buffer += chunk;
    let nlIdx = buffer.indexOf('\n');
    while (nlIdx !== -1) {
      const line = buffer.slice(0, nlIdx).trim();
      buffer = buffer.slice(nlIdx + 1);
      if (line) {
        handleBridgeLine(line);
      }
      nlIdx = buffer.indexOf('\n');
    }
  });

  bridgeProc.on('exit', () => {
    bridgeConnected = false;
    bridgeProc = null;
    broadcastState();
    if (!isQuitting) {
      setTimeout(startNativeBridge, 3000);
    }
  });

  const preferred = settingsStore.get().preferredSessionId;
  if (preferred) {
    sendBridgeCommand({ cmd: 'selectSession', id: preferred });
  }
  syncDesktopBottomWindows();
}

function handleBridgeLine(line: string): void {
  try {
    const msg = JSON.parse(line) as Record<string, unknown>;
    const type = msg.type;

    if (type === 'desktopCoverage') {
      const nextCovered = Boolean(msg.covered);
      if (nextCovered !== desktopCovered) {
        desktopCovered = nextCovered;
        if (settingsStore.get().overlayLayerMode === 'auto-hide') {
          applyOverlaySettings();
        }
      }
      return;
    }

    if (type === 'audio') {
      broadcastAudio({
        available: true,
        level: Number(msg.level ?? 0),
        bass: Number(msg.bass ?? 0),
        mid: Number(msg.mid ?? 0),
        high: Number(msg.high ?? 0),
        beat: Boolean(msg.beat),
        ts: Number(msg.ts ?? Date.now())
      });
      return;
    }

    if (type === 'audioStatus') {
      audioAvailable = Boolean(msg.available);
      audioReason = typeof msg.reason === 'string' ? msg.reason : undefined;
      broadcastState();
      return;
    }

    if (type === 'mediaState') {
      const incoming = msg as unknown as MediaState;
      const prevKey = buildTrackKey(currentMedia.title, currentMedia.artist);
      const nextKey = buildTrackKey(incoming.title, incoming.artist);
      const browserSource = isBrowserSession(incoming.activeSessionId);

      if (prevKey !== nextKey) {
        cachedTrackArtworkKey = nextKey;
        // Ignore Chrome/browser icon thumbnails on browser sessions; wait for real cover art
        cachedTrackArtworkUrl = browserSource ? null : (incoming.artworkDataUrl ?? null);
      } else if (incoming.artworkChanged && !browserSource && incoming.artworkDataUrl) {
        cachedTrackArtworkKey = nextKey;
        cachedTrackArtworkUrl = incoming.artworkDataUrl;
      }

      currentMedia = {
        ...incoming,
        artworkDataUrl: cachedTrackArtworkKey === nextKey ? cachedTrackArtworkUrl : null
      };

      broadcastState();
      if (prevKey !== nextKey) {
        void triggerLyricsLookup(false);
      }
    }
  } catch {
    // Ignore malformed JSON line
  }
}

function registerIpc(): void {
  ipcMain.handle('verseflow:getInitialState', () => buildSnapshot());

  ipcMain.handle('verseflow:updateSettings', (_e, patch: Partial<AppSettings>) => {
    const updated = settingsStore.update(patch);
    applyOverlaySettings();
    updateTrayMenu();
    broadcastState();
    return updated;
  });

  ipcMain.handle('verseflow:setTrackOffset', (_e, trackKey: string, offsetMs: number) => {
    const updated = settingsStore.setTrackOffset(trackKey, offsetMs);
    broadcastState();
    return updated;
  });

  ipcMain.handle('verseflow:mediaCommand', (_e, cmd: string, positionMs?: number) => {
    sendBridgeCommand({ cmd, ...(positionMs !== undefined ? { positionMs } : {}) });
  });

  ipcMain.handle('verseflow:selectSession', (_e, sessionId: string | null) => {
    settingsStore.update({ preferredSessionId: sessionId });
    sendBridgeCommand({ cmd: 'selectSession', id: sessionId ?? '' });
    broadcastState();
  });

  ipcMain.handle('verseflow:searchLyrics', async (_e, query: string) => {
    return lyricsFetcher.searchCandidates(query);
  });

  ipcMain.handle(
    'verseflow:selectLyricsCandidate',
    (_e, trackKey: string, candidate: LyricsSearchCandidate) => {
      currentLyrics = lyricsFetcher.applyCandidate(trackKey, candidate, currentMedia.durationMs);
      broadcastState();
      return currentLyrics;
    }
  );

  ipcMain.handle('verseflow:refreshLyrics', async () => {
    await triggerLyricsLookup(true);
    return currentLyrics;
  });

  ipcMain.handle('verseflow:getDisplays', () => refreshDisplaysList());

  ipcMain.handle('verseflow:toggleFullScreen', (_e, open?: boolean) => toggleFullScreen(open));

  ipcMain.handle('verseflow:pickBackgroundMedia', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender) ?? mainWindow ?? undefined;
    const res = await dialog.showOpenDialog(owner!, {
      title: 'Choose Background Photo or Video',
      properties: ['openFile'],
      filters: [
        { name: 'Images & Videos', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mkv', 'mov'] },
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
        { name: 'Videos', extensions: ['mp4', 'webm', 'mkv', 'mov'] }
      ]
    });

    if (res.canceled || res.filePaths.length === 0) return null;

    const srcPath = res.filePaths[0];
    const ext = path.extname(srcPath).toLowerCase();
    const isVideo = ['.mp4', '.webm', '.mkv', '.mov'].includes(ext);
    const bgDir = getBackgroundsDir();
    fs.mkdirSync(bgDir, { recursive: true });

    // Remove older copied background files so disk usage stays tiny
    for (const existing of fs.readdirSync(bgDir)) {
      if (existing.startsWith('custom-bg-')) {
        try { fs.unlinkSync(path.join(bgDir, existing)); } catch {}
      }
    }

    const fileName = `custom-bg-${Date.now()}${ext}`;
    const destPath = path.join(bgDir, fileName);
    fs.copyFileSync(srcPath, destPath);

    const mediaUrl = `verseflow-media://local/${encodeURIComponent(fileName)}`;
    const updated = settingsStore.update({
      customBgMediaUrl: mediaUrl,
      customBgMediaType: isVideo ? 'video' : 'image',
      fullScreenBgPreset: isVideo ? 'custom-video' : 'custom-image'
    });
    broadcastState();
    return updated;
  });

  ipcMain.handle('verseflow:windowControl', (_e, action: string) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') {
      mainWindow.hide();
    }
  });
}

function registerHotkeys(): void {
  globalShortcut.register('CommandOrControl+Alt+L', () => {
    settingsStore.update({ overlayVisible: !settingsStore.get().overlayVisible });
    applyOverlaySettings();
    updateTrayMenu();
    broadcastState();
  });

  globalShortcut.register('CommandOrControl+Alt+E', () => {
    settingsStore.update({ edgeGlowEnabled: !settingsStore.get().edgeGlowEnabled });
    applyOverlaySettings();
    updateTrayMenu();
    broadcastState();
  });

  globalShortcut.register('CommandOrControl+Alt+P', () => {
    settingsStore.update({ playerWidgetEnabled: !settingsStore.get().playerWidgetEnabled });
    applyOverlaySettings();
    updateTrayMenu();
    broadcastState();
  });

  globalShortcut.register('CommandOrControl+Alt+W', () => {
    if (!mainWindow) createMainWindow();
    if (mainWindow?.isVisible()) mainWindow.hide();
    else {
      mainWindow?.show();
      mainWindow?.focus();
    }
  });

  globalShortcut.register('CommandOrControl+Alt+K', () => {
    settingsStore.update({ clickThrough: !settingsStore.get().clickThrough });
    applyOverlaySettings();
    updateTrayMenu();
    broadcastState();
  });

  globalShortcut.register('CommandOrControl+Alt+F', () => {
    toggleFullScreen();
  });
}

app.whenReady().then(() => {
  settingsStore = new SettingsStore();
  lyricsFetcher = new LyricsFetcher();
  refreshDisplaysList();

  protocol.handle('verseflow-media', (request) => {
    const url = new URL(request.url);
    const fileName = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    const safeName = path.basename(fileName);
    const fullPath = path.join(getBackgroundsDir(), safeName);
    if (!fs.existsSync(fullPath)) {
      return new Response('Not Found', { status: 404 });
    }
    return net.fetch(pathToFileURL(fullPath).toString());
  });

  registerIpc();
  createEdgeWindow();
  createOverlayWindow();
  createPlayerWidgetWindow();
  createMainWindow();
  setupTray();
  registerHotkeys();
  startNativeBridge();

  screen.on('display-metrics-changed', () => {
    refreshDisplaysList();
    applyOverlaySettings();
    broadcastState();
  });
  screen.on('display-added', () => {
    refreshDisplaysList();
    broadcastState();
  });
  screen.on('display-removed', () => {
    refreshDisplaysList();
    applyOverlaySettings();
    broadcastState();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  if (bridgeProc) {
    sendBridgeCommand({ cmd: 'quit' });
    bridgeProc.kill();
  }
});

app.on('window-all-closed', () => {
  if (isQuitting) app.quit();
});
