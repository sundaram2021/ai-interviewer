import { createRemoteJWKSet, jwtVerify } from 'jose';
import {
  appName,
  digest,
  expired,
  forget,
  origin,
  PlanError,
  random,
  seal,
  unseal,
  type Session,
} from './session';

const issuer = 'https://auth.openai.com';
const resource = 'https://api.openai.com/v1';
const registration = 'dynamic_agent_client';
const redirectUri = origin + '/auth/callback';
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'));
const local = /^http:\/\/127\.0\.0\.1:\d+$/.test(origin);
const planScope = local
  ? 'chatgpt.tokens.use.direct'
  : process.env.CHATGPT_PLAN_SCOPE;

type Transaction = { verifier: string; nonce: string; clientId: string };
type Callback = {
  state?: string;
  code?: string;
  client_id?: string;
  error?: string;
};
type Tokens = {
  access_token: string;
  refresh_token?: string;
  id_token: string;
  expires_in: number;
  scope?: string;
  token_type: string;
};

export async function start() {
  const host = process.env.CHATGPT_HOST_ID;
  const clientId = local
    ? process.env.CHATGPT_LOCAL_CLIENT_ID || registration
    : process.env.CHATGPT_CLIENT_ID;
  if (local && !host)
    throw new PlanError(
      'Set a stable ChatGPT host ID for this installation.',
      503
    );
  if (
    !local &&
    (!origin.startsWith('https://') ||
      !clientId ||
      clientId === registration ||
      !planScope?.startsWith('chatgpt.tokens.use'))
  ) {
    throw new PlanError(
      'ChatGPT plan access is not configured for this site.',
      503
    );
  }
  if (!clientId || !planScope)
    throw new PlanError('ChatGPT sign-in is unavailable.', 503);

  const state = random();
  const verifier = random();
  const nonce = random();
  const transaction = await seal(
    state,
    'login',
    { verifier, nonce, clientId },
    Date.now() + 600_000
  );
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid profile email offline_access resource.invoke ' + planScope,
    resource,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: digest(verifier),
  });
  if (local && host) params.set('ext_agent_host_id', host);
  if (clientId === registration) params.set('agent_name_hint', appName);
  return {
    state,
    transaction,
    url: issuer + '/api/accounts/authorize?' + params,
  };
}

function form(clientId: string, fields: Record<string, string>) {
  const body = new URLSearchParams({ client_id: clientId, ...fields });
  const secret = !local && process.env.CHATGPT_CLIENT_SECRET;
  if (secret) body.set('client_secret', secret);
  return body;
}

async function exchange(
  clientId: string,
  fields: Record<string, string>
): Promise<Tokens> {
  const res = await fetch(issuer + '/api/accounts/oauth/token', {
    method: 'POST',
    body: form(clientId, { ...fields, resource }),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    if (res.status >= 500)
      throw new PlanError('ChatGPT sign-in is temporarily unavailable.', 503);
    throw expired();
  }
  const tokens: Tokens = await res.json();
  if (
    !tokens.access_token ||
    !Number.isFinite(tokens.expires_in) ||
    tokens.expires_in <= 0 ||
    tokens.token_type?.toLowerCase() !== 'bearer'
  )
    throw expired();
  if (
    fields.grant_type === 'authorization_code' ||
    tokens.scope !== undefined
  ) {
    const scopes = new Set(tokens.scope?.split(/\s+/));
    if (
      !planScope ||
      !scopes.has(planScope) ||
      !scopes.has('resource.invoke')
    ) {
      throw new PlanError(
        'Enable ChatGPT plan usage when signing in to use this app.',
        403
      );
    }
  }
  return tokens;
}

async function issue(
  id: string,
  clientId: string,
  subject: string,
  tokens: Tokens,
  previous?: Session
) {
  const end = previous?.end ?? Date.now() + 8 * 3600_000;
  const expires = Math.min(end, Date.now() + tokens.expires_in * 1000);
  const session: Session = {
    allowed: previous?.allowed,
    access: tokens.access_token,
    refresh: tokens.refresh_token || previous?.refresh,
    clientId,
    subject,
    expires,
    end,
  };
  return { ticket: await seal(id, 'session', session, end), expires };
}

export async function complete(transaction: string, result: Callback) {
  const { id, payload } = await unseal<Transaction>(transaction, 'login');
  await forget(id);
  if (id !== result.state) throw expired();
  if (result.error || !result.code)
    throw new PlanError('Sign-in was cancelled. Try again to continue.');
  const clientId =
    payload.clientId === registration ? result.client_id : payload.clientId;
  if (
    !clientId ||
    clientId === registration ||
    (result.client_id && result.client_id !== clientId)
  )
    throw expired();
  const tokens = await exchange(clientId, {
    grant_type: 'authorization_code',
    code: result.code,
    code_verifier: payload.verifier,
    redirect_uri: redirectUri,
  });
  const verified = await jwtVerify(tokens.id_token, keys, {
    issuer,
    audience: clientId,
    algorithms: ['RS256'],
    requiredClaims: ['exp', 'sub', 'nonce', 'iat'],
  }).catch(() => {
    throw expired();
  });
  const identity = verified.payload;
  if (
    typeof identity.sub !== 'string' ||
    !identity.sub.trim() ||
    !identity.iat ||
    identity.iat > Date.now() / 1000 + 5 ||
    identity.nonce !== payload.nonce ||
    (identity.azp !== undefined && identity.azp !== clientId)
  )
    throw expired();
  return {
    ...(await issue(id, clientId, identity.sub, tokens)),
    account: typeof identity.email === 'string' ? identity.email : 'ChatGPT',
    registration: local ? clientId : undefined,
  };
}

export async function renew(ticket: string) {
  const { id, payload } = await unseal<Session>(ticket, 'session');
  if (!payload.refresh || payload.end <= Date.now() + 30_000) throw expired();
  const tokens = await exchange(payload.clientId, {
    grant_type: 'refresh_token',
    refresh_token: payload.refresh,
  });
  return issue(id, payload.clientId, payload.subject, tokens, payload);
}

export async function signOut(ticket: string) {
  const { id, payload } = await unseal<Session>(ticket, 'session');
  await forget(id);
  if (!payload.refresh) return { revoked: true };
  try {
    const discovery = await fetch(
      issuer + '/.well-known/openid-configuration',
      { signal: AbortSignal.timeout(4000) }
    );
    const metadata = await discovery.json();
    const endpoint = new URL(metadata.revocation_endpoint);
    if (metadata.issuer !== issuer || endpoint.origin !== issuer)
      return { revoked: false };
    const body = form(payload.clientId, {
      token: payload.refresh,
      token_type_hint: 'refresh_token',
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(endpoint, {
        method: 'POST',
        body,
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);
      if (res && res.status < 500) return { revoked: res.ok };
      if (!attempt) await new Promise((resolve) => setTimeout(resolve, 300));
    }
  } catch {
    /* Local sign-out still succeeds. */
  }
  return { revoked: false };
}
