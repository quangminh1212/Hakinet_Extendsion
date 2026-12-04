using System.Diagnostics;
using System.Text;
using System.Text.Json;

/// <summary>E3: độ trễ theo kích thước url và thông lượng chuỗi thông điệp liên tiếp (máy chủ pipe giả).</summary>
internal sealed class PayloadTests
{
    private readonly string exe, outDir;
    public PayloadTests(string exe, string outDir) { this.exe = exe; this.outDir = outDir; }

    private static double Pct(double[] sorted, double p)
    {
        var rank = (int)Math.Ceiling(p / 100.0 * sorted.Length);
        return sorted[Math.Clamp(rank - 1, 0, sorted.Length - 1)];
    }

    private static Dictionary<string, object> Stats(double[] v)
    {
        var s = v.OrderBy(x => x).ToArray();
        var mean = s.Average();
        return new()
        {
            ["n"] = s.Length, ["min"] = Math.Round(s[0], 3), ["median"] = Math.Round(Pct(s, 50), 3), ["mean"] = Math.Round(mean, 3),
            ["p95"] = Math.Round(Pct(s, 95), 3), ["max"] = Math.Round(s[^1], 3),
            ["stddev"] = Math.Round(Math.Sqrt(s.Select(x => (x - mean) * (x - mean)).Average()), 3),
        };
    }

    private static double Ms(long ticks) => ticks * 1000.0 / Stopwatch.Frequency;

    // url được đệm bằng 'a' để tổng độ dài url đúng bằng urlBytes.
    private static string MakeUrl(int urlBytes)
    {
        const string prefix = "https://example.com/";
        return urlBytes <= prefix.Length ? prefix.Substring(0, urlBytes) : prefix + new string('a', urlBytes - prefix.Length);
    }

    public void Run(bool size, bool burst)
    {
        using var srv = new FakeAgentServer(); srv.Start();
        var path = Path.Combine(outDir, "native-host-payload.json");
        var doc = new Dictionary<string, object?>();
        if (File.Exists(path))
        {
            var old = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(File.ReadAllText(path));
            if (old != null) foreach (var kv in old) doc[kv.Key] = kv.Value;
        }
        doc["runAt"] = DateTimeOffset.Now.ToString("o");
        doc["environment"] = new
        {
            os = System.Runtime.InteropServices.RuntimeInformation.OSDescription,
            runtime = System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription,
            cpu = Environment.GetEnvironmentVariable("PROCESSOR_IDENTIFIER"),
            logicalProcessors = Environment.ProcessorCount,
        };
        doc["note"] = "Máy chủ pipe giả phản hồi tức thời; số liệu là độ trễ của tầng native host và pipe cục bộ, không phải của agent-svc thật.";

        if (size)
        {
            const int warm = 20;
            var urlSizes = new[] { 100, 1024, 4096, 16384, 65536, 262144, 524288, 1048000 };
            var rows = new List<object>();
            foreach (var us in urlSizes)
            {
                var samples = us <= 65536 ? 200 : 100;
                var url = MakeUrl(us);
                var payloadBytes = Encoding.UTF8.GetByteCount(JsonSerializer.Serialize(new { type = "activeTab", url, title = "t", tabId = 1, windowId = 1, browser = "chromium", timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }));
                if (payloadBytes > 1048576) throw new Exception("payload vượt 1 MiB ở urlBytes=" + us);
                var rt = new double[samples];
                using var h = new HostProc(exe);
                for (int i = 0; i < warm; i++) { h.SendRequest(url); if (!h.WaitResponseSpin(i, 30000)) throw new Exception("warm-up mất phản hồi"); }
                for (int i = 0; i < samples; i++)
                {
                    var t0 = Stopwatch.GetTimestamp();
                    h.SendRequest(url);
                    if (!h.WaitResponseSpin(warm + i, 30000)) throw new Exception($"mất phản hồi size={us} mẫu {i}");
                    rt[i] = Ms(Stopwatch.GetTimestamp() - t0);
                }
                var stray = h.StrayStdoutBytes(); var frames = h.FrameCount;
                h.Finish();
                var st = Stats(rt);
                st["urlBytes"] = us; st["payloadBytes"] = payloadBytes; st["warmup"] = warm; st["frames"] = frames; st["strayStdoutBytes"] = stray;
                rows.Add(st);
                Console.WriteLine($"size url={us}B payload={payloadBytes}B median={st["median"]}ms p95={st["p95"]}ms");
            }
            doc["sizeLatencyMs"] = rows;
        }

        if (burst)
        {
            const int warm = 200, count = 1000, runs = 5;
            var seq = new List<object>(); var pipe = new List<object>();
            for (int r = 0; r < runs; r++)
            {
                // (a) tuần tự: gửi một, chờ một
                using (var h = new HostProc(exe))
                {
                    for (int i = 0; i < warm; i++) { h.SendRequest("https://example.com/warm"); h.WaitResponseSpin(i, 15000); }
                    var t0 = Stopwatch.GetTimestamp();
                    for (int i = 0; i < count; i++) { h.SendRequest("https://example.com/s/" + i); if (!h.WaitResponseSpin(warm + i, 15000)) throw new Exception("burst tuần tự mất phản hồi " + i); }
                    var ms = Ms(Stopwatch.GetTimestamp() - t0);
                    var frames = h.FrameCount; var stray = h.StrayStdoutBytes(); h.Finish();
                    seq.Add(new { run = r + 1, totalMs = Math.Round(ms, 1), messagesPerSecond = Math.Round(count * 1000.0 / ms, 1), meanMsPerMessage = Math.Round(ms / count, 3), framesTotal = frames, strayStdoutBytes = stray });
                }
                // (b) đẩy liên tiếp: ghi cả 1000 khung vào stdin rồi chờ đủ phản hồi
                using (var h = new HostProc(exe))
                {
                    for (int i = 0; i < warm; i++) { h.SendRequest("https://example.com/warm"); h.WaitResponseSpin(i, 15000); }
                    var t0 = Stopwatch.GetTimestamp();
                    for (int i = 0; i < count; i++) h.SendRequest("https://example.com/p/" + i);
                    if (!h.WaitResponseSpin(warm + count - 1, 60000)) throw new Exception("burst đẩy liên tiếp thiếu phản hồi, frames=" + h.FrameCount);
                    var ms = Ms(Stopwatch.GetTimestamp() - t0);
                    var frames = h.FrameCount; var stray = h.StrayStdoutBytes(); h.Finish();
                    pipe.Add(new { run = r + 1, totalMs = Math.Round(ms, 1), messagesPerSecond = Math.Round(count * 1000.0 / ms, 1), meanMsPerMessage = Math.Round(ms / count, 3), framesTotal = frames, strayStdoutBytes = stray });
                }
            }
            doc["burst"] = new { messagesPerRun = count, warmup = warm, runs, sequential = seq, pipelined = pipe };
            Console.WriteLine(JsonSerializer.Serialize(doc["burst"]));
        }
        File.WriteAllText(path, JsonSerializer.Serialize(doc, new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));
    }
}
