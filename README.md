# VerseFlow

A standalone Windows desktop app for real-time word-by-word synced lyrics overlays, music-reactive screen edge lighting, a movable desktop player widget, and an immersive full-screen mode.

## Download (Windows 10 / 11)

Download the latest **`VerseFlow-Portable-1.0.0.exe`** directly from the [Releases](https://github.com/deepamkumz/verseflow/releases/latest) page and run it — no installation or dependencies required.

---

## Features

- **Real-Time Word-by-Word Synced Lyrics**
  - Monitors active Windows playback via native SMTC (`Windows.Media.Control`) across browsers, Spotify, and desktop media players.
  - Multi-source lyric pipeline combining syllable-timed KRC, enhanced ELRC, and LRCLIB with per-track manual timing offset (`-0.25s` / `+0.25s`), manual lyric search, and resync support.
  - High-resolution album art resolution (`iTunes`, `Deezer`, and `MusicBrainz Cover Art Archive`) for players/browsers whose SMTC stream lacks crisp artwork.

- **11 Transparent Desktop Lyric Styles**
  - **Kinetic & Visual:** `Ship`, `Fisheye`, `Visual`, `Fisheye Visual`
  - **Motion & Generative:** `Codestyle`, `Codestyle Visual`, `Constellation`, `Branches`, `Web`
  - **Desktop Cards:** `Native Design`, `Notifications`
  - **Layer Modes:** Desktop-only (`HWND_BOTTOM`, stays behind application windows and remains visible on `Win+D`), Auto-Hide on fullscreen/active apps, or Always-on-Top.

- **Music-Reactive Screen Edge Lighting**
  - Native WASAPI loopback audio engine captures live system bass, mids, highs, and beat kicks with adaptive gain control.
  - **4 Edge Modes:** `Perimeter Wave`, `Aurora Sweep`, `Beat Pulse`, `Corner Orbs`
  - Dual controls for **Glow Intensity** and **Beat Reactivity**, **9 dynamic Audio-Sync color schemes**, and automatic fade-out when playback stops or pauses.

- **Movable Desktop Player Widget**
  - **4 Widget Styles:** `Glass Bar`, `Vinyl Card`, `Minimal Pill`, `Album Stack`
  - Drag anywhere on the desktop with live media transport controls (`Previous`, `Play/Pause`, `Next`).

- **Full-Screen Mode**
  - **4 Worlds:** `Lock Screen` (clock + lyrics), `Aurora`, `Vinyl Lounge`, and `Editorial`
  - Supports custom local image/video backgrounds, selectable display targets, and keyboard navigation.

---

## Global Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + Alt + W` | Show / hide studio window |
| `Ctrl + Alt + F` | Toggle full-screen mode |
| `Ctrl + Alt + L` | Toggle lyrics overlay |
| `Ctrl + Alt + E` | Toggle ambient edge lighting |
| `Ctrl + Alt + P` | Toggle desktop player widget |
| `Ctrl + Alt + K` | Lock / unlock click-through positioning |

---

## Architecture

- **Desktop Host:** Electron (`electron/`) + React / TypeScript (`src/`)
- **Native Windows Bridge (`native/WindowsMediaBridge/`):** Self-contained `.NET 10` (`net10.0-windows10.0.22621.0`) CLI communicating over stdio JSON for:
  - Windows SMTC session tracking & media transport (`SmtcMonitor.cs`)
  - WASAPI loopback FFT/beat telemetry (`WasapiLoopback.cs`)
  - Win32 desktop z-order / `Win+D` / window occlusion tracking (`WindowLayerHelper.cs`)

---

## Development & Build (Windows)

### Prerequisites
- Node.js 20+
- .NET 10 SDK (targeting `net10.0-windows10.0.22621.0`)

### Install & Run
```powershell
npm install
npm run build
npm start
```

### Individual Scripts
```powershell
npm run build:renderer   # Bundle React UI to dist/
npm run build:electron   # Compile Electron main & preload to dist-electron/
npm run build:bridge     # Publish native C# bridge to dist-bridge/
npm test                 # Run LRC/KRC parser tests
npm run dist:portable    # Package portable Windows executable to release/
```
