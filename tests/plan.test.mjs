import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { spawn } from 'node:child_process';
import { createServer, request as relay } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { exercise } from './workflow.mjs';

const port = process.env.TEST_PORT || '3761';
const origin = 'http://127.0.0.1:' + port;
const children = [];
let proxy;
let worker = 0;
before(async () => {
  const ports = [Number(port) + 100, Number(port) + 200];
  await Promise.all(
    ports.map(async (workerPort) => {
      const server = spawn(
        process.execPath,
        [
          '--import',
          './tests/fake-provider.mjs',
          'node_modules/next/dist/bin/next',
          'start',
          '-H',
          '127.0.0.1',
          '-p',
          String(workerPort),
        ],
        {
          stdio: 'inherit',
          env: {
            ...process.env,
            LWC_SECRET: '',
            CHATGPT_ORIGIN: '',
            CHATGPT_SESSION_SECRET: '',
            CHATGPT_CLIENT_ID: '',
            CHATGPT_HOST_ID: '',
            CHATGPT_PLAN_SCOPE: '',
            NEXT_TELEMETRY_DISABLED: '1',
            EXA_API_KEY: '',
            SARVAM_API_KEY: 'fixture',
            CONTEXT_WINDOW_TOKENS: '10000',
            NODE_ENV: 'production',
          },
        }
      );
      children.push(server);
      for (let i = 0; i < 120; i++) {
        if (server.exitCode !== null) break;
        if (
          (await fetch('http://127.0.0.1:' + workerPort).catch(() => null))?.ok
        )
          return;
        await wait(100);
      }
      throw new Error('Build the app before running the tests.');
    })
  );
  // Deliver successive browser calls to different workers, like a serverless deployment.
  proxy = createServer((req, res) => {
    const upstream = relay(
      {
        hostname: '127.0.0.1',
        port: ports[worker++ % 2],
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      }
    );
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
  });
  await new Promise((resolve) =>
    proxy.listen(Number(port), '127.0.0.1', resolve)
  );
});
after(() => {
  proxy?.close();
  for (const child of children) child.kill();
});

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
      /test-access|test-refresh|fixture-authorization|fixture-verifier|fixture-account|tokensCipher|deviceAuthId/
    );
    return body;
  }
  async function login() {
    let step = await auth('device', { consent: true });
    assert.equal(step.code, 'TEST-CODE');
    assert.equal(new URL(step.url).origin, 'https://auth.openai.com');
    for (let i = 0; i < 5 && step.transaction; i++) {
      if (i) await wait(step.interval + 20);
      step = await auth('poll', { transaction: step.transaction });
    }
    assert.equal(step.account, 'test@example.com');
    return step;
  }
  return { post, auth, login };
}

test('Vercel preview uses its HTTPS host without site configuration', async () => {
  const host = 'project-preview-123.vercel.app';
  const result = await new Promise((resolve, reject) => {
    const req = relay(
      origin + '/api/chatgpt',
      {
        method: 'POST',
        headers: {
          host,
          origin: 'https://' + host,
          'content-type': 'application/json',
          'sec-fetch-site': 'same-origin',
        },
      },
      (res) => {
        res.resume();
        resolve({
          status: res.statusCode,
          cookie: res.headers['set-cookie']?.[0] || '',
        });
      }
    );
    req.on('error', reject);
    req.end(JSON.stringify({ action: 'device', consent: true }));
  });
  assert.equal(result.status, 200);
  assert.match(result.cookie, /^__Host-/);
  assert.match(result.cookie, /; Secure/i);
  assert.match(result.cookie, /; HttpOnly/i);
  assert.match(result.cookie, /; SameSite=Strict/i);
});

test('device login needs same-origin consent and supports cancel', async () => {
  const { auth, post } = tab();
  const start = { action: 'device', consent: true };
  assert.equal(
    (await post('chatgpt', start, { origin: 'https://other.example' })).status,
    403
  );
  assert.equal(
    (await post('chatgpt', start, { 'sec-fetch-site': 'cross-site' })).status,
    403
  );
  await auth('device', {}, 403);
  const { transaction } = await auth('device', { consent: true });
  await tab().auth('poll', { transaction }, 401);
  await auth('models', { ticket: transaction }, 401);
  await auth('cancel', { transaction });
  await auth('poll', { transaction }, 401);
});

test('account catalog, refresh rotation, session isolation and logout', async () => {
  const { auth, login } = tab();
  const session = await login();
  assert.ok(Math.abs(session.end - Date.now() - 10 * 60 * 60 * 1000) < 5000);
  const initial = await auth('models', session);
  assert.equal(initial.end, session.end);
  assert.deepEqual(
    initial.models.map((m) => m.slug),
    ['first', 'chosen']
  );
  const second = await auth('models', initial);
  assert.deepEqual(initial.models, second.models);
  const refreshed = await auth('models', second);
  assert.equal(refreshed.models.at(-1).slug, 'future');
  await tab().auth('models', initial, 401);
  const rotated = await auth('renew', refreshed);
  assert.equal(rotated.end, session.end);
  await auth('models', refreshed, 401);
  assert.equal((await auth('models', rotated)).models[0].slug, 'after-renewal');
  assert.equal((await auth('logout', rotated)).cleared, true);
  await auth('models', rotated, 401);
});

test('selected model powers the full workflow and failures stop generation', async () => {
  const { auth, login, post } = tab();
  const { ticket } = await auth('models', await login());
  await exercise(post, { ticket, model: 'chosen' });
});
