using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace WindowsMediaBridge;

public sealed class WindowLayerHelper : IDisposable
{
    private readonly Action<object> _emit;
    private readonly CancellationTokenSource _cts = new();
    private readonly object _lock = new();
    private readonly List<long> _desktopBottomHwnds = new();
    private bool _lastCovered = false;
    private bool _hasReportedCoverage = false;
    private Task? _loopTask;

    private static readonly IntPtr HWND_TOP = new(0);
    private static readonly IntPtr HWND_BOTTOM = new(1);
    private const uint SWP_NOSIZE = 0x0001;
    private const uint SWP_NOMOVE = 0x0002;
    private const uint SWP_NOACTIVATE = 0x0010;
    private const uint SWP_SHOWWINDOW = 0x0040;
    private const uint MONITOR_DEFAULTTONEAREST = 0x00000002;

    public WindowLayerHelper(Action<object> emit)
    {
        _emit = emit;
    }

    public void Start()
    {
        _loopTask = Task.Run(() => LoopAsync(_cts.Token));
    }

    public void SetDesktopBottomWindows(IEnumerable<long> hwnds)
    {
        lock (_lock)
        {
            _desktopBottomHwnds.Clear();
            foreach (var h in hwnds)
            {
                if (h != 0) _desktopBottomHwnds.Add(h);
            }
        }
        EnforceDesktopOrder();
    }

    private static bool IsDesktopShellClass(string className)
    {
        return className is "Progman" or "WorkerW" or "Shell_TrayWnd" or "Shell_SecondaryTrayWnd";
    }

    private static bool IsShowDesktopForeground()
    {
        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero) return false;
        var sb = new StringBuilder(128);
        GetClassName(fg, sb, sb.Capacity);
        string cls = sb.ToString();
        return cls is "Progman" or "WorkerW";
    }

    private void EnforceDesktopOrder()
    {
        long[] copy;
        lock (_lock)
        {
            if (_desktopBottomHwnds.Count == 0) return;
            copy = _desktopBottomHwnds.ToArray();
        }

        // When Win+D / Show Desktop raises WorkerW/Progman to foreground, placing our windows
        // at HWND_BOTTOM would push them behind the wallpaper. Promote to HWND_TOP (no-activate)
        // while the desktop itself is active, then drop back to HWND_BOTTOM behind apps.
        bool desktopActive = IsShowDesktopForeground();
        IntPtr insertAfter = desktopActive ? HWND_TOP : HWND_BOTTOM;
        uint flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | (desktopActive ? SWP_SHOWWINDOW : 0u);

        foreach (long h in copy)
        {
            var ptr = new IntPtr(h);
            if (IsWindow(ptr))
            {
                SetWindowPos(ptr, insertAfter, 0, 0, 0, 0, flags);
            }
        }
    }

    private static bool CheckForegroundCoveringDesktop()
    {
        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero || !IsWindowVisible(fg) || IsIconic(fg))
            return false;

        var sb = new StringBuilder(128);
        GetClassName(fg, sb, sb.Capacity);
        string cls = sb.ToString();
        if (IsDesktopShellClass(cls))
            return false;

        if (IsZoomed(fg))
            return true;

        if (!GetWindowRect(fg, out RECT winRect))
            return false;

        IntPtr mon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
        var mi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
        if (!GetMonitorInfo(mon, ref mi))
            return false;

        long fgArea = Math.Max(0, (long)(winRect.Right - winRect.Left)) * Math.Max(0, (long)(winRect.Bottom - winRect.Top));
        long monArea = Math.Max(1, (long)(mi.rcWork.Right - mi.rcWork.Left) * (long)(mi.rcWork.Bottom - mi.rcWork.Top));
        return fgArea >= monArea * 0.78;
    }

    private async Task LoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                EnforceDesktopOrder();
                bool covered = CheckForegroundCoveringDesktop();
                if (!_hasReportedCoverage || covered != _lastCovered)
                {
                    _hasReportedCoverage = true;
                    _lastCovered = covered;
                    _emit(new { type = "desktopCoverage", covered });
                }
                await Task.Delay(200, ct);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch
            {
                // Ignore transient Win32 window handle errors
            }
        }
    }

    public void Dispose()
    {
        _cts.Cancel();
        _cts.Dispose();
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MONITORINFO
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    [DllImport("user32.dll")]
    private static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

    [DllImport("user32.dll")]
    private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
}
