import { type Grant, request, SessionError } from './browser';

export const storageKey = 'ai-interviewer.login.v1';

export function savedGrant(): Grant | null {
  try {
    const data = localStorage.getItem(storageKey);
    if (!data) return null;
    const value = JSON.parse(data);
    if (
      typeof value?.ticket === 'string' &&
      Number.isFinite(value.expires) &&
      Number.isFinite(value.end) &&
      value.end > Date.now()
    ) {
      return { ticket: value.ticket, expires: value.expires, end: value.end };
    }
    localStorage.removeItem(storageKey);
  } catch {
    /* A browser can block storage. The in-memory login still works. */
  }
  return null;
}

export function sameLogin(a: Grant, b: Grant) {
  return a.ticket.split('.')[0] === b.ticket.split('.')[0];
}

export function remember({ ticket, expires, end }: Grant) {
  try {
    // The server requires a separate HttpOnly cookie to accept this sealed ticket.
    localStorage.setItem(storageKey, JSON.stringify({ ticket, expires, end }));
  } catch {
    /* Storage unavailable or full. */
  }
}

export function forgetGrant(session: Grant) {
  const stored = savedGrant();
  if (stored && sameLogin(stored, session)) {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* The server also expires the cookie. */
    }
  }
}

// A renewal rotates both the SDK credentials and the HttpOnly binding.
// Recheck after acquiring the lock in case a different tab just renewed.
export async function renew(session: Grant, stillActive: () => boolean) {
  const run = async () => {
    if (!stillActive()) throw new Error('Session ended.');
    const saved = savedGrant();
    if (saved && !sameLogin(saved, session))
      throw new SessionError('Account changed.', 401);
    if (saved && saved.expires > session.expires) Object.assign(session, saved);
    if (session.end <= Date.now())
      throw new SessionError('Session expired.', 401);
    if (session.expires === session.end || session.expires - Date.now() > 60000)
      return;
    const next = await request<Grant>('renew', { ticket: session.ticket });
    if (!stillActive()) throw new Error('Session ended.');
    Object.assign(session, next);
    const current = savedGrant();
    if (current && sameLogin(current, next)) remember(next);
  };
  if (navigator.locks) await navigator.locks.request(storageKey, run);
  else await run();
}
