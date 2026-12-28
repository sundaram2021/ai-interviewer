import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { exercise } from './workflow.mjs';

const port = process.env.TEST_PORT || '3761';
const origin = 'http://127.0.0.1:' + port;
let server;
before(async () => {
  server = spawn(
    process.execPath,
    [
      '--import',
      './tests/fake-provider.mjs',
      'node_modules/next/dist/bin/next',
      'start',
      '-H',
      '127.0.0.1',
      '-p',
      port,
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        CHATGPT_ORIGIN: origin,
        CHATGPT_LOCAL_CLIENT_ID: '',
        CHATGPT_HOST_ID: 'urn:uuid:' + randomUUID(),
        CHATGPT_SESSION_SECRET: randomBytes(32).toString('hex'),
        NEXT_TELEMETRY_DISABLED: '1',
        EXA_API_KEY: '',
        SARVAM_API_KEY: 'fixture',
        CONTEXT_WINDOW_TOKENS: '10000',
        NODE_ENV: 'production',
      },
    }
  );
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) break;
    if ((await fetch(origin).catch(() => null))?.ok) return;
    await wait(100);
  }
  throw new Error('Build the app before running the tests.');
});
after(() => server?.kill());

function tab() {
  let cookie = '';
  async function post(route, data, headers = {}) {
    const form = data instanceof FormData;
    const res = await fetch(origin + '/api/' + route, {
      method: 'POST',
      headers: {
        origin,
        cookie,
        ...(!form && { 'content-type': 'application/json' }),
        ...headers,
      },
      body: form ? data : JSON.stringify(data),
    });
    for (const value of res.headers.getSetCookie()) {
      assert.match(value, /HttpOnly/i);
      cookie = value.split(';')[0];
    }
    return res;
  }
  async function auth(action, data, expected = 200) {
    const res = await post('chatgpt', { action, ...data });
    const body = await res.json();
    assert.equal(res.status, expected, body.error);
    assert.doesNotMatch(
      JSON.stringify(body),
      /test-access|test-refresh|test-renewed/
    );
    return body;
  }
  async function login(mode = '', expected = 200) {
    const { transaction, state, url } = await auth('start');
    const params = new URL(url).searchParams;
    assert.equal(params.get('client_id'), 'dynamic_agent_client');
    assert.equal(params.get('code_challenge_method'), 'S256');
    assert.equal(params.get('redirect_uri'), origin + '/auth/callback');
    assert.ok(params.get('scope').includes('chatgpt.tokens.use.direct'));
    const code = [params.get('nonce'), params.get('code_challenge'), mode].join(
      '.'
    );
    return auth(
      'complete',
      {
        transaction,
        result: { code, state, client_id: 'oaiapp_fixture' },
      },
      expected
    );
  }
  return { post, auth, login };
}

test('login checks origin, state, nonce and granted plan scopes', async () => {
  const { auth, post, login } = tab();
  assert.equal(
    (
      await post(
        'chatgpt',
        { action: 'start' },
        { origin: 'https://example.org' }
      )
    ).status,
    403
  );
  const { transaction } = await auth('start');
  await auth('complete', { transaction, result: { state: 'mismatch' } }, 401);
  await login('wrong', 401);
  await login('denied', 403);
});

test('account catalog, refresh rotation, session isolation and logout', async () => {
  const { auth, login } = tab();
  const session = await login();
  const initial = await auth('models', session);
  assert.deepEqual(
    initial.models.map((m) => m.slug),
    ['first', 'chosen']
  );
  const refreshed = await auth('models', initial);
  assert.equal(refreshed.models.at(-1).slug, 'future');
  await tab().auth('models', initial, 401);
  const rotated = await auth('renew', refreshed);
  await auth('models', refreshed, 401);
  await auth('models', rotated);
  assert.equal((await auth('logout', rotated)).revoked, true);
  await auth('models', rotated, 401);
});

test('selected model powers the full workflow and failures stop generation', async () => {
  const { auth, login, post } = tab();
  const { ticket } = await auth('models', await login());
  await exercise(post, { ticket, model: 'chosen' });
});
