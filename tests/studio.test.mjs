import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const origin = 'http://127.0.0.1:4766';
let server, browser;
before(async () => {
  server = spawn(
    process.execPath,
    [
      '--import',
      './tests/fake-provider.mjs',
      'node_modules/next/dist/bin/next',
      'start',
      '-p',
      '4766',
      '-H',
      '127.0.0.1',
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        LWC_SECRET: '',
        EXA_API_KEY: '',
        SARVAM_API_KEY: 'fixture',
        NODE_ENV: 'production',
      },
    }
  );
  for (let i = 0; i < 100; i++) {
    assert.equal(server.exitCode, null);
    if ((await fetch(origin).catch(() => null))?.ok) break;
    await wait(100);
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  });
});
after(async () => {
  server?.kill();
  await browser?.close();
});

async function setup(t, width = 1366, height = 820) {
  const page = await browser.newPage({
    viewport: { width, height },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  t.after(async () => {
    if (errors.length) console.error(errors);
    if (!t.passed) console.log(await page.locator('body').innerText());
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    window.tracks = [];
    window.audioStarts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.audioStarts.push(performance.now());
      return start.apply(this, args);
    };
    const open = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices
    );
    navigator.mediaDevices.getUserMedia = async (options) => {
      if (window.deny) throw new DOMException('Denied', 'NotAllowedError');
      const stream = await open(options);
      window.tracks.push(...stream.getTracks());
      return stream;
    };
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto(origin);
  assert.equal(await page.locator('#role').count(), 0);
  await button('Continue with ChatGPT').click();
  await button('I agree, get a code').click();
  await button('Copy code').click();
  await page.getByText('Copied', { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    'TEST-CODE'
  );
  await page.getByLabel('Target role').fill('Backend Engineer');
  await page.getByLabel('GitHub profile').fill('fixture');
  await page.getByLabel('ChatGPT model').selectOption('chosen');
  return { page, button };
}

test('stream playback starts before packet two, real capture and retries preserve the answer', async (t) => {
  const { page, button } = await setup(t);
  const turns = [];
  let uploads = 0;
  await page.route('**/api/speech?mode=stt', (route) => {
    uploads++;
    if (uploads === 1) return route.fulfill({ status: 503, json: {} });
    return route.continue();
  });
  await page.route('**/api/interview', (route) => {
    turns.push(route.request().postDataJSON().context.messages);
    if (turns.length === 2)
      return route.fulfill({ status: 503, json: { error: 'Test failure' } });
    return route.continue();
  });
  await button('Start interview').click();
  await page.getByText('Listening', { exact: true }).waitFor();
  const times = await page.evaluate(() => window.audioStarts);
  assert.ok(
    times.length >= 2 && times.at(-1) - times[0] > 180,
    'audio was buffered instead of streamed'
  );
  await page.waitForTimeout(550);
  await button('Finish answer').click();
  await button('Retry transcription').click();
  await button('Retry this turn').click();
  await page.getByText('How did you test that queue?').waitFor();
  assert.deepEqual(turns[1], turns[2]);
  assert.equal(turns[2].at(-1).content, 'I built a queue.');
  assert.equal(uploads, 2);
  await button('Skip audio').click();
  await page.getByText('Listening', { exact: true }).waitFor();
  await button('End interview').click();
  await page.getByLabel('Target role').waitFor();
  await page.waitForFunction(() =>
    window.tracks.every((t) => t.readyState === 'ended')
  );
  assert.equal(uploads, 2);
});

test('mobile handles mic denial, device loss, manual finish and sign out', async (t) => {
  const { page, button } = await setup(t, 390, 844);
  await page.evaluate(() => (window.deny = true));
  await button('Start interview').click();
  await page.getByText(/Allow microphone access in your browser/).waitFor();
  await button('Interview settings').click();
  await page.getByLabel('Send my answer').selectOption('0');
  await button('Close settings').click();
  await page.evaluate(() => (window.deny = false));
  await button('Start mic').click();
  await page.getByText('Listening', { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390
  );
  await page.evaluate(() =>
    window.tracks.at(-1).dispatchEvent(new Event('ended'))
  );
  await page.getByText(/Microphone disconnected/).waitFor();
  await button('Start mic').click();
  await page.getByText('Listening', { exact: true }).waitFor();
  await page.waitForTimeout(500);
  await button('Finish answer').click();
  await page.getByText('How did you test that queue?').waitFor();
  await button('End interview').click();
  page.on('dialog', (d) => d.accept());
  await button('Sign out').click();
  await button('Continue with ChatGPT').waitFor();
});

test('rolling segments use one live mic during a slow upload and keep transcript order', async (t) => {
  const { page, button } = await setup(t);
  let parts = 0;
  const transcript = [];
  let release;
  const delay = new Promise((resolve) => (release = resolve));
  await page.route('**/api/speech?mode=stt', async (route) => {
    const part = ++parts;
    if (part === 1) await delay;
    else release();
    await route.fulfill({ json: { transcript: 'part ' + part } });
  });
  await page.route('**/api/interview', (route) => {
    transcript.push(route.request().postDataJSON().context.messages);
    return route.continue();
  });
  await button('Start interview').click();
  await page.getByText('Listening', { exact: true }).waitFor();
  await button('Interview settings').click();
  await page.getByLabel('Send my answer').selectOption('0');
  await button('Close settings').click();
  await page.waitForRequest('**/api/speech?mode=stt', { timeout: 34000 });
  assert.deepEqual(
    await page.evaluate(() => window.tracks.map((t) => t.readyState)),
    ['live']
  );
  await page.waitForTimeout(700);
  await button('Finish answer').click();
  await page.getByText('How did you test that queue?').waitFor();
  assert.equal(parts, 2);
  assert.equal(transcript.at(-1).at(-1).content, 'part 1 part 2');
  await button('End interview').click();
});

test('measure end of test input to the first queued reply with simulated providers', async (t) => {
  const { page, button } = await setup(t);
  await page.evaluate(() => {
    const ctx = new AudioContext();
    window.endedAt = [];
    navigator.mediaDevices.getUserMedia = async () => {
      await ctx.resume();
      const output = ctx.createMediaStreamDestination();
      const source = ctx.createOscillator();
      source.connect(output);
      source.onended = () => window.endedAt.push(performance.now());
      source.start();
      source.stop(ctx.currentTime + 0.6);
      return output.stream;
    };
  });
  await button('Start interview').click();
  const samples = [];
  for (let i = 1; i <= 6; i++) {
    if (i === 4) {
      await button('Interview settings').click();
      await page.getByLabel('Send my answer').selectOption('800');
      await button('Close settings').click();
    }
    await page.getByText('Listening', { exact: true }).waitFor();
    const first = await page.evaluate(() => window.audioStarts.length);
    await page.waitForFunction((n) => window.audioStarts.length > n, first);
    samples.push(
      await page.evaluate(
        (n) => Math.round(window.audioStarts[n] - window.endedAt.at(-1)),
        first
      )
    );
  }
  await button('End interview').click();
  t.diagnostic(
    'Synthetic end-of-input to first queued PCM chunk (ms): ' +
      samples.join(', ')
  );
  assert.ok(samples.slice(0, 3).every((value) => value > 1200 && value < 3500));
  assert.ok(samples.slice(3).every((value) => value > 680 && value < 2900));
});

test('a voice outage leaves captions, and permission granted after exit releases the mic', async (t) => {
  const { page, button } = await setup(t, 320, 650);
  await page.route('**/api/speech?mode=tts', (route) =>
    route.fulfill({ status: 503, json: {} })
  );
  await page.evaluate(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined });
    const open = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices
    );
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await open(options);
      return new Promise((resolve) => {
        window.grant = () => resolve(stream);
      });
    };
  });
  await button('Start interview').click();
  await page.getByText(/Audio unavailable/).waitFor();
  await page.getByText('What did you build recently?').waitFor();
  await page.waitForFunction(() => !!window.grant);
  await button('End interview').click();
  await page.evaluate(() => window.grant());
  await page.waitForFunction(() => window.tracks[0].readyState === 'ended');
  await page.getByLabel('Target role').waitFor();
});
