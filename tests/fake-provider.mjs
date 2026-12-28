// Loaded only in a dedicated Next.js test process. No external requests.
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { answer } from './answers.mjs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const issuer = 'https://auth.openai.com';
const base = 'https://api.openai.com/v1';
const encoded = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
function idToken(nonce, aud) {
  const iat = Math.floor(Date.now() / 1000);
  const payload = {
    iss: issuer,
    aud,
    iat,
    exp: iat + 600,
    nonce,
    sub: 'test-account',
    email: 'test@example.com',
  };
  const data = encoded({ alg: 'RS256', kid: 'local' }) + '.' + encoded(payload);
  return (
    data +
    '.' +
    sign('sha256', Buffer.from(data), privateKey).toString('base64url')
  );
}

let count = 0;
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const { url } = request;
  if (new URL(url).hostname === '127.0.0.1') return original(input, init);
  if (url === issuer + '/.well-known/jwks.json') {
    return Response.json({
      keys: [
        { ...publicKey.export({ format: 'jwk' }), kid: 'local', alg: 'RS256' },
      ],
    });
  }
  if (url === issuer + '/.well-known/openid-configuration') {
    return Response.json({ issuer, revocation_endpoint: issuer + '/revoke' });
  }
  if (url === issuer + '/revoke') return new Response(null, { status: 200 });
  if (url === issuer + '/api/accounts/oauth/token') {
    const form = Object.fromEntries(new URLSearchParams(await request.text()));
    if (form.client_id !== 'oaiapp_fixture' || form.resource !== base)
      return new Response(null, { status: 400 });
    const renew = form.grant_type === 'refresh_token';
    const [nonce, challenge, mode] = (form.code || '').split('.');
    if (
      !renew &&
      (createHash('sha256').update(form.code_verifier).digest('base64url') !==
        challenge ||
        form.redirect_uri !== process.env.CHATGPT_ORIGIN + '/auth/callback')
    )
      return new Response(null, { status: 400 });
    if (renew && form.refresh_token !== 'test-refresh')
      return new Response(null, { status: 400 });
    return Response.json({
      access_token: renew ? 'test-renewed' : 'test-access',
      token_type: 'Bearer',
      refresh_token: 'test-refresh',
      expires_in: 3600,
      scope:
        mode === 'denied'
          ? 'openid'
          : 'openid resource.invoke chatgpt.tokens.use.direct',
      id_token: idToken(mode === 'wrong' ? 'wrong' : nonce, form.client_id),
    });
  }
  if (url.startsWith('https://api.github.com/users/')) {
    return Response.json({
      login: 'fixture',
      name: 'Test Developer',
      public_repos: 5,
    });
  }
  if (url.startsWith('https://api.sarvam.ai/')) {
    return Response.json({
      transcript: 'I built a queue.',
      audio: 'Zml4dHVyZQ==',
    });
  }
  if (
    !url.startsWith(base) ||
    !['Bearer test-access', 'Bearer test-renewed'].includes(
      request.headers.get('authorization')
    )
  ) {
    return new Response(null, { status: 401 });
  }
  if (url === base + '/models') {
    return Response.json({
      models: [
        { slug: 'first', visibility: 'list', display_name: 'First Model' },
        { slug: 'hidden', visibility: 'hide', display_name: 'Internal' },
        { slug: 'chosen', visibility: 'list', display_name: 'Chosen Model' },
        ...(count++
          ? [{ slug: 'future', visibility: 'list', display_name: 'New Model' }]
          : []),
      ],
    });
  }
  if (url !== base + '/responses') throw new Error('Unexpected endpoint');
  const body = await request.json();
  if (
    body.store !== false ||
    body.stream !== true ||
    !Array.isArray(body.input) ||
    body.model !== 'chosen' ||
    body.input.some((item) => item.role === 'system') ||
    'temperature' in body ||
    'max_output_tokens' in body
  ) {
    return new Response(null, { status: 400 });
  }
  if (JSON.stringify(body.input).includes('test-quota'))
    return Response.json({ error: { message: 'Rate limit' } }, { status: 429 });
  const text = answer(body);
  const event = (value) => 'data: ' + JSON.stringify(value) + '\n\n';
  if (JSON.stringify(body.input).includes('test-stream-limit')) {
    const stream =
      event({ type: 'response.output_text.delta', delta: 'partial' }) +
      event({
        type: 'response.failed',
        response: {
          error: { code: 'subscription_sharing_usage_limit_exceeded' },
        },
      });
    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  }
  const stream =
    event({ type: 'response.output_text.delta', delta: text }) +
    (JSON.stringify(body.input).includes('test-partial')
      ? ''
      : event({
          type: 'response.completed',
          response: { output: [], usage: { input_tokens: 100 } },
        }));
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream' },
  });
};
