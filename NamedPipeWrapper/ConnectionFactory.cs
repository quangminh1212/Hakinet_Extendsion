using System.IO.Pipes;
using System.Threading;

namespace NamedPipeWrapper
{
    internal static class ConnectionFactory
    {
        private static int _lastId;

        internal static NamedPipeConnection<TRead, TWrite> CreateConnection<TRead, TWrite>(PipeStream pipeStream)
            where TRead : class
            where TWrite : class
        {
            int id = Interlocked.Increment(ref _lastId);
            return new NamedPipeConnection<TRead, TWrite>(id, $"Client {id}", pipeStream);
        }
    }
}
