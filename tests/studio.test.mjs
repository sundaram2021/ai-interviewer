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
  const context = await browser.newContext({
    viewport: { width, height },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  t.after(async () => {
    if (errors.length) console.error(errors);
    if (!t.passed) console.log(await page.locator('body').innerText());
    await context.close();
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

async function syntheticInput(page, duration = 0.65, volume = 0.08) {
  await page.evaluate(
    ({ duration, volume }) => {
      const ctx = new AudioContext();
      window.endedAt = [];
      navigator.mediaDevices.getUserMedia = async () => {
        await ctx.resume();
        const output = ctx.createMediaStreamDestination();
        window.tracks.push(...output.stream.getTracks());
        const source = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = volume;
        source.connect(gain).connect(output);
        source.onended = () => window.endedAt.push(performance.now());
        source.start(ctx.currentTime + 0.1);
        source.stop(ctx.currentTime + 0.1 + duration);
        return output.stream;
      };
    },
    { duration, volume }
  );
}

test('quiet input, auto-send, streaming and transparent retries keep one answer', async (t) => {
  const { page, button } = await setup(t);
  const turns = [];
  const clips = [];
  await syntheticInput(page, 0.95, 0.004);
  await page.route('**/api/speech?mode=stt', (route) => {
    const body = route.request().postDataBuffer();
    const at = body.indexOf('RIFF');
    if (at >= 0)
      clips.push(body.subarray(at, at + 8 + body.readUInt32LE(at + 4)));
    if (clips.length === 1) return route.fulfill({ status: 503, json: {} });
    return route.continue();
  });
  await page.route('**/api/interview', (route) => {
    turns.push(route.request().postDataJSON().context.messages);
    if (turns.length === 2)
      return route.fulfill({ status: 503, json: { error: 'Test failure' } });
    return route.continue();
  });
  await button('Start interview').click();
  await page.locator('.stage[data-sound] .channel.left.on').waitFor();
  assert.deepEqual(await page.getByRole('button').allTextContents(), [
    'End interview',
  ]);
  await page.locator('.stage[data-sound] .channel.right.on').waitFor();
  const times = await page.evaluate(() => window.audioStarts);
  assert.ok(
    times.length >= 2 && times.at(-1) - times[0] > 180,
    'audio was buffered instead of streamed'
  );
  await page.getByText('How did you test that queue?').waitFor();
  assert.equal(clips.length, 2);
  assert.deepEqual(clips[0], clips[1]);
  assert.equal(clips[0].readUInt32LE(24), 16000);
  assert.equal(clips[0].readUInt16LE(22), 1);
  assert.ok(clips[0].length > 30000);
  let peak = 0;
  for (let i = 44; i < clips[0].length; i += 2)
    peak = Math.max(peak, Math.abs(clips[0].readInt16LE(i)));
  assert.ok(peak > 1000, 'quiet audio was lost');
  assert.deepEqual(turns[1], turns[2]);
  assert.equal(turns[2].at(-1).content, 'I built a queue.');
  await page.getByText('Listening', { exact: true }).waitFor();
  await button('End interview').click();
  await page.getByLabel('Target role').waitFor();
  await page.waitForFunction(() =>
    window.tracks.every((t) => t.readyState === 'ended')
  );
  assert.equal(clips.length, 2);
});

test('mobile resumes after permission and input device changes without manual controls', async (t) => {
  const { page, button } = await setup(t, 390, 844);
  await page.evaluate(() => (window.deny = true));
  await button('Start interview').click();
  await page.getByText(/Allow microphone access in your browser/).waitFor();
  await page.evaluate(() => (window.deny = false));
  await page.context().grantPermissions(['microphone']);
  await page.getByText('Listening', { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390
  );
  await page.evaluate(() =>
    window.tracks.at(-1).dispatchEvent(new Event('ended'))
  );
  await page.getByText(/Microphone disconnected/).waitFor();
  await page.waitForFunction(() => window.tracks.length === 2);
  await page.getByText('Listening', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button').count(), 1);
  assert.equal(await page.locator('.warning').count(), 0);
  await button('End interview').click();
});

test('empty transcript automatically listens again without submitting a blank answer', async (t) => {
  const { page, button } = await setup(t);
  await syntheticInput(page);
  let answers = 0;
  let uploads = 0;
  await page.route('**/api/interview', (route) => {
    if (route.request().postDataJSON().context.messages.length) answers++;
    return route.continue();
  });
  await page.route('**/api/speech?mode=stt', (route) => {
    uploads++;
    return route.fulfill({
      json: { transcript: uploads === 1 ? '' : 'A queue' },
    });
  });
  await button('Start interview').click();
  await page
    .getByText('How did you test that queue?')
    .waitFor({ timeout: 15000 });
  assert.equal(uploads, 2);
  assert.equal(answers, 1);
  assert.equal(await page.evaluate(() => window.tracks.length), 2);
  await button('End interview').click();
});

test('initial silence waits, a short pause is ignored, and background sound allows turn completion', async (t) => {
  const { page, button } = await setup(t);
  await page.evaluate(() => {
    const ctx = new AudioContext();
    navigator.mediaDevices.getUserMedia = async () => {
      await ctx.resume();
      const output = ctx.createMediaStreamDestination();
      const tone = ctx.createOscillator();
      const gain = ctx.createGain();
      tone.connect(gain).connect(output);
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.setValueAtTime(0.1, now + 2);
      gain.gain.setValueAtTime(0.005, now + 2.55);
      gain.gain.setValueAtTime(0.09, now + 3.25);
      gain.gain.setValueAtTime(0.005, now + 3.95);
      tone.start(now);
      return output.stream;
    };
  });
  const clips = [];
  await page.route('**/api/speech?mode=stt', (route) => {
    const body = route.request().postDataBuffer();
    clips.push(body.readUInt32LE(body.indexOf('RIFF') + 40) / 32000);
    return route.continue();
  });
  await button('Start interview').click();
  await page
    .getByText('How did you test that queue?')
    .waitFor({ timeout: 15000 });
  assert.equal(clips.length, 1);
  assert.ok(clips[0] > 2 && clips[0] < 3.5);
  await button('End interview').click();
});

test('ten hour browser sign-in survives reload and new tabs, then clears everywhere on logout', async (t) => {
  const { page, button } = await setup(t);
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  assert.doesNotMatch(
    storage,
    /test@example|test-access|test-refresh|fixture|Backend Engineer|TEST-CODE/
  );
  const [cookie] = (await page.context().cookies()).filter((c) =>
    c.name.startsWith('ai-interviewer-')
  );
  assert.ok(cookie.httpOnly && cookie.sameSite === 'Strict');
  assert.ok(Math.abs(cookie.expires - Date.now() / 1000 - 36000) < 30);
  // Restore after the initial five-minute refresh window and check that
  // subsequent tabs use the rotated binding without another approval.
  await page.evaluate(() => {
    const key = 'ai-interviewer.login.v1';
    const grant = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(
      key,
      JSON.stringify({ ...grant, expires: Date.now() - 1 })
    );
  });
  page.on('dialog', (d) => d.accept());
  await page.reload();
  await page.getByLabel('Target role').waitFor();
  assert.equal(await page.getByLabel('Target role').inputValue(), '');
  assert.equal(
    await page.getByLabel('ChatGPT model').inputValue(),
    'after-renewal'
  );
  const second = await page.context().newPage();
  await second.goto(origin);
  await second.getByLabel('Target role').waitFor({ timeout: 5000 });
  await button('Sign out').click();
  await second
    .getByRole('button', { name: 'Continue with ChatGPT' })
    .waitFor({ timeout: 5000 });
  await second.close();
  await page.reload();
  await button('Continue with ChatGPT').waitFor();
  assert.equal(await page.evaluate(() => localStorage.length), 0);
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
  await syntheticInput(page, 29.6);
  await button('Start interview').click();
  await page.getByText('Listening', { exact: true }).waitFor();
  await page.waitForRequest('**/api/speech?mode=stt', { timeout: 34000 });
  assert.deepEqual(
    await page.evaluate(() => window.tracks.map((t) => t.readyState)),
    ['live']
  );

  await page.getByText('How did you test that queue?').waitFor();
  assert.equal(parts, 2);
  assert.equal(transcript.at(-1).at(-1).content, 'part 1 part 2');
  await button('End interview').click();
});

test('measure end of test input to the first queued reply with simulated providers', async (t) => {
  const { page, button } = await setup(t);
  await syntheticInput(page);
  await button('Start interview').click();
  const samples = [];
  for (let i = 1; i <= 3; i++) {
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
  assert.ok(samples.every((value) => value > 1000 && value < 3000));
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

test('browser captions rescue an empty transcript, including words delivered on stop', async (t) => {
  const { page, button } = await setup(t);
  await syntheticInput(page);
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start(track) {
        window.sameInput = track === window.tracks.at(-1);
        this.onresult({
          results: [{ isFinal: false, 0: { transcript: 'I built' } }],
        });
      }
      stop() {
        setTimeout(() => {
          this.onresult({
            results: [{ isFinal: true, 0: { transcript: 'I built a queue.' } }],
          });
          this.onend?.();
        }, 45);
      }
      abort() {}
    };
  });
  await page.route('**/api/speech?mode=stt', (route) =>
    route.fulfill({ json: { transcript: '' } })
  );
  const answers = [];
  await page.route('**/api/interview', (route) => {
    const { messages } = route.request().postDataJSON().context;
    if (messages.length) answers.push(messages.at(-1).content);
    return route.continue();
  });
  await button('Start interview').click();
  await page.getByText('How did you test that queue?').waitFor();
  assert.ok(await page.evaluate(() => window.sameInput));
  assert.deepEqual(answers, ['I built a queue.']);
  await button('End interview').click();
});

test('captions keep the question and speaker visible and respect manual scrollback', async (t) => {
  const { page, button } = await setup(t, 1366, 768);
  const question =
    'What specific frustration in your coding workflow led you to build a lighter editor?';
  await page.route('**/api/interview', async (route) => {
    const res = await route.fetch();
    return route.fulfill({
      response: res,
      json: { ...(await res.json()), content: question },
    });
  });
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        window.caption = (text) =>
          this.onresult({
            results: [{ isFinal: false, 0: { transcript: text } }],
          });
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    };
  });
  await button('Start interview').click();
  await page.getByText('Listening', { exact: true }).waitFor();
  const transcript = page.getByRole('region', {
    name: 'Your answer transcript',
  });
  const label = page
    .getByText('Your answer', { exact: false })
    .filter({ has: page.locator('.caption-live') });
  const answer = 'Running several tools at once slowed my editor down. '.repeat(
    12
  );
  const next = 'I measured memory usage before writing a prototype. '.repeat(4);
  await page.evaluate((text) => window.caption(text), answer);
  await label.waitFor();
  const atEnd = () =>
    page.waitForFunction(() => {
      const el = document.querySelector('.transcript');
      return (
        el.scrollTop > 0 && el.scrollHeight - el.clientHeight - el.scrollTop < 3
      );
    });
  await atEnd();
  const pos = await label.boundingBox();
  await transcript.evaluate((el) => (el.scrollTop = 0));
  await page.locator('.transcript[data-newer]').waitFor();
  await page.evaluate((text) => window.caption(text), answer + next);
  await page.waitForFunction(
    (text) => document.querySelector('.transcript').textContent === text,
    (answer + next).trim()
  );
  assert.equal(await transcript.evaluate((el) => el.scrollTop), 0);
  assert.deepEqual(await label.boundingBox(), pos);
  await transcript.focus();
  await page.keyboard.press('End');
  await atEnd();
  for (const [width, height] of [
    [390, 844],
    [320, 650],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await atEnd();
    const title = page.getByRole('heading', { name: question });
    assert.ok(await title.evaluate((el) => el.scrollHeight <= el.clientHeight));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    assert.ok(
      await button('End interview').evaluate(
        (el) => el.getBoundingClientRect().bottom <= innerHeight
      )
    );
  }
  await button('End interview').click();
});
