import { createHash, randomBytes } from 'node:crypto';
import { EncryptJWT, jwtDecrypt, type JWTPayload } from 'jose';
import { cookies } from 'next/headers';

export class PlanError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const expired = () =>
  new PlanError('Your ChatGPT session ended. Sign in again.', 401);
export const random = () => randomBytes(32).toString('base64url');
export const digest = (value: string) =>
  createHash('sha256').update(value).digest('base64url');
export const appName = 'AI Interviewer';
export const origin = process.env.CHATGPT_ORIGIN?.replace(/\/$/, '') || '';
const cookieName = (id: string) =>
  (origin.startsWith('https:') ? '__Host-' : '') + 'interviewer-' + id;

function key() {
  const secret = process.env.CHATGPT_SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new PlanError('ChatGPT sign-in needs server configuration.', 503);
  return createHash('sha256').update(secret).digest();
}

export type Session = {
  allowed?: string[];
  access: string;
  refresh?: string;
  clientId: string;
  subject: string;
  expires: number;
  end: number;
};

// Neither half authenticates a request alone. The encrypted half lives only
// in the initiating tab's memory. Each tab gets a distinct HttpOnly binding.
export async function seal(
  id: string,
  kind: 'login' | 'session',
  data: JWTPayload,
  end: number,
  rotate = true
) {
  const jar = await cookies();
  const binding = rotate ? random() : jar.get(cookieName(id))?.value;
  if (!binding) throw expired();
  const ticket = await new EncryptJWT({ ...data, binding: digest(binding) })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuer(appName)
    .setAudience(origin + '/' + kind + '/' + id)
    .setIssuedAt()
    .setExpirationTime(Math.floor(end / 1000))
    .encrypt(key());
  if (rotate)
    jar.set(cookieName(id), binding, {
      httpOnly: true,
      secure: origin.startsWith('https:'),
      sameSite: 'strict',
      path: '/',
      ...(kind === 'login' ? { maxAge: 600 } : {}),
    });
  return id + '.' + ticket;
}

export async function unseal<T extends JWTPayload>(
  ticket: string,
  kind: 'login' | 'session'
) {
  try {
    const id = ticket.slice(0, 43);
    if (!/^[\w-]{43}$/.test(id) || ticket[43] !== '.') throw expired();
    const jar = await cookies();
    const binding = jar.get(cookieName(id))?.value;
    if (!binding) throw expired();
    const { payload } = await jwtDecrypt<T>(ticket.slice(44), key(), {
      issuer: appName,
      audience: origin + '/' + kind + '/' + id,
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
    });
    if (payload.binding !== digest(binding)) throw expired();
    return { id, payload };
  } catch {
    throw expired();
  }
}

export async function forget(id: string) {
  (await cookies()).set(cookieName(id), '', {
    path: '/',
    secure: origin.startsWith('https:'),
    httpOnly: true,
    sameSite: 'strict',
    maxAge: 0,
  });
}

export async function readSession(ticket: string) {
  const { payload } = await unseal<Session>(ticket, 'session');
  if (payload.expires <= Date.now()) throw expired();
  return payload;
}
