using NamedPipeWrapper.IO;
using System;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Threading;

namespace NamedPipeWrapper
{
    internal static class PipeClientFactory
    {
        /// <summary>
        /// Maximum time to wait for pipe to exist (30 seconds).
        /// </summary>
        private const int MAX_WAIT_TIME_MS = 30000;

        internal static PipeStreamWrapper<TRead, TWrite> Connect<TRead, TWrite>(string pipeName)
            where TRead : class
            where TWrite : class
        {
            return new PipeStreamWrapper<TRead, TWrite>(CreateAndConnectPipe(pipeName));
        }

        internal static NamedPipeClientStream CreateAndConnectPipe(string pipeName, int timeout = 10)
        {
            string normalizedPath = Path.GetFullPath($"\\\\.\\pipe\\{pipeName}");
            int totalWaitTime = 0;
            
            while (!NamedPipeExists(normalizedPath))
            {
                Thread.Sleep(timeout);
                totalWaitTime += timeout;
                
                // Prevent infinite loop - throw exception after max wait time
                if (totalWaitTime >= MAX_WAIT_TIME_MS)
                {
                    throw new TimeoutException($"Pipe '{pipeName}' did not become available within {MAX_WAIT_TIME_MS}ms.");
                }
            }
            NamedPipeClientStream pipe = new NamedPipeClientStream(".", pipeName, PipeDirection.InOut, PipeOptions.Asynchronous | PipeOptions.WriteThrough);
            pipe.Connect(1000);
            return pipe;
        }

        private static bool NamedPipeExists(string pipeName)
        {
            try
            {
                bool exists = WaitNamedPipe(pipeName, -1);
                if (!exists)
                {
                    int error = Marshal.GetLastWin32Error();
                    if (error == 0 || error == 2)
                    {
                        return false;
                    }
                }
                return true;
            }
            catch (Exception)
            {
                return false;
            }
        }

        [DllImport("kernel32.dll",
            CharSet = CharSet.Unicode,
            EntryPoint = "WaitNamedPipeW",
            SetLastError = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool WaitNamedPipe(string name, int timeout);
    }
}
