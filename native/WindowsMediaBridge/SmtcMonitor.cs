using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading;
using System.Threading.Tasks;
using Windows.Media.Control;
using Windows.Storage.Streams;

namespace WindowsMediaBridge;

public sealed record MediaSessionSummary(string Id, string Status, string Title, string Artist);

public sealed record MediaStateEvent(
    string Type,
    bool Connected,
    string? ActiveSessionId,
    List<MediaSessionSummary> Sessions,
    string Title,
    string Artist,
    string Album,
    string PlaybackStatus,
    long PositionMs,
    long DurationMs,
    long LastUpdatedMs,
    long EmittedAtMs,
    bool ArtworkChanged,
    string? ArtworkDataUrl
);

public sealed class SmtcMonitor : IDisposable
{
    private readonly Action<object> _emit;
    private GlobalSystemMediaTransportControlsSessionManager? _manager;
    private GlobalSystemMediaTransportControlsSession? _currentSession;
    private string? _preferredSessionId;
    private string? _lastPlayingSessionId;

    private string? _lastTrackKey;
    private string? _cachedArtworkDataUrl;
    private string _cachedTitle = "";
    private string _cachedArtist = "";
    private string _cachedAlbum = "";
    private string? _cachedMetaForKey;
    private long _lastEndTicks = -1;
    private string _lastEmittedSignature = "";
    private int _tickCount = 0;

    private readonly SemaphoreSlim _updateLock = new(1, 1);
    private readonly CancellationTokenSource _cts = new();
    private Task? _pollTask;

    private const ushort VK_MEDIA_NEXT_TRACK = 0xB0;
    private const ushort VK_MEDIA_PREV_TRACK = 0xB1;
    private const ushort VK_MEDIA_PLAY_PAUSE = 0xB3;
    private const uint INPUT_KEYBOARD = 1;
    private const uint KEYEVENTF_KEYUP = 0x0002;

    public SmtcMonitor(Action<object> emit)
    {
        _emit = emit;
    }

    public async Task StartAsync()
    {
        try
        {
            _manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            _manager.CurrentSessionChanged += Manager_CurrentSessionChanged;
            _manager.SessionsChanged += Manager_SessionsChanged;

            await RefreshAsync(forceEmit: true, refreshMetadata: true);
            _pollTask = Task.Run(() => PollLoopAsync(_cts.Token));
        }
        catch (Exception ex)
        {
            _emit(new
            {
                type = "mediaError",
                message = ex.Message
            });
        }
    }

