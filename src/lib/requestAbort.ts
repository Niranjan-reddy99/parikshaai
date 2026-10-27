/** Stop waiting when the caller cancels, including work that cannot itself be aborted. */
export function runWithAbort<T>(operation: () => Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('Request cancelled', 'AbortError'));
  if (!signal) return operation();
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', cancelled);
    const cancelled = () => {
      cleanup();
      reject(signal.reason ?? new DOMException('Request cancelled', 'AbortError'));
    };
    signal.addEventListener('abort', cancelled, { once: true });
    try {
      operation().then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}
