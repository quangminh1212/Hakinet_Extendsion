using System.Buffers.Binary;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using NamedPipeWrapper;

// Cách dùng: NativeHostTests <đường dẫn HakinetBrowserNativeHost.exe> <thư mục kết quả> [tests|perf|size|burst|all]
internal static class Program
{
    public static int Main(string[] args)
    {
        if (args.Length < 2) { Console.Error.WriteLine("usage: NativeHostTests <host.exe> <resultsDir> [tests|perf|size|burst|all]"); return 2; }
        var hostExe = Path.GetFullPath(args[0]);
        var outDir = Path.GetFullPath(args[1]);
        var mode = args.Length > 2 ? args[2] : "all";
        Directory.CreateDirectory(outDir);
        if (mode is "tests" or "all") new FunctionalTests(hostExe, outDir).Run();
        if (mode is "perf" or "all") new PerfTests(hostExe, outDir).Run();
        if (mode is "size" or "burst" or "all") new PayloadTests(hostExe, outDir).Run(size: mode is "size" or "all", burst: mode is "burst" or "all");
        return 0;
    }
}

/// <summary>Máy chủ pipe giả: trả serverCode 1 nếu URL chứa "block", ngược lại 0; có thể im lặng hoặc trễ.</summary>
internal sealed class FakeAgentServer : IDisposable
{
    private NamedPipeServer<IpcMessage>? server;
    public volatile bool Silent;
    public volatile int DelayMs;
    public readonly List<IpcMessage> Received = new();
    public bool Running => server != null;

    public void Start()
    {
        server = new NamedPipeServer<IpcMessage>(Constants.PIPE_NAME);
        server.ClientMessage += (_, a) =>
        {
            lock (Received) Received.Add(a.Message);
            if (Silent) return;
            if (DelayMs > 0) Thread.Sleep(DelayMs);
            var blocked = (a.Message.clientMessage ?? "").Contains("block", StringComparison.OrdinalIgnoreCase);
            a.Connection.PushMessage(new IpcMessage
            {
                clientCode = a.Message.clientCode,
                serverCode = blocked ? 1 : 0,
                serverMessage = blocked ? "blocked-by-fake" : "ok-by-fake",
                correlationId = a.Message.correlationId,
            });
        };
        server.Start();
        Thread.Sleep(150);
    }

    public void Stop()
    {
        if (server == null) return;
        try { server.Stop(); } catch { }
        server = null;
        Thread.Sleep(150);
    }

    public IpcMessage[] Snapshot() { lock (Received) return Received.ToArray(); }
    public void Dispose() => Stop();
}

/// <summary>Tiến trình host chạy qua stdin/stdout theo giao thức Native Messaging.</summary>
internal sealed class HostProc : IDisposable
{
    public readonly Process P;
    private readonly Stream stdin;
    private readonly MemoryStream stdoutAll = new();
    private readonly List<byte[]> frames = new();
    private int parsedUpTo;
    private readonly object gate = new();
    private readonly Task pump;
    public readonly StringBuilder Stderr = new();
    public long StartTs;

    public HostProc(string exe)
    {
        var psi = new ProcessStartInfo(exe)
        {
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            UseShellExecute = false, CreateNoWindow = true,
        };
        StartTs = Stopwatch.GetTimestamp();
        P = Process.Start(psi)!;
        stdin = P.StandardInput.BaseStream;
        P.ErrorDataReceived += (_, e) => { if (e.Data != null) lock (Stderr) Stderr.AppendLine(e.Data); };
        P.BeginErrorReadLine();
        var so = P.StandardOutput.BaseStream;
        pump = Task.Run(() =>
        {
            var buf = new byte[65536];
            int n;
            try
            {
                while ((n = so.Read(buf, 0, buf.Length)) > 0)
                    lock (gate) { stdoutAll.Write(buf, 0, n); Parse(); }
            }
            catch { }
        });
    }

    private void Parse()
    {
        var data = stdoutAll.GetBuffer();
        var len = (int)stdoutAll.Length;
        while (len - parsedUpTo >= 4)
        {
            var l = BinaryPrimitives.ReadInt32LittleEndian(data.AsSpan(parsedUpTo, 4));
            if (l < 0 || len - parsedUpTo - 4 < l) break;
            frames.Add(data.AsSpan(parsedUpTo + 4, l).ToArray());
            parsedUpTo += 4 + l;
        }
    }

