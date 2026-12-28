// Loaded only by the isolated test server. No requests reach a provider.
import { answer } from './answers.mjs';

const issuer = 'https://auth.openai.com';
let count = 0;
const attempts = new Map();
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const { url } = request;
  const target = new URL(url);
  if (target.hostname === '127.0.0.1') return original(input, init);
  if (target.hostname === 'registry.npmjs.org')
    return Response.json({ version: '0.200.0' });
  if (url === issuer + '/api/accounts/deviceauth/usercode') {
    const id = crypto.randomUUID();
    return Response.json({
      device_auth_id: id,
      user_code: 'TEST-CODE',
      interval: 1,
    });
  }
  if (url === issuer + '/api/accounts/deviceauth/token') {
    const { device_auth_id: id, user_code: code } = await request.json();
    if (!id || code !== 'TEST-CODE') throw new Error('Missing device session');
    if (!attempts.has(id)) {
      attempts.set(id, true);
      return new Response(null, { status: 403 });
    }
    return Response.json({
      authorization_code: 'fixture-authorization',
      code_verifier: 'fixture-verifier',
      code_challenge: 'fixture-challenge',
    });
  }
  if (url === issuer + '/oauth/token') {
    if (request.headers.get('content-type')?.includes('application/json')) {
      const body = await request.json();
      if (
        body.grant_type !== 'refresh_token' ||
        body.refresh_token !== 'test-refresh'
      )
        return new Response(null, { status: 400 });
      return Response.json({
        access_token: 'test-access-renewed',
        refresh_token: 'test-refresh-new',
        expires_in: 3600,
        id_token:
          'test.' +
          Buffer.from(
            JSON.stringify({
              'https://api.openai.com/auth': {
                chatgpt_account_id: 'fixture-account',
              },
            })
          ).toString('base64url') +
          '.test',
      });
    }
    const form = new URLSearchParams(await request.text());
    if (form.get('code') !== 'fixture-authorization')
      return new Response(null, { status: 400 });
    const profile = {
      email: 'test@example.com',
      sub: 'fixture',
      'https://api.openai.com/auth': { chatgpt_account_id: 'fixture-account' },
    };
    return Response.json({
      id_token:
        'test.' +
        Buffer.from(JSON.stringify(profile)).toString('base64url') +
        '.test',
      access_token: 'test-access',
      refresh_token: 'test-refresh',
      expires_in: 360,
    });
  }
  if (url.startsWith('https://api.github.com/users/')) {
    return Response.json({
      login: 'fixture',
      name: 'Test Developer',
      public_repos: 5,
    });
  }
  if (target.hostname === 'api.sarvam.ai') {
    if (target.pathname === '/speech-to-text') {
      const form = await request.formData();
      if (!form.get('file')?.size || form.get('model') !== 'saaras:v4')
        return new Response(null, { status: 400 });
      return Response.json({ transcript: 'I built a queue.' });
    }
    if (target.pathname !== '/text-to-speech/stream')
      throw new Error('Unexpected voice endpoint');
    const voice = await request.json();
    if (
      voice.output_audio_codec !== 'linear16' ||
      voice.language_code !== 'en-IN' ||
      voice.speech_sample_rate !== 24000 ||
      !voice.speaker ||
      !voice.model
    ) {
      return new Response(null, { status: 400 });
    }
    // Split one sample across packets. Delay the second packet to test
    // that the client starts playing before the entire body arrives.
    const body = new ReadableStream({
      async start(stream) {
        const tone = Buffer.alloc(48000);
        for (let i = 0; i < 24000; ++i)
          tone.writeInt16LE(Math.round(3000 * Math.sin(i * 0.08)), 2 * i);
        stream.enqueue(tone.subarray(0, 24001));
        await new Promise((resolve) => setTimeout(resolve, 350));
        stream.enqueue(tone.subarray(24001));
        stream.close();
      },
    });
    return new Response(body, { headers: { 'Content-Type': 'audio/pcm' } });
  }
  if (
    target.hostname !== 'chatgpt.com' ||
    !['Bearer test-access', 'Bearer test-access-renewed'].includes(
      request.headers.get('authorization')
    ) ||
    request.headers.get('chatgpt-account-id') !== 'fixture-account' ||
    !target.searchParams.has('client_version')
  ) {
    return new Response(null, { status: 401 });
  }
  if (target.pathname.endsWith('/models')) {
    return Response.json({
      models: [
        ...(request.headers.get('authorization') ===
        'Bearer test-access-renewed'
          ? [{ slug: 'after-renewal', visibility: 'list' }]
          : []),
        { slug: 'first', visibility: 'list', display_name: 'First Model' },
        { slug: 'hidden', visibility: 'hide', display_name: 'Internal' },
        {
          slug: 'chosen',
          visibility: 'list',
          display_name: 'Chosen Model',
          supported_reasoning_levels: [{ effort: 'low' }, { effort: 'medium' }],
        },
        ...(count++
          ? [{ slug: 'future', visibility: 'list', display_name: 'New Model' }]
          : []),
      ],
    });
  }
  if (!target.pathname.endsWith('/responses'))
    throw new Error('Unexpected endpoint');
  const body = await request.json();
  if (
    body.store !== false ||
    body.stream !== true ||
    !Array.isArray(body.input) ||
    body.model !== 'chosen' ||
    (body.instructions.includes('candidate profile for a live')
      ? body.reasoning?.effort !== 'medium'
      : body.reasoning?.effort !== 'low') ||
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
