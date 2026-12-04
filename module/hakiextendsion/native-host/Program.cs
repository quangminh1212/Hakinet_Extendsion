using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using NamedPipeWrapper;

namespace HakinetBrowserNativeHost;

internal static class Program
{
    private const int MaxNativeMessageBytes = 1024 * 1024;

    public static async Task Main()
    {
        using var input = Console.OpenStandardInput();
        using var output = Console.OpenStandardOutput();
        using var bridge = new ServiceBridge();

        while (true)
        {
            byte[]? payload;
            try
            {
                payload = ReadNativeMessage(input);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"[HakinetNativeHost] Invalid native message: {ex.Message}");
                break;
            }

            if (payload == null)
            {
                break;
            }

            NativeResponse response;
            try
            {
                var request = JsonSerializer.Deserialize<NativeRequest>(payload);
                response = request == null
                    ? NativeResponse.Failure("Empty native message")
                    : await bridge.ForwardAsync(request).ConfigureAwait(false);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"[HakinetNativeHost] Processing error: {ex.Message}");
                response = NativeResponse.Failure("Native host processing error");
            }

            WriteNativeMessage(output, response);
        }
    }

    private static byte[]? ReadNativeMessage(Stream input)
    {
        var lengthBuffer = new byte[sizeof(int)];
        var firstRead = ReadExactly(input, lengthBuffer, allowEndOfStream: true);
        if (!firstRead)
        {
            return null;
        }

        var length = BinaryPrimitives.ReadInt32LittleEndian(lengthBuffer);
        if (length <= 0 || length > MaxNativeMessageBytes)
        {
            throw new InvalidDataException($"Native message length {length} is outside the allowed range");
        }

        var payload = new byte[length];
        ReadExactly(input, payload, allowEndOfStream: false);
        return payload;
    }

    private static void WriteNativeMessage(Stream output, NativeResponse response)
    {
        var payload = JsonSerializer.SerializeToUtf8Bytes(response);
        var lengthBuffer = new byte[sizeof(int)];
        BinaryPrimitives.WriteInt32LittleEndian(lengthBuffer, payload.Length);
        output.Write(lengthBuffer, 0, lengthBuffer.Length);
        output.Write(payload, 0, payload.Length);
        output.Flush();
    }

    private static bool ReadExactly(Stream input, byte[] buffer, bool allowEndOfStream)
    {
        var offset = 0;
        while (offset < buffer.Length)
        {
            var read = input.Read(buffer, offset, buffer.Length - offset);
            if (read == 0)
            {
                if (allowEndOfStream && offset == 0)
                {
                    return false;
                }

                throw new EndOfStreamException("Native messaging stream ended mid-message");
            }

            offset += read;
        }

        return true;
    }
}

internal sealed class ServiceBridge : IDisposable
{
    private const int WebRequestCode = (int)IPC_CODE_REQUEST.WEB;
    private const int PipeConnectTimeoutMs = 3000;
    private const int IpcResponseTimeoutMs = 5000;

    private readonly object pipeGate = new();
    private readonly ConcurrentDictionary<string, TaskCompletionSource<IpcMessage>> pending = new();
    private NamedPipeClient<IpcMessage>? pipe;
    private volatile bool pipeConnected;
    private bool disposed;