    public void WriteRaw(byte[] b) { stdin.Write(b, 0, b.Length); stdin.Flush(); }
    public static byte[] Frame(byte[] payload)
    {
        var f = new byte[4 + payload.Length];
        BinaryPrimitives.WriteInt32LittleEndian(f, payload.Length);
        payload.CopyTo(f, 4); return f;
    }
    public void SendJson(string json) => WriteRaw(Frame(Encoding.UTF8.GetBytes(json)));
    public void SendRequest(string url, string title = "t", string type = "activeTab")
        => SendJson(JsonSerializer.Serialize(new { type, url, title, tabId = 1, windowId = 1, browser = "chromium", timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }));
    public void CloseStdin() { try { stdin.Close(); } catch { } }

    /// <summary>Chờ khung phản hồi thứ index; trả JsonElement hoặc null nếu hết hạn.</summary>
    public JsonElement? WaitResponse(int index, int timeoutMs)
    {
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < timeoutMs)
        {
            lock (gate) if (frames.Count > index) return JsonDocument.Parse(frames[index]).RootElement.Clone();
            Thread.Sleep(1);
        }
        return null;
    }
    public bool WaitExit(int ms) => P.WaitForExit(ms);
    public int FrameCount { get { lock (gate) return frames.Count; } }
    /// <summary>Số byte stdout không thuộc khung hợp lệ nào (phải bằng 0 nếu stdout sạch).</summary>
    public int StrayStdoutBytes() { lock (gate) return (int)stdoutAll.Length - parsedUpTo; }
    public int StdoutBytes() { lock (gate) return (int)stdoutAll.Length; }
    public string StderrText() { lock (Stderr) return Stderr.ToString().Trim(); }
    public void Finish()
    {
        CloseStdin();
        if (!P.WaitForExit(8000)) { try { P.Kill(true); } catch { } }
        try { pump.Wait(2000); } catch { }
        P.WaitForExit();
    }
    public void Dispose() { try { if (!P.HasExited) P.Kill(true); } catch { } P.Dispose(); }
}

internal sealed record CaseResult(string Id, string Goal, string Input, string Expected, string Actual, bool Pass, double ElapsedMs, string Notes);

internal sealed class FunctionalTests
{
    private readonly string exe, outDir;
    private readonly List<CaseResult> results = new();
    private FakeAgentServer srv = new();
    public FunctionalTests(string exe, string outDir) { this.exe = exe; this.outDir = outDir; }

    private static string Str(JsonElement? e, string name)
        => e is { } x && x.TryGetProperty(name, out var v) ? (v.ValueKind == JsonValueKind.String ? v.GetString()! : v.ToString()) : "<none>";
    private static string Fmt(JsonElement? e) => e is { } x ? x.GetRawText() : "<không có phản hồi>";

    private void Case(string id, string goal, string input, string expected, Func<(bool ok, string actual, string notes)> body)
    {
        var sw = Stopwatch.StartNew();
        (bool ok, string actual, string notes) r;
        try { r = body(); } catch (Exception ex) { r = (false, "ngoại lệ trong bộ kiểm thử: " + ex.Message, ""); }
        sw.Stop();
        results.Add(new CaseResult(id, goal, input, expected, r.actual, r.ok, Math.Round(sw.Elapsed.TotalMilliseconds, 1), r.notes));
        Console.WriteLine($"{(r.ok ? "PASS" : "FAIL")} {id} ({sw.ElapsedMilliseconds} ms) {r.actual}");
    }

    private void EnsureServer(bool on)
    {
        if (on && !srv.Running) { srv = new FakeAgentServer(); srv.Start(); }
        if (!on && srv.Running) { srv.Stop(); srv = new FakeAgentServer(); }
    }

    /// <summary>Chạy một ca một thông điệp: gửi, đọc phản hồi, đóng stdin, kiểm tra stdout sạch và thoát mã 0.</summary>
    private (JsonElement? resp, string stdoutNote, bool clean, int exit) OneShot(Action<HostProc> send, int timeoutMs = 9000)
    {
        using var h = new HostProc(exe);
        send(h);
        var r = h.WaitResponse(0, timeoutMs);
        h.Finish();
        var clean = h.StrayStdoutBytes() == 0;
        return (r, $"stdout={h.StdoutBytes()}B stray={h.StrayStdoutBytes()}B stderr=\"{h.StderrText()}\"", clean, h.P.ExitCode);
    }

