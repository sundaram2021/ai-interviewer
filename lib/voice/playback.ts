import { monitor, type Meter } from './meter';

export async function playStream(
  ctx: AudioContext,
  ticket: string,
  text: string,
  signal: AbortSignal,
  started: () => void,
  meter: Meter
) {
  if (ctx.state !== 'running') throw new Error('Playback blocked');
  const deadline = new AbortController();
  const playback = AbortSignal.any([signal, deadline.signal]);
  let timer = window.setTimeout(() => deadline.abort(), 8000);
  const nodes = new Set<AudioBufferSourceNode>();
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  const disconnect = monitor(gain, meter);
  let position = 0;
  let carry: number | undefined;
  let tail: Promise<void> | undefined;
  try {
    const response = await fetch('/api/speech?mode=tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket, text }),
      signal: playback,
    });
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get('content-type')?.startsWith('audio/pcm')
    )
      throw new Error('Speech unavailable');
    const reader = response.body.getReader();
    while (true) {
      const { value, done } = await reader.read();
      playback.throwIfAborted();
      if (done) break;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => deadline.abort(), 6000);
      // Transport chunks may split a little-endian 16-bit sample in two.
      const bytes =
        carry === undefined ? value : new Uint8Array(value.length + 1);
      if (carry !== undefined) {
        bytes[0] = carry;
        bytes.set(value, 1);
      }
      carry = bytes.length % 2 ? bytes[bytes.length - 1] : undefined;
      if (bytes.length < 2) continue;
      const buffer = ctx.createBuffer(1, Math.floor(bytes.length / 2), 24000);
      const pcm = buffer.getChannelData(0);
      const data = new DataView(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength
      );
      for (let i = 0; i < pcm.length; i++)
        pcm[i] = data.getInt16(i * 2, true) / 32768;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      nodes.add(source);
      tail = new Promise<void>((resolve) => {
        source.onended = () => {
          nodes.delete(source);
          resolve();
        };
      });
      if (!position) started();
      // Schedule against the audio clock. Only re-buffer on underrun.
      position =
        position > ctx.currentTime ? position : ctx.currentTime + 0.055;
      source.start(position);
      position += buffer.duration;
    }
    if (!tail || carry !== undefined) throw new Error('Incomplete audio');
    window.clearTimeout(timer);
    timer = window.setTimeout(
      () => deadline.abort(),
      Math.max(0, position - ctx.currentTime) * 1000 + 1800
    );
    const interrupted = new Promise<never>((_, reject) => {
      playback.throwIfAborted();
      playback.addEventListener('abort', () => reject(playback.reason), {
        once: true,
      });
    });
    await Promise.race([tail, interrupted]);
  } finally {
    window.clearTimeout(timer);
    deadline.abort();
    for (const source of nodes) source.stop();
    disconnect();
    gain.disconnect();
  }
}

export function browserVoice(
  text: string,
  signal: AbortSignal,
  started: () => void
) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance)
      return reject();
    const voice = new SpeechSynthesisUtterance(text);
    voice.lang = 'en-IN';
    const cancel = () => finish(false);
    let timer = window.setTimeout(cancel, 4000);
    function finish(ok: boolean) {
      signal.removeEventListener('abort', cancel);
      window.clearTimeout(timer);
      voice.onend = voice.onstart = voice.onerror = null;
      if (ok) resolve();
      else {
        window.speechSynthesis.cancel();
        reject();
      }
    }
    voice.onstart = () => {
      started();
      window.clearTimeout(timer);
      timer = window.setTimeout(cancel, Math.max(10000, text.length * 110));
    };
    voice.onend = () => finish(true);
    voice.onerror = cancel;
    signal.addEventListener('abort', cancel, { once: true });
    try {
      window.speechSynthesis.speak(voice);
    } catch {
      cancel();
    }
  });
}
