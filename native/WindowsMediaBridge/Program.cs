using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Threading.Tasks;

namespace WindowsMediaBridge;

internal static class Program
{
    private static readonly object StdoutLock = new();
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private static void Emit(object payload)
    {
        string json = JsonSerializer.Serialize(payload, JsonOptions);
        lock (StdoutLock)
        {
            Console.Out.WriteLine(json);
            Console.Out.Flush();
        }
    }

    public static async Task Main()
    {
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        Console.InputEncoding = System.Text.Encoding.UTF8;

        using var smtc = new SmtcMonitor(Emit);
        using var audio = new WasapiLoopback(Emit);
        using var layerHelper = new WindowLayerHelper(Emit);

        Emit(new { type = "ready", version = "1.1.0" });

        await smtc.StartAsync();
        audio.Start();
        layerHelper.Start();

        while (true)
        {
            string? line = await Console.In.ReadLineAsync();
            if (line == null) break;
            line = line.Trim().TrimStart('\uFEFF');
            if (string.IsNullOrWhiteSpace(line)) continue;

            try
            {
                using var doc = JsonDocument.Parse(line);
                var root = doc.RootElement;
                string cmd = root.TryGetProperty("cmd", out var cmdProp) ? cmdProp.GetString() ?? "" : "";

                if (cmd == "quit") break;
                if (cmd == "refresh")
                {
                    await smtc.RefreshAsync(forceEmit: true);
                }
                else if (cmd == "selectSession")
                {
                    string? sessionId = root.TryGetProperty("id", out var idProp) ? idProp.GetString() : null;
                    await smtc.SelectSessionAsync(sessionId);
                }
                else if (cmd == "setDesktopBottomHwnds")
                {
                    var list = new List<long>();
                    if (root.TryGetProperty("hwnds", out var hwndsProp) && hwndsProp.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var el in hwndsProp.EnumerateArray())
                        {
                            if (el.ValueKind == JsonValueKind.Number && el.TryGetInt64(out long h))
                                list.Add(h);
                        }
                    }
                    layerHelper.SetDesktopBottomWindows(list);
                }
                else
                {
                    long? posMs = root.TryGetProperty("positionMs", out var posProp) && posProp.ValueKind == JsonValueKind.Number
                        ? posProp.GetInt64()
                        : null;
                    await smtc.HandleCommandAsync(cmd, posMs);
                }
            }
            catch (Exception ex)
            {
                Emit(new { type = "commandError", message = ex.Message });
            }
        }
    }
}
