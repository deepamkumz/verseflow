using System;
using System.Runtime.InteropServices;
using System.Threading;

namespace WindowsMediaBridge;

public sealed class WasapiLoopback : IDisposable
{
    private readonly Action<object> _emit;
    private readonly CancellationTokenSource _cts = new();
    private Thread? _thread;

    private const int eRender = 0;
    private const int eConsole = 0;
    private const int eMultimedia = 1;
    private const int CLSCTX_ALL = 23;
    private const int AUDCLNT_SHAREMODE_SHARED = 0;
    private const int AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000;
    private const uint AUDCLNT_BUFFERFLAGS_SILENT = 0x2;

    private static readonly Guid CLSID_MMDeviceEnumerator = new("BCDE0395-E52F-467C-8E3D-C4579291692E");
    private static readonly Guid IID_IAudioClient = new("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2");
    private static readonly Guid IID_IAudioCaptureClient = new("C8ADBD64-E71E-48A0-A4DE-185C395CD317");
    private static readonly Guid KSDATAFORMAT_SUBTYPE_IEEE_FLOAT = new("00000003-0000-0010-8000-00aa00389b71");
    private static readonly Guid KSDATAFORMAT_SUBTYPE_PCM = new("00000001-0000-0010-8000-00aa00389b71");

    public WasapiLoopback(Action<object> emit)
    {
        _emit = emit;
    }

    public void Start()
    {
        _thread = new Thread(RunLoop)
        {
            IsBackground = true,
            Name = "WasapiLoopbackThread"
        };
        _thread.SetApartmentState(ApartmentState.MTA);
        _thread.Start();
    }