    public void Run()
    {
        EnsureServer(true);

        Case("NH-01", "Thông điệp hợp lệ, serverCode=0 trả Ok và Blocked=false", "activeTab, https://example.com/a", "Ok=true, Blocked=false, Url được lặp lại, Error rỗng", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendRequest("https://example.com/a"));
            var ok = Str(r, "Ok") == "True" && Str(r, "Blocked") == "False" && Str(r, "Url") == "https://example.com/a" && Str(r, "Error") == "" && Str(r, "ServerMessage") == "ok-by-fake" && clean && ex == 0;
            return (ok, Fmt(r), n);
        });
        Case("NH-02", "serverCode=1 trả Blocked=true", "activeTab, https://block.example/x", "Ok=true, Blocked=true", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendRequest("https://block.example/x"));
            return (Str(r, "Ok") == "True" && Str(r, "Blocked") == "True" && Str(r, "ServerMessage") == "blocked-by-fake" && clean, Fmt(r), n);
        });
        Case("NH-03", "Gói IpcMessage gửi tới agent: clientCode=WEB(7), clientMessage=URL, correlationId 32 ký tự hex", "https://example.com/ipc", "clientCode=7, clientMessage khớp URL, correlationId dạng Guid N", () =>
        {
            var before = srv.Snapshot().Length;
            var (r, n, clean, ex) = OneShot(h => h.SendRequest("https://example.com/ipc"));
            var got = srv.Snapshot().Skip(before).FirstOrDefault();
            var ok = got != null && got.clientCode == (int)IPC_CODE_REQUEST.WEB && got.clientCode == 7 && got.clientMessage == "https://example.com/ipc"
                     && got.correlationId?.Length == 32 && got.correlationId.All(Uri.IsHexDigit);
            return (ok, got == null ? "máy chủ không nhận gì" : $"clientCode={got.clientCode}, clientMessage={got.clientMessage}, correlationId.Length={got.correlationId?.Length}", n);
        });
        Case("NH-04", "Thông điệp đầy đủ như service worker gửi (có timestamp, trường lạ được bỏ qua)", "JSON 7 trường + trường lạ", "Ok=true", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendJson("{\"type\":\"activeTab\",\"url\":\"https://a.com/\",\"title\":\"A\",\"tabId\":5,\"windowId\":2,\"browser\":\"chromium\",\"timestamp\":1760000000000,\"extra\":{\"x\":1}}"));
            return (Str(r, "Ok") == "True" && clean, Fmt(r), n);
        });
        Case("NH-05", "type sai bị từ chối", "type=\"other\"", "Ok=false, Error=Unsupported native message type", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendRequest("https://a.com/", type: "other"));
            return (Str(r, "Ok") == "False" && Str(r, "Error") == "Unsupported native message type" && clean, Fmt(r), n);
        });
        Case("NH-29", "type=focusLost được ghi nhận cục bộ, không chuyển qua pipe", "type=\"focusLost\" (không có url)", "Ok=true và máy chủ giả không nhận thêm IpcMessage", () =>
        {
            var before = srv.Snapshot().Length;
            var (r, n, clean, ex) = OneShot(h => h.SendJson("{\"type\":\"focusLost\",\"browser\":\"chromium\",\"timestamp\":1760000000000}"));
            var forwarded = srv.Snapshot().Length - before;
            return (Str(r, "Ok") == "True" && forwarded == 0 && clean, Fmt(r) + $", chuyển tiếp={forwarded}", n);
        });
        Case("NH-06", "type không phân biệt hoa thường (OrdinalIgnoreCase)", "type=\"ACTIVETAB\"", "Ok=true", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendRequest("https://a.com/", type: "ACTIVETAB"));
            return (Str(r, "Ok") == "True" && clean, Fmt(r), n);
        });
        Case("NH-07", "url rỗng bị từ chối", "url=\"\"", "Ok=false, Error=Active tab URL is empty", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendRequest(""));
            return (Str(r, "Ok") == "False" && Str(r, "Error") == "Active tab URL is empty" && clean, Fmt(r), n);
        });
        Case("NH-08", "url chỉ gồm khoảng trắng bị từ chối", "url=\"   \"", "Ok=false, Error=Active tab URL is empty", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendRequest("   "));
            return (Str(r, "Ok") == "False" && Str(r, "Error") == "Active tab URL is empty" && clean, Fmt(r), n);
        });
        Case("NH-09", "Thiếu trường url bị từ chối", "{\"type\":\"activeTab\"}", "Ok=false, Error=Active tab URL is empty", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendJson("{\"type\":\"activeTab\"}"));
            return (Str(r, "Ok") == "False" && Str(r, "Error") == "Active tab URL is empty" && clean, Fmt(r), n);
        });
        Case("NH-10", "JSON hỏng trả lỗi xử lý, tiến trình vẫn tiếp tục phục vụ thông điệp sau", "\"{not json\" rồi thông điệp hợp lệ", "phản hồi 1: Ok=false; phản hồi 2: Ok=true", () =>
        {
            using var h = new HostProc(exe);
            h.SendJson("{not json"); var r1 = h.WaitResponse(0, 5000);
            h.SendRequest("https://example.com/after"); var r2 = h.WaitResponse(1, 9000);
            h.Finish();
            var ok = Str(r1, "Ok") == "False" && Str(r1, "Error") == "Native host processing error" && Str(r2, "Ok") == "True" && h.StrayStdoutBytes() == 0;
            return (ok, Fmt(r1) + " | " + Fmt(r2), $"stderr=\"{h.StderrText()}\"");
        });
        Case("NH-11", "JSON literal null trả lỗi thông điệp rỗng", "payload \"null\"", "Ok=false, Error=Empty native message", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendJson("null"));
            return (Str(r, "Ok") == "False" && Str(r, "Error") == "Empty native message" && clean, Fmt(r), n);
        });
        Case("NH-12", "Độ dài 0: host dừng, không phản hồi, không ghi rác ra stdout", "4 byte độ dài = 0", "thoát mã 0, stdout 0 byte", () =>
        {
            using var h = new HostProc(exe);
            h.WriteRaw(new byte[4]); var exited = h.WaitExit(5000); h.Finish();
            return (exited && h.P.ExitCode == 0 && h.StdoutBytes() == 0, $"exited={exited}, exit={h.P.ExitCode}, stdout={h.StdoutBytes()}B", $"stderr=\"{h.StderrText()}\"");
        });
        Case("NH-13", "Độ dài vượt 1 MiB (1048577): host dừng, không đọc payload", "độ dài 1048577", "thoát mã 0, stdout 0 byte, stderr nêu lỗi độ dài", () =>
        {
            using var h = new HostProc(exe);
            var b = new byte[4]; BinaryPrimitives.WriteInt32LittleEndian(b, 1024 * 1024 + 1); h.WriteRaw(b);
            var exited = h.WaitExit(5000); h.Finish();
            var ok = exited && h.P.ExitCode == 0 && h.StdoutBytes() == 0 && h.StderrText().Contains("outside the allowed range");
            return (ok, $"exited={exited}, exit={h.P.ExitCode}, stdout={h.StdoutBytes()}B", $"stderr=\"{h.StderrText()}\"");
        });
        Case("NH-14", "Độ dài âm (0xFFFFFFFF): host dừng", "độ dài = -1", "thoát mã 0, stdout 0 byte", () =>
        {
            using var h = new HostProc(exe);
            h.WriteRaw(new byte[] { 0xFF, 0xFF, 0xFF, 0xFF }); var exited = h.WaitExit(5000); h.Finish();
            return (exited && h.P.ExitCode == 0 && h.StdoutBytes() == 0, $"exited={exited}, exit={h.P.ExitCode}, stdout={h.StdoutBytes()}B", $"stderr=\"{h.StderrText()}\"");
        });
        Case("NH-15", "Payload đúng 1 MiB (biên trên) được chấp nhận", "JSON hợp lệ dài đúng 1048576 byte (url ~1 MiB)", "Ok=true (hoặc lỗi chuyển tiếp có kiểm soát), không treo", () =>
        {
            const int total = 1024 * 1024;
            var prefix = "{\"type\":\"activeTab\",\"url\":\"https://example.com/"; var suffix = "\"}";
            var pad = new string('a', total - prefix.Length - suffix.Length);
            var payload = Encoding.UTF8.GetBytes(prefix + pad + suffix);
            var (r, n, clean, ex) = OneShot(h => h.WriteRaw(HostProc.Frame(payload)), 20000);
            return (payload.Length == total && r != null && clean, $"payload={payload.Length}B; {Fmt(r).Substring(0, Math.Min(120, Fmt(r).Length))}", n);
        });
        Case("NH-16", "Luồng bị cắt giữa payload: host dừng, không phản hồi", "độ dài 100 nhưng chỉ có 10 byte rồi đóng stdin", "thoát mã 0, stdout 0 byte, stderr báo kết thúc giữa thông điệp", () =>
        {
            using var h = new HostProc(exe);
            var b = new byte[14]; BinaryPrimitives.WriteInt32LittleEndian(b, 100); h.WriteRaw(b); h.CloseStdin();
            var exited = h.WaitExit(5000); h.Finish();
            return (exited && h.P.ExitCode == 0 && h.StdoutBytes() == 0 && h.StderrText().Contains("mid-message"), $"exited={exited}, exit={h.P.ExitCode}, stdout={h.StdoutBytes()}B", $"stderr=\"{h.StderrText()}\"");
        });
        Case("NH-17", "Luồng bị cắt giữa 4 byte độ dài (2 byte): host dừng", "2 byte rồi đóng stdin", "thoát mã 0, stdout 0 byte", () =>
        {
            using var h = new HostProc(exe);
            h.WriteRaw(new byte[] { 5, 0 }); h.CloseStdin();
            var exited = h.WaitExit(5000); h.Finish();
            return (exited && h.P.ExitCode == 0 && h.StdoutBytes() == 0, $"exited={exited}, exit={h.P.ExitCode}, stdout={h.StdoutBytes()}B", $"stderr=\"{h.StderrText()}\"");
        });
        Case("NH-18", "EOF sạch (đóng stdin ngay): host thoát mã 0, không ghi gì", "đóng stdin, không gửi gì", "thoát mã 0, stdout 0 byte, stderr rỗng", () =>
        {
            using var h = new HostProc(exe);
            h.CloseStdin(); var exited = h.WaitExit(5000); h.Finish();
            return (exited && h.P.ExitCode == 0 && h.StdoutBytes() == 0 && h.StderrText() == "", $"exited={exited}, exit={h.P.ExitCode}, stdout={h.StdoutBytes()}B", $"stderr=\"{h.StderrText()}\"");
        });
        Case("NH-19", "Nhiều thông điệp liên tiếp trong một tiến trình, thứ tự phản hồi đúng (50 thông điệp xen kẽ chặn/không chặn)", "50 yêu cầu, URL chẵn chứa 'block'", "50 phản hồi theo thứ tự, Blocked khớp, một lần kết nối pipe", () =>
        {
            using var h = new HostProc(exe);
            var before = srv.Snapshot().Length;
            for (int i = 0; i < 50; i++)
            {
                h.SendRequest(i % 2 == 0 ? $"https://block.example/{i}" : $"https://ok.example/{i}");
                var r = h.WaitResponse(i, 8000);
                if (r == null || Str(r, "Blocked") != (i % 2 == 0 ? "True" : "False") || Str(r, "Url") != (i % 2 == 0 ? $"https://block.example/{i}" : $"https://ok.example/{i}"))
                { h.Finish(); return (false, $"sai ở thông điệp {i}: {Fmt(r)}", ""); }
            }
            h.Finish();
            return (h.StrayStdoutBytes() == 0 && h.FrameCount == 50 && h.P.ExitCode == 0, $"50/50 đúng, frames={h.FrameCount}, stray={h.StrayStdoutBytes()}B", $"máy chủ nhận {srv.Snapshot().Length - before} gói");
        });
        Case("NH-20", "Tiếng Việt/Unicode trong URL và title đi nguyên vẹn tới agent và trả lại", "url=https://vi.wikipedia.org/wiki/Việt_Nam_😀, title=Tiêu đề", "máy chủ nhận đúng chuỗi, Url phản hồi giống hệt", () =>
        {
            var url = "https://vi.wikipedia.org/wiki/Việt_Nam_😀_ặỡ";
            var before = srv.Snapshot().Length;
            var (r, n, clean, ex) = OneShot(h => h.SendRequest(url, title: "Tiêu đề trang – Hà Nội"));
            var got = srv.Snapshot().Skip(before).FirstOrDefault();
            return (Str(r, "Url") == url && got?.clientMessage == url && clean, $"echo={Str(r, "Url")}; agent={got?.clientMessage}", n);
        });
        Case("NH-21", "URL không có scheme vẫn được chuyển tiếp (host không kiểm tra định dạng URL)", "url=\"khong-phai-url\"", "Ok=true (ghi nhận hành vi)", () =>
        {
            var (r, n, clean, ex) = OneShot(h => h.SendRequest("khong-phai-url"));
            return (Str(r, "Ok") == "True" && clean, Fmt(r), n);
        });
        Case("NH-22", "Hai khung ghi liền trong một lần ghi (gộp gói) đều được trả lời", "2 khung trong một WriteRaw", "2 phản hồi đúng thứ tự", () =>
        {
            using var h = new HostProc(exe);
            var a = HostProc.Frame(Encoding.UTF8.GetBytes("{\"type\":\"activeTab\",\"url\":\"https://block.example/1\"}"));
            var b = HostProc.Frame(Encoding.UTF8.GetBytes("{\"type\":\"activeTab\",\"url\":\"https://ok.example/2\"}"));
            h.WriteRaw(a.Concat(b).ToArray());
            var r1 = h.WaitResponse(0, 8000); var r2 = h.WaitResponse(1, 8000); h.Finish();
            return (Str(r1, "Blocked") == "True" && Str(r2, "Blocked") == "False" && h.StrayStdoutBytes() == 0, Fmt(r1) + " | " + Fmt(r2), "");
        });
        Case("NH-23", "Khung bị phân mảnh từng byte vẫn được ghép đúng", "ghi từng byte một", "Ok=true", () =>
        {
            using var h = new HostProc(exe);
            var f = HostProc.Frame(Encoding.UTF8.GetBytes("{\"type\":\"activeTab\",\"url\":\"https://example.com/frag\"}"));
            foreach (var by in f) { h.WriteRaw(new[] { by }); }
            var r = h.WaitResponse(0, 8000); h.Finish();
            return (Str(r, "Ok") == "True" && Str(r, "Url") == "https://example.com/frag" && h.StrayStdoutBytes() == 0, Fmt(r), "");
        });
        Case("NH-24", "Không có thông điệp nào bị chặn bởi stderr: chẩn đoán đi stderr, stdout chỉ chứa khung giao thức", "chuỗi hỗn hợp lỗi/hợp lệ", "stdout toàn khung hợp lệ (stray=0), stderr có nhật ký lỗi", () =>
        {
            using var h = new HostProc(exe);
            h.SendJson("{bad"); h.WaitResponse(0, 5000); h.SendRequest("https://ok.example/"); h.WaitResponse(1, 9000); h.SendRequest("", "x"); h.WaitResponse(2, 5000);
            h.Finish();
            return (h.StrayStdoutBytes() == 0 && h.FrameCount == 3 && h.StderrText().Contains("[HakinetNativeHost]"), $"frames={h.FrameCount}, stray={h.StrayStdoutBytes()}B", $"stderr=\"{h.StderrText().Replace("\r", "").Replace("\n", " / ")}\"");
        });
        Case("NH-25", "Máy chủ không phản hồi: hết hạn sau khoảng 5 giây, trả lỗi, host vẫn sống", "máy chủ im lặng; 1 yêu cầu rồi 1 yêu cầu tiếp", "Ok=false, Error=agent-svc IPC response timed out, 4.8-6.5 s", () =>
        {
            srv.Silent = true;
            using var h = new HostProc(exe);
            h.SendRequest("https://example.com/silent");
            var sw = Stopwatch.StartNew(); var r = h.WaitResponse(0, 12000); sw.Stop();
            srv.Silent = false;
            h.SendRequest("https://example.com/after-silent"); var r2 = h.WaitResponse(1, 12000);
            h.Finish();
            var ok = Str(r, "Error") == "agent-svc IPC response timed out" && sw.ElapsedMilliseconds is >= 4800 and <= 6500 && Str(r2, "Ok") == "True" && h.StrayStdoutBytes() == 0;
            return (ok, $"{Fmt(r)} sau {sw.ElapsedMilliseconds} ms; thông điệp kế: {Str(r2, "Ok")}", "");
        });

        // --- Các ca cần tắt máy chủ pipe ---
        EnsureServer(false);
        Case("NH-26", "Pipe agent-svc không tồn tại: trả lỗi sau thời gian chờ kết nối (<= 3 s cộng chi phí khởi tạo)", "máy chủ pipe tắt", "Ok=false, Error=agent-svc IPC pipe is not available", () =>
        {
            using var h = new HostProc(exe);
            h.SendRequest("https://example.com/nopipe");
            var sw = Stopwatch.StartNew(); var r = h.WaitResponse(0, 12000); sw.Stop();
            h.Finish();
            var ok = Str(r, "Error") == "agent-svc IPC pipe is not available" && Str(r, "Ok") == "False" && h.StrayStdoutBytes() == 0;
            return (ok, $"{Fmt(r)}", $"thời gian từ gửi tới phản hồi = {sw.ElapsedMilliseconds} ms (gồm khởi động tiến trình .NET); stderr=\"{h.StderrText()}\"");
        });
        Case("NH-27", "Pipe có mặt sau khi lỗi: cùng tiến trình tự kết nối lại ở thông điệp sau", "lỗi rồi bật máy chủ, gửi lại", "phản hồi 1 Ok=false; phản hồi 2 Ok=true", () =>
        {
            using var h = new HostProc(exe);
            h.SendRequest("https://example.com/1"); var r1 = h.WaitResponse(0, 12000);
            EnsureServer(true);
            h.SendRequest("https://example.com/2"); var r2 = h.WaitResponse(1, 12000);
            h.Finish();
            return (Str(r1, "Ok") == "False" && Str(r2, "Ok") == "True" && h.StrayStdoutBytes() == 0, Fmt(r1) + " | " + Fmt(r2), "");
        });
        Case("NH-28", "Máy chủ ngắt giữa chừng: thông điệp sau báo lỗi, bật lại thì phục hồi", "gửi, tắt máy chủ, gửi, bật máy chủ, gửi", "Ok: true, false, true", () =>
        {
            using var h = new HostProc(exe);
            h.SendRequest("https://example.com/a"); var r1 = h.WaitResponse(0, 12000);
            EnsureServer(false); Thread.Sleep(300);
            h.SendRequest("https://example.com/b"); var r2 = h.WaitResponse(1, 15000);
            EnsureServer(true);
            h.SendRequest("https://example.com/c"); var r3 = h.WaitResponse(2, 15000);
            h.Finish();
            var seq = $"{Str(r1, "Ok")},{Str(r2, "Ok")},{Str(r3, "Ok")}";
            return (seq == "True,False,True" && h.StrayStdoutBytes() == 0, seq + " | lỗi giữa: " + Str(r2, "Error"), "");
        });

        srv.Stop();
        var doc = new
        {
            hostExe = exe,
            total = results.Count,
            passed = results.Count(r => r.Pass),
            failed = results.Count(r => !r.Pass),
            cases = results,
        };
        File.WriteAllText(Path.Combine(outDir, "native-host-tests.json"), JsonSerializer.Serialize(doc, new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }), new UTF8Encoding(false));
        Console.WriteLine($"native-host tests: total={doc.total} passed={doc.passed} failed={doc.failed}");
    }
}

