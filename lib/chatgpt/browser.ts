import type { Choice } from './model';

export class SessionError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type Grant = { ticket: string; expires: number; end: number };
export type Account = Grant & { account: string };

export async function request<T>(
  action: string,
  data: object = {},
  keepalive = false
): Promise<T> {
  const response = await fetch('/api/chatgpt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...data }),
    cache: 'no-store',
    keepalive,
    signal: AbortSignal.timeout(25000),
  });
  const result = await response.json();
  if (!response.ok)
    throw new SessionError(
      result.error || 'ChatGPT is unavailable.',
      response.status
    );
  return result;
}

export function loadModels(ticket: string) {
  return request<{
    models: Choice[];
    ticket: string;
    account: string;
    end: number;
  }>('models', { ticket });
}

export type Challenge = { code: string; url: string; end: number };
type Poll = { transaction: string; interval: number };

function wait(ms: number, signal: AbortSignal) {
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

export async function loginDevice(
  signal: AbortSignal,
  show: (value: Challenge) => void
) {
  const start = await request<Challenge & Poll>('device', { consent: true });
  let { transaction, interval } = start;
  try {
    signal.throwIfAborted();
    if (new URL(start.url).origin !== 'https://auth.openai.com')
      throw new Error('Invalid sign-in address.');
    show({ code: start.code, url: start.url, end: start.end });
    while (Date.now() < start.end) {
      await wait(interval, signal);
      const result = await request<Account | Poll>('poll', { transaction });
      if ('ticket' in result) {
        transaction = '';
        if (signal.aborted)
          void request('logout', { ticket: result.ticket }, true).catch(
            () => {}
          );
        return result;
      }
      ({ transaction, interval } = result);
    }
    throw new Error('The code expired. Start sign-in again.');
  } finally {
    if (transaction)
      void request('cancel', { transaction }, true).catch(() => {});
  }
}