    private async Task PollLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(250, ct);
                _tickCount++;
                bool refreshMeta = (_tickCount % 10) == 0;
                await RefreshAsync(forceEmit: false, refreshMetadata: refreshMeta);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch
            {
                // Ignore transient COM/WinRT polling errors
            }
        }
    }

    private void Manager_CurrentSessionChanged(GlobalSystemMediaTransportControlsSessionManager sender, CurrentSessionChangedEventArgs args)
    {
        _ = RefreshAsync(forceEmit: true, refreshMetadata: true);
    }

    private void Manager_SessionsChanged(GlobalSystemMediaTransportControlsSessionManager sender, SessionsChangedEventArgs args)
    {
        _ = RefreshAsync(forceEmit: true, refreshMetadata: true);
    }

    private void Session_MediaPropertiesChanged(GlobalSystemMediaTransportControlsSession sender, MediaPropertiesChangedEventArgs args)
    {
        _ = RefreshAsync(forceEmit: true, refreshMetadata: true);
    }

    private void Session_PlaybackInfoChanged(GlobalSystemMediaTransportControlsSession sender, PlaybackInfoChangedEventArgs args)
    {
        _ = RefreshAsync(forceEmit: true, refreshMetadata: false);
    }

    private void Session_TimelinePropertiesChanged(GlobalSystemMediaTransportControlsSession sender, TimelinePropertiesChangedEventArgs args)
    {
        _ = RefreshAsync(forceEmit: false, refreshMetadata: false);
    }

    public async Task SelectSessionAsync(string? sessionId)
    {
        _preferredSessionId = string.IsNullOrWhiteSpace(sessionId) ? null : sessionId.Trim();
        await RefreshAsync(forceEmit: true, refreshMetadata: true);
    }

    private static void SendMediaKey(ushort vk)
    {
        var inputs = new INPUT[]
        {
            new()
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion { ki = new KEYBDINPUT { wVk = vk } }
            },
            new()
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion { ki = new KEYBDINPUT { wVk = vk, dwFlags = KEYEVENTF_KEYUP } }
            }
        };
        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<INPUT>());
    }

    public async Task HandleCommandAsync(string cmd, long? positionMs)
    {
        var session = _currentSession;
        bool ok = false;

        try
        {
            if (session != null)
            {
                var status = session.GetPlaybackInfo().PlaybackStatus;
                switch (cmd)
                {
                    case "play":
                        ok = await session.TryPlayAsync();
                        if (!ok) ok = await session.TryTogglePlayPauseAsync();
                        break;
                    case "pause":
                        ok = await session.TryPauseAsync();
                        if (!ok) ok = await session.TryTogglePlayPauseAsync();
                        break;
                    case "toggle":
                        // Explicit Play/Pause is far more reliable on Spotify Windows than TryTogglePlayPauseAsync
                        ok = status == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing
                            ? await session.TryPauseAsync()
                            : await session.TryPlayAsync();
                        if (!ok) ok = await session.TryTogglePlayPauseAsync();
                        break;
                    case "next":
                        ok = await session.TrySkipNextAsync();
                        break;
                    case "prev":
                        ok = await session.TrySkipPreviousAsync();
                        break;
                    case "seek":
                        if (positionMs.HasValue)
                        {
                            ok = await session.TryChangePlaybackPositionAsync(
                                TimeSpan.FromMilliseconds(Math.Max(0, positionMs.Value)).Ticks
                            );
                        }
                        break;
                }
            }

            // Fall back to Windows hardware media key if SMTC rejected or ignored the command
            if (!ok)
            {
                if (cmd is "toggle" or "play" or "pause") SendMediaKey(VK_MEDIA_PLAY_PAUSE);
                else if (cmd == "next") SendMediaKey(VK_MEDIA_NEXT_TRACK);
                else if (cmd == "prev") SendMediaKey(VK_MEDIA_PREV_TRACK);
            }

            await Task.Delay(110);
            await RefreshAsync(forceEmit: true, refreshMetadata: true);
        }
        catch (Exception ex)
        {
            _emit(new { type = "mediaError", message = ex.Message });
        }
    }

    private void AttachSession(GlobalSystemMediaTransportControlsSession? next)
    {
        if (ReferenceEquals(_currentSession, next)) return;

        if (_currentSession != null)
        {
            try
            {
                _currentSession.MediaPropertiesChanged -= Session_MediaPropertiesChanged;
                _currentSession.PlaybackInfoChanged -= Session_PlaybackInfoChanged;
                _currentSession.TimelinePropertiesChanged -= Session_TimelinePropertiesChanged;
            }
            catch { }
        }

        _currentSession = next;
        _cachedMetaForKey = null;

        if (_currentSession != null)
        {
            _currentSession.MediaPropertiesChanged += Session_MediaPropertiesChanged;
            _currentSession.PlaybackInfoChanged += Session_PlaybackInfoChanged;
            _currentSession.TimelinePropertiesChanged += Session_TimelinePropertiesChanged;
        }
    }

    public async Task RefreshAsync(bool forceEmit, bool refreshMetadata = true)
    {
        if (_manager == null) return;

        await _updateLock.WaitAsync();
        try
        {
            var allSessions = _manager.GetSessions();
            GlobalSystemMediaTransportControlsSession? chosen = null;

            if (!string.IsNullOrEmpty(_preferredSessionId))
            {
                chosen = allSessions.FirstOrDefault(s =>
                    string.Equals(s.SourceAppUserModelId, _preferredSessionId, StringComparison.OrdinalIgnoreCase));
            }

            if (chosen == null)
            {
                // Prefer any session actively Playing (keep current playing session if still playing)
                var playingSessions = new List<GlobalSystemMediaTransportControlsSession>();
                foreach (var s in allSessions)
                {
                    try
                    {
                        if (s.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing)
                        {
                            playingSessions.Add(s);
                        }
                    }
                    catch { }
                }

                if (playingSessions.Count > 0)
                {
                    chosen = playingSessions.FirstOrDefault(s =>
                                 !string.IsNullOrEmpty(_lastPlayingSessionId) &&
                                 string.Equals(s.SourceAppUserModelId, _lastPlayingSessionId, StringComparison.OrdinalIgnoreCase))
                             ?? playingSessions[0];
                }
                else if (!string.IsNullOrEmpty(_lastPlayingSessionId))
                {
                    // When nothing is playing, stay on the last-played session if it's still open
                    chosen = allSessions.FirstOrDefault(s =>
                        string.Equals(s.SourceAppUserModelId, _lastPlayingSessionId, StringComparison.OrdinalIgnoreCase));
                }

                chosen ??= _manager.GetCurrentSession() ?? allSessions.FirstOrDefault();
            }

            AttachSession(chosen);

            if (chosen == null)
            {
                string emptySig = "NONE";
                if (forceEmit || _lastEmittedSignature != emptySig)
                {
                    _lastEmittedSignature = emptySig;
                    _lastTrackKey = null;
                    _cachedArtworkDataUrl = null;
                    _cachedTitle = "";
                    _cachedArtist = "";
                    _cachedAlbum = "";
                    _emit(new MediaStateEvent(
                        Type: "mediaState",
                        Connected: true,
                        ActiveSessionId: null,
                        Sessions: new List<MediaSessionSummary>(),
                        Title: "",
                        Artist: "",
                        Album: "",
                        PlaybackStatus: "Closed",
                        PositionMs: 0,
                        DurationMs: 0,
                        LastUpdatedMs: DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                        EmittedAtMs: DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                        ArtworkChanged: true,
                        ArtworkDataUrl: null
                    ));
                }
                return;
            }

            var playbackInfo = chosen.GetPlaybackInfo();
            var timeline = chosen.GetTimelineProperties();
            string activeId = chosen.SourceAppUserModelId ?? "Unknown";

            if (playbackInfo.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing)
            {
                _lastPlayingSessionId = activeId;
            }

            bool needMetadata = refreshMetadata
                || _cachedMetaForKey != activeId
                || timeline.EndTime.Ticks != _lastEndTicks;

            GlobalSystemMediaTransportControlsSessionMediaProperties? mediaProps = null;
            if (needMetadata)
            {
                mediaProps = await chosen.TryGetMediaPropertiesAsync();
                _cachedTitle = mediaProps?.Title ?? "";
                _cachedArtist = mediaProps?.Artist ?? "";
                _cachedAlbum = mediaProps?.AlbumTitle ?? "";
                _cachedMetaForKey = activeId;
                _lastEndTicks = timeline.EndTime.Ticks;
            }

            string trackKey = $"{activeId}|{_cachedTitle}|{_cachedArtist}|{_cachedAlbum}";
            bool trackChanged = !string.Equals(trackKey, _lastTrackKey, StringComparison.Ordinal);
            bool artworkChanged = false;

            if (trackChanged)
            {
                _lastTrackKey = trackKey;
                if (mediaProps == null)
                {
                    mediaProps = await chosen.TryGetMediaPropertiesAsync();
                }
                _cachedArtworkDataUrl = await ReadThumbnailDataUrlAsync(mediaProps?.Thumbnail);
                artworkChanged = true;

                if (_cachedArtworkDataUrl == null)
                {
                    _ = Task.Run(async () =>
                    {
                        await Task.Delay(700);
                        await RefreshAsync(forceEmit: true, refreshMetadata: true);
                    });
                }
            }

            long posMs = (long)Math.Max(0, timeline.Position.TotalMilliseconds);
            long durMs = (long)Math.Max(0, timeline.EndTime.TotalMilliseconds);
            long updatedMs = timeline.LastUpdatedTime.ToUnixTimeMilliseconds();
            if (updatedMs <= 0)
            {
                updatedMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            }

            string statusStr = playbackInfo.PlaybackStatus.ToString();
            string signature = $"{activeId}|{trackKey}|{statusStr}|{posMs}|{durMs}|{updatedMs}|{allSessions.Count}";

            if (!forceEmit && !trackChanged && signature == _lastEmittedSignature)
            {
                return;
            }
            _lastEmittedSignature = signature;

            var summaries = new List<MediaSessionSummary>(allSessions.Count);
            foreach (var s in allSessions)
            {
                string id = s.SourceAppUserModelId ?? "Unknown";
                string status = "Unknown";
                try { status = s.GetPlaybackInfo().PlaybackStatus.ToString(); } catch { }
                bool isChosen = string.Equals(id, activeId, StringComparison.OrdinalIgnoreCase);
                summaries.Add(new MediaSessionSummary(
                    id,
                    status,
                    isChosen ? _cachedTitle : "",
                    isChosen ? _cachedArtist : ""
                ));
            }

            _emit(new MediaStateEvent(
                Type: "mediaState",
                Connected: true,
                ActiveSessionId: activeId,
                Sessions: summaries,
                Title: _cachedTitle,
                Artist: _cachedArtist,
                Album: _cachedAlbum,
                PlaybackStatus: statusStr,
                PositionMs: posMs,
                DurationMs: durMs,
                LastUpdatedMs: updatedMs,
                EmittedAtMs: DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                ArtworkChanged: artworkChanged || forceEmit,
                ArtworkDataUrl: (artworkChanged || forceEmit) ? _cachedArtworkDataUrl : null
            ));
        }
        catch (Exception ex)
        {
            _emit(new { type = "mediaError", message = ex.Message });
        }
        finally
        {
            _updateLock.Release();
        }
    }

    private static async Task<string?> ReadThumbnailDataUrlAsync(IRandomAccessStreamReference? thumbnail)
    {
        if (thumbnail == null) return null;

        try
        {
            using IRandomAccessStreamWithContentType stream = await thumbnail.OpenReadAsync();
            ulong size = stream.Size;
            if (size == 0 || size > 2 * 1024 * 1024) return null;

            byte[] bytes = new byte[size];
            using var reader = new DataReader(stream.GetInputStreamAt(0));
            await reader.LoadAsync((uint)size);
            reader.ReadBytes(bytes);

            string mime = !string.IsNullOrWhiteSpace(stream.ContentType) ? stream.ContentType : DetectImageMime(bytes);
            return $"data:{mime};base64,{Convert.ToBase64String(bytes)}";
        }
        catch
        {
            return null;
        }
    }

    private static string DetectImageMime(byte[] bytes)
    {
        if (bytes.Length >= 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47)
            return "image/png";
        if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
            return "image/jpeg";
        if (bytes.Length >= 12 && bytes[0] == 0x52 && bytes[1] == 0x49 && bytes[8] == 0x57 && bytes[9] == 0x45)
            return "image/webp";
        return "image/png";
    }

    public void Dispose()
    {
        _cts.Cancel();
        AttachSession(null);
        if (_manager != null)
        {
            try
            {
                _manager.CurrentSessionChanged -= Manager_CurrentSessionChanged;
                _manager.SessionsChanged -= Manager_SessionsChanged;
            }
            catch { }
        }
        _cts.Dispose();
        _updateLock.Dispose();
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
}