internal sealed class PerfTests
{
    private readonly string exe, outDir;
    public PerfTests(string exe, string outDir) { this.exe = exe; this.outDir = outDir; }

    private static double Pct(double[] sorted, double p)
    {
        // Phân vị theo phương pháp nearest-rank
        var rank = (int)Math.Ceiling(p / 100.0 * sorted.Length);
        return sorted[Math.Clamp(rank - 1, 0, sorted.Length - 1)];
    }
    private static object Stats(double[] v)
    {
        var s = v.OrderBy(x => x).ToArray();
        return new
        {
            n = s.Length, min = Math.Round(s[0], 3), median = Math.Round(Pct(s, 50), 3), mean = Math.Round(s.Average(), 3),
            p95 = Math.Round(Pct(s, 95), 3), p99 = Math.Round(Pct(s, 99), 3), max = Math.Round(s[^1], 3),
            stddev = Math.Round(Math.Sqrt(s.Select(x => (x - s.Average()) * (x - s.Average())).Average()), 3),
        };
    }
    private static double Ms(long ticks) => ticks * 1000.0 / Stopwatch.Frequency;

    public void Run()
    {
        using var srv = new FakeAgentServer(); srv.Start();
        const int warm = 200, samples = 1000, coldRuns = 20;

        // 1) Độ trễ khứ hồi sau khởi động nóng + bộ nhớ làm việc
        var rt = new double[samples];
        long wsAfter, privAfter, peakWs, wsBefore;
        using (var h = new HostProc(exe))
        {
            for (int i = 0; i < warm; i++) { h.SendRequest("https://example.com/warm"); h.WaitResponse(i, 8000); }
            h.P.Refresh(); wsBefore = h.P.WorkingSet64;
            for (int i = 0; i < samples; i++)
            {
                var t0 = Stopwatch.GetTimestamp();
                h.SendRequest(i % 10 == 0 ? $"https://block.example/{i}" : $"https://example.com/p/{i}");
                var r = h.WaitResponseSpin(warm + i, 8000);
                var t1 = Stopwatch.GetTimestamp();
                if (!r) throw new Exception("mất phản hồi ở mẫu " + i);
                rt[i] = Ms(t1 - t0);
            }
            h.P.Refresh(); wsAfter = h.P.WorkingSet64; privAfter = h.P.PrivateMemorySize64; peakWs = h.P.PeakWorkingSet64;
            h.Finish();
        }

        // 2) Khởi động nguội: tiến trình mới -> phản hồi đầu tiên
        var cold = new double[coldRuns];
        for (int i = 0; i < coldRuns; i++)
        {
            using var h = new HostProc(exe);
            h.SendRequest("https://example.com/cold");
            if (!h.WaitResponseSpin(0, 15000)) throw new Exception("khởi động nguội thất bại lần " + i);
            cold[i] = Ms(Stopwatch.GetTimestamp() - h.StartTs);
            h.Finish();
            Thread.Sleep(200);
        }

        // 3) Bộ nhớ làm việc khi nhàn rỗi ngay sau khởi động (sau thông điệp đầu tiên)
        long wsFirst;
        using (var h = new HostProc(exe))
        {
            h.SendRequest("https://example.com/first"); h.WaitResponse(0, 15000); h.P.Refresh(); wsFirst = h.P.WorkingSet64; h.Finish();
        }

        var doc = new
        {
            note = "Máy chủ pipe giả phản hồi tức thời; số liệu không phản ánh độ trễ của agent-svc thật.",
            roundTripMs = Stats(rt),
            roundTripConfig = new { warmup = warm, samples, blockedFraction = 0.1 },
            coldStartMs = Stats(cold),
            coldStartRaw = cold.Select(x => Math.Round(x, 1)).ToArray(),
            memory = new
            {
                workingSetAfterFirstMessageMiB = Math.Round(wsFirst / 1048576.0, 2),
                workingSetAfterWarmupMiB = Math.Round(wsBefore / 1048576.0, 2),
                workingSetAfter1200MessagesMiB = Math.Round(wsAfter / 1048576.0, 2),
                privateBytesAfterMiB = Math.Round(privAfter / 1048576.0, 2),
                peakWorkingSetMiB = Math.Round(peakWs / 1048576.0, 2),
            },
            rawRoundTripMs = rt.Select(x => Math.Round(x, 3)).ToArray(),
        };
        File.WriteAllText(Path.Combine(outDir, "native-host-perf.json"), JsonSerializer.Serialize(doc, new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));
        Console.WriteLine(JsonSerializer.Serialize(new { doc.roundTripMs, doc.coldStartMs, doc.memory }, new JsonSerializerOptions { WriteIndented = true }));
    }
}

internal static class HostProcExt
{
    /// <summary>Chờ khung thứ index bằng vòng lặp bận để giảm sai số định thời.</summary>
    public static bool WaitResponseSpin(this HostProc h, int index, int timeoutMs)
    {
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < timeoutMs)
        {
            if (h.FrameCount > index) return true;
            Thread.SpinWait(50);
        }
        return false;
    }
}
