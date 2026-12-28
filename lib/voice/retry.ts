export async function waitForRetry(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      window.clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

export async function postWithRetry(
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  timeout: number
) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      const result = await fetch(url, {
        ...init,
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
      });
      if (![408, 500, 502, 503, 504].includes(result.status) || attempt === 2)
        return result;
      await result.body?.cancel();
    } catch (error) {
      if (
        signal.aborted ||
        attempt === 2 ||
        (!(error instanceof TypeError) &&
          !(error instanceof DOMException && error.name === 'TimeoutError'))
      )
        throw error;
    }
    await waitForRetry(300 * (attempt + 1), signal);
  }
}
