import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EncryptJWT, jwtDecrypt } from 'jose';
import { cookies, headers } from 'next/headers';
import type { StoredSession } from '@opencoredev/loginwithchatgpt-server';

export class PlanError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}
export const expired = () =>
  new PlanError('Your ChatGPT session ended. Sign in again.', 401);
export const random = () => randomBytes(32).toString('base64url');
const digest = (value: string) =>
  createHash('sha256').update(value).digest('base64url');
export const appId = 'ai-interviewer';

export function sameSite(h: Headers) {
  const origin = h.get('origin');
  const host = h.get('host');
  const local = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(
    host || ''
  );
  if (
    !host ||
    !origin ||
    (origin !== 'https://' + host && !(local && origin === 'http://' + host)) ||
    (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin')
  ) {
    throw new PlanError('Please sign in from this site.', 403);
  }
  return origin;
}

let secret: string | undefined;
export function serverSecret() {
  if (!secret) {
    const configured =
      process.env.LWC_SECRET || process.env.CHATGPT_SESSION_SECRET;
    secret =
      configured && configured.length >= 32
        ? configured
        : readFileSync(
            join(process.cwd(), '.chatgpt-session-key'),
            'utf8'
          ).trim();
  }
  return secret;
}
function key() {
  return createHash('sha256')
    .update('tab:' + appId + ':' + serverSecret())
    .digest();
}

export type Session = {
  sdkCookie: string;
  record: StoredSession;
  end: number;
  allowed?: string[];
  lowEffort?: string[];
};

function cookieName(id: string, origin: string) {
  return (origin.startsWith('https:') ? '__Host-' : '') + appId + '-' + id;
}

// One sealed SDK record per login, plus an independent HttpOnly browser binding.
// A request can land on any worker of this build. No shared account store.
export async function seal(id: string, session: Session, rotate = true) {
  const origin = sameSite(await headers());
  const jar = await cookies();
  const name = cookieName(id, origin);
  const binding = rotate ? random() : jar.get(name)?.value;
  if (!binding || session.record.tokensPlain) throw expired();
  const ticket = await new EncryptJWT({ session, binding: digest(binding) })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuer(appId)
    .setAudience(origin + '/' + id)
    .setIssuedAt()
    .setExpirationTime(Math.floor(session.end / 1000))
    .encrypt(key());
  if (rotate)
    jar.set(name, binding, {
      httpOnly: true,
      secure: origin.startsWith('https:'),
      sameSite: 'strict',
      path: '/',
      maxAge: Math.max(0, Math.ceil((session.end - Date.now()) / 1000)),
    });
  return id + '.' + ticket;
}

export async function unseal(ticket: string) {
  const origin = sameSite(await headers());
  try {
    const id = ticket.slice(0, 43);
    if (!/^[\w-]{43}$/.test(id) || ticket[43] !== '.') throw expired();
    const binding = (await cookies()).get(cookieName(id, origin))?.value;
    if (!binding) throw expired();
    const { payload } = await jwtDecrypt<{ session: Session; binding: string }>(
      ticket.slice(44),
      key(),
      {
        issuer: appId,
        audience: origin + '/' + id,
        keyManagementAlgorithms: ['dir'],
        contentEncryptionAlgorithms: ['A256GCM'],
      }
    );
    if (payload.binding !== digest(binding)) throw expired();
    return { id, session: payload.session };
  } catch {
    throw expired();
  }
}

export async function forget(id: string) {
  const origin = sameSite(await headers());
  (await cookies()).set(cookieName(id, origin), '', {
    path: '/',
    secure: origin.startsWith('https:'),
    httpOnly: true,
    sameSite: 'strict',
    maxAge: 0,
  });
}

export async function readSession(ticket: string) {
  const { session } = await unseal(ticket);
  if (session.record.status !== 'authenticated' || !session.record.tokensCipher)
    throw expired();
  return session;
}
