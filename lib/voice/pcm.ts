import { speechGate } from './activity';
import { encodeVoice } from './wav';
import type { CaptureOptions } from './capture';

const modules = new WeakMap<AudioContext, Promise<boolean>>();
export function prepareInput(context: AudioContext) {
  if (!context.audioWorklet || !window.OfflineAudioContext)
    return Promise.resolve(false);
  let ready = modules.get(context);
  if (!ready) {
    ready = context.audioWorklet.addModule('/voice-input.js').then(
      () => true,
      () => false
    );
    modules.set(context, ready);
  }
  return ready;
}

export async function capturePcm(
  context: AudioContext,
  stream: MediaStream,
  options: CaptureOptions
) {
  const { signal, lastWord, onStart, onLevel, onSegment } = options;
  const track = stream.getAudioTracks()[0];
  const source = context.createMediaStreamSource(stream);
  const input = new AudioWorkletNode(context, 'voice-input', {
    channelCount: 1,
    channelCountMode: 'explicit',
  });
  const detect = speechGate(lastWord);
  let frames: Float32Array[] = [];
  let segments = 0;
  let lastFrame = Date.now();
  let mutedSince = 0;
  let timer: number | undefined;
  let abort: () => void = () => {};
  try {
    await new Promise<void>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.throwIfAborted();
      signal.addEventListener('abort', abort, { once: true });
      track.onended = () =>
        reject(new Error('Microphone disconnected. Reconnecting…'));
      input.onprocessorerror = () =>
        reject(new Error('Audio capture interrupted. Reconnecting…'));
      timer = window.setInterval(() => {
        if (track.muted) mutedSince ||= Date.now();
        else mutedSince = 0;
        if (
          Date.now() - lastFrame > 3000 ||
          (mutedSince && Date.now() - mutedSince > 3000)
        )
          reject(new Error('Microphone interrupted. Reconnecting…'));
      }, 1000);
      input.port.onmessage = ({ data: frame }: MessageEvent<Float32Array>) => {
        lastFrame = Date.now();
        if (signal.aborted || track.muted) return;
        let power = 0;
        for (const sample of frame) power += sample * sample;
        const volume = Math.sqrt(power / frame.length);
        const state = detect(volume);
        onLevel(state.talking ? Math.max(volume, 0.003) : 0);
        frames.push(frame);
        // Retain 400 ms before the first word. Waiting to think is free:
        // no silent chunks to transcribe and no timeout before speech starts.
        if (!state.started) {
          if (frames.length > 10) frames.shift();
          return;
        }
        const full = frames.length >= 700; // 28 seconds at 25 frames/s
        if (!full && !state.finished) return;
        // Leave a small tail after speech. A final silence-only segment may
        // follow a rollover, in which case the prior audio is already queued.
        if (state.finished) frames.splice(Math.max(0, frames.length - 19));
        if (frames.length) onSegment(encodeVoice(frames, context.sampleRate));
        frames = [];
        if (state.finished || ++segments === 6) resolve();
      };
      source.connect(input);
      input.connect(context.destination);
      onStart(track);
    });
  } finally {
    window.clearInterval(timer);
    signal.removeEventListener('abort', abort);
    track.onended = null;
    input.port.onmessage = null;
    input.port.close();
    input.disconnect();
    source.disconnect();
    onLevel(0);
  }
}