    public async Task<NativeResponse> ForwardAsync(NativeRequest request)
    {
        // Focus-loss notices are acknowledged locally: agent-svc has no IPC code
        // for them yet, so nothing is forwarded over the pipe.
        if (string.Equals(request.Type, "focusLost", StringComparison.OrdinalIgnoreCase))
        {
            return new NativeResponse { Ok = true };
        }

        if (!string.Equals(request.Type, "activeTab", StringComparison.OrdinalIgnoreCase))
        {
            return NativeResponse.Failure("Unsupported native message type");
        }

        if (string.IsNullOrWhiteSpace(request.Url))
        {
            return NativeResponse.Failure("Active tab URL is empty");
        }

        var correlationId = Guid.NewGuid().ToString("N");
        var completion = new TaskCompletionSource<IpcMessage>(
            TaskCreationOptions.RunContinuationsAsynchronously);

        if (!EnsurePipeConnected())
        {
            return NativeResponse.Failure("agent-svc IPC pipe is not available");
        }

        pending[correlationId] = completion;
        try
        {
            pipe!.PushMessage(new IpcMessage
            {
                clientCode = WebRequestCode,
                clientMessage = request.Url,
                correlationId = correlationId
            });

            var finished = await Task.WhenAny(
                completion.Task,
                Task.Delay(IpcResponseTimeoutMs)).ConfigureAwait(false);

            if (finished != completion.Task)
            {
                pending.TryRemove(correlationId, out _);
                return NativeResponse.Failure("agent-svc IPC response timed out");
            }

            var response = await completion.Task.ConfigureAwait(false);
            return new NativeResponse
            {
                Ok = true,
                Url = request.Url,
                Blocked = response.serverCode == 1,
                ServerMessage = response.serverMessage ?? string.Empty
            };
        }
        catch (Exception ex)
        {
            pending.TryRemove(correlationId, out _);
            Console.Error.WriteLine($"[HakinetNativeHost] IPC forwarding failed: {ex.Message}");
            return NativeResponse.Failure("agent-svc IPC forwarding failed");
        }
        finally
        {
            pending.TryRemove(correlationId, out _);
        }
    }

    private bool EnsurePipeConnected()
    {
        if (pipeConnected && pipe != null)
        {
            return true;
        }

        lock (pipeGate)
        {
            if (pipeConnected && pipe != null)
            {
                return true;
            }

            DisposePipeNoLock();
            var candidate = new NamedPipeClient<IpcMessage>(Constants.PIPE_NAME)
            {
                AutoReconnect = false
            };
            candidate.Connected += (_, _) => pipeConnected = true;
            candidate.Disconnected += (_, _) =>
            {
                pipeConnected = false;
                FailPendingRequests("agent-svc IPC pipe disconnected");
            };
            candidate.ServerMessage += (_, args) =>
            {
                var response = args.Message;
                if (response != null &&
                    !string.IsNullOrWhiteSpace(response.correlationId) &&
                    pending.TryRemove(response.correlationId, out var completion))
                {
                    completion.TrySetResult(response);
                }
            };
            candidate.Error += (_, args) =>
                Console.Error.WriteLine($"[HakinetNativeHost] IPC error: {args.Exception?.Message}");

            try
            {
                candidate.Start();
                if (!candidate.WaitForConnection(PipeConnectTimeoutMs))
                {
                    candidate.Stop();
                    candidate.Dispose();
                    return false;
                }

                pipe = candidate;
                pipeConnected = true;
                return true;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"[HakinetNativeHost] IPC connect failed: {ex.Message}");
                try { candidate.Stop(); } catch { }
                candidate.Dispose();
                return false;
            }
        }
    }

    private void FailPendingRequests(string reason)
    {
        foreach (var item in pending)
        {
            if (pending.TryRemove(item.Key, out var completion))
            {
                completion.TrySetException(new IOException(reason));
            }
        }
    }

    private void DisposePipeNoLock()
    {
        pipeConnected = false;
        if (pipe == null)
        {
            return;
        }

        try { pipe.Stop(); } catch { }
        try { pipe.Dispose(); } catch { }
        pipe = null;
    }

    public void Dispose()
    {
        if (disposed)
        {
            return;
        }

        disposed = true;
        FailPendingRequests("Native host is shutting down");
        lock (pipeGate)
        {
            DisposePipeNoLock();
        }
    }
}

internal sealed class NativeRequest
{
    [JsonPropertyName("type")]
    public string? Type { get; set; }

    [JsonPropertyName("url")]
    public string? Url { get; set; }

    [JsonPropertyName("title")]
    public string? Title { get; set; }

    [JsonPropertyName("tabId")]
    public int TabId { get; set; }

    [JsonPropertyName("windowId")]
    public int WindowId { get; set; }

    [JsonPropertyName("browser")]
    public string? Browser { get; set; }
}

internal sealed class NativeResponse
{
    public bool Ok { get; set; }
    public string Url { get; set; } = string.Empty;
    public bool Blocked { get; set; }
    public string ServerMessage { get; set; } = string.Empty;
    public string Error { get; set; } = string.Empty;

    public static NativeResponse Failure(string error) => new()
    {
        Ok = false,
        Error = error
    };
}
