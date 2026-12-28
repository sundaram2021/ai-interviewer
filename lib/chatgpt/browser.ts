import type { Choice } from './model';

export class SessionError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type Grant = { ticket: string; expires: number };
export type Account = Grant & { account: string; registration?: string };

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
  return request<{ models: Choice[]; ticket: string }>('models', { ticket });
}

export async function login(signal: AbortSignal) {
  const popup = window.open(
    'about:blank',
    '_blank',
    'popup,width=540,height=720'
  );
  if (!popup) throw new Error('Allow pop-ups to sign in with ChatGPT.');
  popup.opener = null;
  try {
    const { url, state, transaction } = await request<{
      url: string;
      state: string;
      transaction: string;
    }>('start');
    const result = await new Promise<Record<string, string>>(
      (resolve, reject) => {
        const channel = new BroadcastChannel('chatgpt-' + state);
        const cancel = () => {
          channel.close();
          window.clearTimeout(timeout);
          signal.removeEventListener('abort', stop);
        };
        const timeout = window.setTimeout(() => {
          cancel();
          reject(new Error('Sign-in timed out. Please try again.'));
        }, 600_000);
        // Some providers isolate the popup, so window.closed is unreliable.
        const stop = () => {
          cancel();
          reject(new Error('Sign-in cancelled.'));
        };
        if (signal.aborted) return stop();
        signal.addEventListener('abort', stop, { once: true });
        channel.onmessage = ({ data }) => {
          if (data?.state !== state) return;
          cancel();
          resolve(data);
        };
        popup.location.replace(url);
      }
    );
    return await request<Account>('complete', { result, transaction });
  } finally {
    if (!popup.closed) popup.close();
  }
}
