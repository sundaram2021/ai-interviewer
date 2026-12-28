import { monitor, type Meter } from './meter';
import { capturePcm, prepareInput } from './pcm';
import { speechGate } from './activity';

export interface CaptureOptions {
  context: AudioContext | null;
  signal: AbortSignal;
  onLevel: Meter;
  onStart: (track: MediaStreamTrack) => void;
  onSegment: (audio: Promise<Blob>) => void;
  lastWord: () => number;
  fallback: boolean;
}

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

async function openMic(signal: AbortSignal) {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error(
      'Use a browser with microphone recording over HTTPS or localhost.'
    );
  const pending = navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(25000)]);
  const interrupted = new Promise<never>((_, reject) => {
    deadline.throwIfAborted();
    deadline.addEventListener('abort', () => reject(deadline.reason), {
      once: true,
    });
  });
  try {
    return await Promise.race([pending, interrupted]);
  } catch (error) {
    // The browser can grant permission after cancellation or timeout.
    void pending.then(stopTracks, () => {});
    throw error;
  }
}

export async function capture(options: CaptureOptions) {
  const { signal, context } = options;
  const stream = await openMic(signal);
  try {
    signal.throwIfAborted();
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState === 'ended')
      throw new Error('No active microphone. Reconnecting…');
    if (
      !options.fallback &&
      context &&
      context.state === 'running' &&
      (await prepareInput(context))
    ) {
      return await capturePcm(context, stream, options);
    }
    if (!window.MediaRecorder)
      throw new Error('Microphone recording is unavailable in this browser.');
    return await captureRecorder(stream, track, options);
  } finally {
    stopTracks(stream);
  }
}

async function captureRecorder(
  stream: MediaStream,
  track: MediaStreamTrack,
  { context, signal, onLevel, onStart, onSegment, lastWord }: CaptureOptions
) {
  let disconnect: (() => void) | undefined;
  try {
    signal.throwIfAborted();
    const mimeType = [
      'audio/webm;codecs=opus',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/webm',
      'audio/wav',
    ].find((type) => MediaRecorder.isTypeSupported(type));
    await new Promise<void>((resolve, reject) => {
      let current: MediaRecorder;
      let timer: number;
      let muteTimer: number;
      let watchdog: number;
      let pending = 0;
      let count = 0;
      let finishing = false;
      let finished = false;
      const detect = speechGate(lastWord);
      let started = false;
      const blobs = new Map<number, Blob>();
      let sent = 0;
      const cleanup = () => {
        finished = true;
        signal.removeEventListener('abort', abort);
        track.onended = track.onmute = track.onunmute = null;
        window.clearTimeout(timer);
        window.clearTimeout(muteTimer);
        window.clearTimeout(watchdog);
      };
      const fail = (reason: unknown) => {
        if (finished) return;
        cleanup();
        reject(reason);
      };
      const lost = () =>
        fail(
          new Error('Microphone disconnected. Reconnect it and record again.')
        );
      const abort = () => fail(signal.reason);
      const finish = () => {
        if (finishing || finished) return;
        finishing = true;
        window.clearTimeout(timer);
        watchdog = window.setTimeout(lost, 2000);
        if (current.state !== 'inactive') current.stop();
      };

      function begin() {
        const recorder = new MediaRecorder(
          stream,
          mimeType ? { mimeType } : undefined
        );
        const index = count++;
        pending++;
        const chunks: Blob[] = [];
        recorder.ondataavailable = (event) => {
          if (!finished && event.data.size) chunks.push(event.data);
        };
        recorder.onerror = lost;
        recorder.onstop = () => {
          if (finished) return;
          if (current === recorder && !finishing) return lost();
          const type = (
            recorder.mimeType ||
            chunks[0]?.type ||
            'audio/webm'
          ).split(';')[0];
          const blob = new Blob(chunks, { type });
          if (!blob.size)
            return fail(
              new Error(
                'No audio captured. Check your microphone and try again.'
              )
            );
          blobs.set(index, blob);
          while (blobs.has(sent)) {
            onSegment(Promise.resolve(blobs.get(sent)!));
            blobs.delete(sent++);
          }
          pending--;
          if (finishing && !pending) {
            cleanup();
            resolve();
          }
        };
        recorder.start();
        current = recorder;
        timer = window.setTimeout(
          () => {
            if (count === 6 || !started) return finish();
            // Start the next independent container on the same live track
            // before retiring this one. Never wait for an upload here.
            try {
              begin();
              recorder.stop();
            } catch (error) {
              fail(error);
            }
          },
          context?.state === 'running' ? 28000 : 8000
        );
      }
      begin();
      signal.addEventListener('abort', abort, { once: true });
      track.onended = lost;
      track.onmute = () => {
        muteTimer = window.setTimeout(lost, 4000);
      };
      track.onunmute = () => window.clearTimeout(muteTimer);
      const inspect = (volume: number) => {
        if (finished || finishing || track.muted) return;
        const state = detect(volume);
        started = state.started;
        onLevel(state.talking ? Math.max(volume, 0.003) : 0);
        if (state.finished) finish();
      };
      if (context && context.state === 'running') {
        try {
          disconnect = monitor(
            context.createMediaStreamSource(stream),
            inspect
          );
        } catch {
          /* Use browser speech activity below. */
        }
      }
      if (!disconnect) {
        const tick = window.setInterval(() => inspect(0), 100);
        disconnect = () => {
          window.clearInterval(tick);
          onLevel(0);
        };
      }
      onStart(track);
    });
  } finally {
    disconnect?.();
  }
}
