const releaseUrl = 'https://registry.npmjs.org/@openai%2fcodex/latest';
const hour = 60 * 60 * 1000;

// Share one version lookup per worker, independent of account and model.
export function createCodexFetch(
  pin = process.env.CODEX_CLIENT_VERSION?.trim(),
  send: typeof fetch = (input, init) => fetch(input, init),
  now = Date.now
): typeof fetch {
  let version: string | undefined;
  let expires = 0;
  let pending: Promise<void> | undefined;

  async function refresh() {
    try {
      const response = await send(releaseUrl, {
        cache: 'no-store',
        signal: AbortSignal.timeout(2000),
      });
      if (!response.ok) return;
      const latest = (await response.json())?.version;
      if (typeof latest !== 'string' || !/^\d+\.\d+\.\d+$/.test(latest)) return;
      version = latest;
      expires = now() + hour;
    } catch {
      // Keep the last good version or the SDK default during registry outages.
    } finally {
      if (expires <= now()) expires = now() + 60_000;
    }
  }

  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!url.searchParams.has('client_version')) return send(input, init);

    if (!pin && now() >= expires) {
      pending ??= refresh().finally(() => {
        pending = undefined;
      });
      await pending;
    }
    const current = pin || version;
    if (current) url.searchParams.set('client_version', current);
    return send(input instanceof Request ? new Request(url, input) : url, {
      ...init,
      cache: 'no-store',
    });
  };
}