    private unsafe void RunLoop()
    {
        while (!_cts.IsCancellationRequested)
        {
            IAudioClient? audioClient = null;
            IAudioCaptureClient? captureClient = null;
            IntPtr formatPtr = IntPtr.Zero;

            try
            {
                var enumeratorType = Type.GetTypeFromCLSID(CLSID_MMDeviceEnumerator);
                if (enumeratorType == null)
                {
                    EmitUnavailable("MMDeviceEnumerator CLSID unavailable");
                    return;
                }

                var enumerator = (IMMDeviceEnumerator)Activator.CreateInstance(enumeratorType)!;
                // Prefer eMultimedia (where Spotify/browsers play), fall back to eConsole
                int hr = enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia, out var device);
                if (hr != 0 || device == null)
                {
                    hr = enumerator.GetDefaultAudioEndpoint(eRender, eConsole, out device);
                }
                if (hr != 0 || device == null)
                {
                    EmitUnavailable($"No default audio output device (0x{hr:X8})");
                    Thread.Sleep(2500);
                    continue;
                }

                Guid iidClient = IID_IAudioClient;
                hr = device.Activate(ref iidClient, CLSCTX_ALL, IntPtr.Zero, out var clientObj);
                if (hr != 0 || clientObj is not IAudioClient ac)
                {
                    EmitUnavailable($"IAudioClient activate failed (0x{hr:X8})");
                    Thread.Sleep(2500);
                    continue;
                }
                audioClient = ac;

                hr = audioClient.GetMixFormat(out formatPtr);
                if (hr != 0 || formatPtr == IntPtr.Zero)
                {
                    EmitUnavailable($"GetMixFormat failed (0x{hr:X8})");
                    Thread.Sleep(2500);
                    continue;
                }

                var wf = Marshal.PtrToStructure<WAVEFORMATEX>(formatPtr);
                bool isFloat = wf.wFormatTag == 3;
                bool isPcm = wf.wFormatTag == 1;
                if (wf.wFormatTag == 0xFFFE && wf.cbSize >= 22)
                {
                    var wfe = Marshal.PtrToStructure<WAVEFORMATEXTENSIBLE>(formatPtr);
                    isFloat = wfe.SubFormat == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT;
                    isPcm = wfe.SubFormat == KSDATAFORMAT_SUBTYPE_PCM;
                }

                int channels = Math.Max(1, (int)wf.nChannels);
                int sampleRate = Math.Max(8000, (int)wf.nSamplesPerSec);
                int bitsPerSample = wf.wBitsPerSample;

                long hnsBufferDuration = 10_000_000 / 10; // 100ms
                hr = audioClient.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, hnsBufferDuration, 0, formatPtr, IntPtr.Zero);
                if (hr != 0)
                {
                    EmitUnavailable($"IAudioClient.Initialize loopback failed (0x{hr:X8})");
                    Thread.Sleep(2500);
                    continue;
                }

                Guid iidCapture = IID_IAudioCaptureClient;
                hr = audioClient.GetService(ref iidCapture, out var capObj);
                if (hr != 0 || capObj is not IAudioCaptureClient cc)
                {
                    EmitUnavailable($"GetService IAudioCaptureClient failed (0x{hr:X8})");
                    Thread.Sleep(2500);
                    continue;
                }
                captureClient = cc;

                audioClient.Start();
                _emit(new { type = "audioStatus", available = true, sampleRate, channels });

                float lpBass = 0f;
                float lpMid = 0f;
                float alphaBass = 1f - MathF.Exp(-2f * MathF.PI * 180f / sampleRate);
                float alphaMid = 1f - MathF.Exp(-2f * MathF.PI * 2400f / sampleRate);

                // Adaptive rolling peak followers (AGC) so low or high system volume normalizes to 0..1
                float peakTotal = 0.004f;
                float peakBass = 0.003f;
                float peakMid = 0.003f;
                float peakHigh = 0.002f;

                float prevBass = 0f;
                float avgFlux = 0.02f;
                long lastBeatMs = 0;
                long lastEmitMs = 0;
                bool sentIdleZero = false;

                double sumSqTotal = 0;
                double sumSqBass = 0;
                double sumSqMid = 0;
                double sumSqHigh = 0;
                int sampleCount = 0;

                while (!_cts.IsCancellationRequested)
                {
                    Thread.Sleep(16);

                    hr = captureClient.GetNextPacketSize(out uint packetLength);
                    if (hr != 0) break;

                    while (packetLength > 0 && !_cts.IsCancellationRequested)
                    {
                        hr = captureClient.GetBuffer(out IntPtr dataPtr, out uint numFrames, out uint flags, out _, out _);
                        if (hr != 0) break;

                        bool silent = (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || dataPtr == IntPtr.Zero;
                        if (!silent && numFrames > 0)
                        {
                            for (uint f = 0; f < numFrames; f++)
                            {
                                float mono = 0f;
                                if (isFloat && bitsPerSample == 32)
                                {
                                    float* fp = (float*)dataPtr + (f * channels);
                                    for (int c = 0; c < channels; c++) mono += fp[c];
                                    mono /= channels;
                                }
                                else if (isPcm && bitsPerSample == 16)
                                {
                                    short* sp = (short*)dataPtr + (f * channels);
                                    for (int c = 0; c < channels; c++) mono += sp[c] / 32768f;
                                    mono /= channels;
                                }
                                else if (isPcm && bitsPerSample == 32)
                                {
                                    int* ip = (int*)dataPtr + (f * channels);
                                    for (int c = 0; c < channels; c++) mono += ip[c] / 2147483648f;
                                    mono /= channels;
                                }

                                lpBass += alphaBass * (mono - lpBass);
                                lpMid += alphaMid * (mono - lpMid);
                                float bassSample = lpBass;
                                float midSample = lpMid - lpBass;
                                float highSample = mono - lpMid;

                                sumSqTotal += mono * mono;
                                sumSqBass += bassSample * bassSample;
                                sumSqMid += midSample * midSample;
                                sumSqHigh += highSample * highSample;
                                sampleCount++;
                            }
                        }
                        else
                        {
                            sampleCount += (int)numFrames;
                        }

                        captureClient.ReleaseBuffer(numFrames);
                        hr = captureClient.GetNextPacketSize(out packetLength);
                        if (hr != 0) break;
                    }

                    long nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                    if (nowMs - lastEmitMs >= 28 && sampleCount > 0)
                    {
                        float rmsTotal = MathF.Sqrt((float)(sumSqTotal / sampleCount));
                        float rmsBass = MathF.Sqrt((float)(sumSqBass / sampleCount));
                        float rmsMid = MathF.Sqrt((float)(sumSqMid / sampleCount));
                        float rmsHigh = MathF.Sqrt((float)(sumSqHigh / sampleCount));

                        // Slowly decay peaks, never below noise-gate floor
                        peakTotal = MathF.Max(0.004f, MathF.Max(rmsTotal, peakTotal * 0.996f));
                        peakBass = MathF.Max(0.003f, MathF.Max(rmsBass, peakBass * 0.996f));
                        peakMid = MathF.Max(0.003f, MathF.Max(rmsMid, peakMid * 0.996f));
                        peakHigh = MathF.Max(0.002f, MathF.Max(rmsHigh, peakHigh * 0.996f));

                        bool gated = rmsTotal < 0.0005f;
                        float level = gated ? 0f : Math.Clamp(rmsTotal / peakTotal, 0f, 1f);
                        float bass = gated ? 0f : Math.Clamp(rmsBass / peakBass, 0f, 1f);
                        float mid = gated ? 0f : Math.Clamp(rmsMid / peakMid, 0f, 1f);
                        float high = gated ? 0f : Math.Clamp(rmsHigh / peakHigh, 0f, 1f);

                        float flux = MathF.Max(0f, bass - prevBass);
                        prevBass = bass;
                        bool beat = false;
                        if (bass > 0.24f && flux > MathF.Max(0.055f, avgFlux * 1.75f) && (nowMs - lastBeatMs) > 170)
                        {
                            beat = true;
                            lastBeatMs = nowMs;
                        }
                        avgFlux = avgFlux * 0.86f + flux * 0.14f;

                        if (level > 0.005f || !sentIdleZero)
                        {
                            sentIdleZero = level <= 0.005f;
                            _emit(new
                            {
                                type = "audio",
                                level = MathF.Round(level, 3),
                                bass = MathF.Round(bass, 3),
                                mid = MathF.Round(mid, 3),
                                high = MathF.Round(high, 3),
                                beat,
                                ts = nowMs
                            });
                        }

                        sumSqTotal = 0;
                        sumSqBass = 0;
                        sumSqMid = 0;
                        sumSqHigh = 0;
                        sampleCount = 0;
                        lastEmitMs = nowMs;
                    }
                }
            }
            catch (Exception ex)
            {
                EmitUnavailable(ex.Message);
                Thread.Sleep(2500);
            }
            finally
            {
                if (audioClient != null)
                {
                    try { audioClient.Stop(); } catch { }
                    try { Marshal.ReleaseComObject(audioClient); } catch { }
                }
                if (captureClient != null)
                {
                    try { Marshal.ReleaseComObject(captureClient); } catch { }
                }
                if (formatPtr != IntPtr.Zero)
                {
                    Marshal.FreeCoTaskMem(formatPtr);
                }
            }
        }
    }

    private void EmitUnavailable(string reason)
    {
        _emit(new { type = "audioStatus", available = false, reason });
    }

    public void Dispose()
    {
        _cts.Cancel();
        _thread?.Join(500);
        _cts.Dispose();
    }

    [StructLayout(LayoutKind.Sequential, Pack = 2)]
    private struct WAVEFORMATEX
    {
        public ushort wFormatTag;
        public ushort nChannels;
        public uint nSamplesPerSec;
        public uint nAvgBytesPerSec;
        public ushort nBlockAlign;
        public ushort wBitsPerSample;
        public ushort cbSize;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 2)]
    private struct WAVEFORMATEXTENSIBLE
    {
        public WAVEFORMATEX Format;
        public ushort wValidBitsPerSample;
        public uint dwChannelMask;
        public Guid SubFormat;
    }

    [ComImport]
    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice? ppEndpoint);
        [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice? ppDevice);
        [PreserveSig] int RegisterEndpointNotificationCallback(IntPtr pClient);
        [PreserveSig] int UnregisterEndpointNotificationCallback(IntPtr pClient);
    }

    [ComImport]
    [Guid("D666063F-1587-4E43-81F1-B948E807363F")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        [PreserveSig] int OpenPropertyStore(int stgmAccess, out IntPtr ppProperties);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
        [PreserveSig] int GetState(out int pdwState);
    }

    [ComImport]
    [Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioClient
    {
        [PreserveSig] int Initialize(int ShareMode, int StreamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr pFormat, IntPtr AudioSessionGuid);
        [PreserveSig] int GetBufferSize(out uint pNumBufferFrames);
        [PreserveSig] int GetStreamLatency(out long phnsLatency);
        [PreserveSig] int GetCurrentPadding(out uint pNumPaddingFrames);
        [PreserveSig] int IsFormatSupported(int ShareMode, IntPtr pFormat, out IntPtr ppClosestMatch);
        [PreserveSig] int GetMixFormat(out IntPtr ppDeviceFormat);
        [PreserveSig] int GetDevicePeriod(out long phnsDefaultDevicePeriod, out long phnsMinimumDevicePeriod);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr eventHandle);
        [PreserveSig] int GetService(ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
    }

    [ComImport]
    [Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr ppData, out uint pNumFramesToRead, out uint pdwFlags, out ulong pu64DevicePosition, out ulong pu64QPCPosition);
        [PreserveSig] int ReleaseBuffer(uint NumFramesRead);
        [PreserveSig] int GetNextPacketSize(out uint pNumFramesInNextPacket);
    }
}
