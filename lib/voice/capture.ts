import { monitor, type Meter } from './meter';

interface Options {
  context: AudioContext | null;
  signal: AbortSignal;
  onLevel: Meter;
  onStart: (finish: () => void) => void;
  onSegment: (blob: Blob) => void;
  lastWord: () => number;
  pause: () => number;
}

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

async function openMic(signal: AbortSignal) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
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

export async function capture({
  context,
  signal,
  onLevel,
  onStart,
  onSegment,
  lastWord,
  pause,
}: Options) {
  const stream = await openMic(signal);
  let disconnect: (() => void) | undefined;
  try {
    signal.throwIfAborted();
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState === 'ended')
      throw new Error('No active microphone. Reconnect it and try again.');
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
      const start = Date.now();
      let speechAt = 0;
      let noise = 0.003;
      let consecutive = 0;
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
            onSegment(blobs.get(sent)!);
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
        timer = window.setTimeout(() => {
          if (count === 6 || (disconnect && !speechAt && lastWord() < start))
            return finish();
          // Start the next independent container on the same live track
          // before retiring this one. Never wait for an upload here.
          try {
            begin();
            recorder.stop();
          } catch (error) {
            fail(error);
          }
        }, 28000);
      }
      begin();
      signal.addEventListener('abort', abort, { once: true });
      track.onended = lost;
      track.onmute = () => {
        muteTimer = window.setTimeout(lost, 4000);
      };
      track.onunmute = () => window.clearTimeout(muteTimer);
      if (context) {
        try {
          disconnect = monitor(
            context.createMediaStreamSource(stream),
            (volume) => {
              onLevel(volume);
              if (finished || finishing || track.muted) return;
              const now = Date.now();
              const word = lastWord();
              if (word >= start) speechAt = Math.max(word, speechAt);
              const voice =
                volume > Math.max(0.009, Math.min(0.04, noise * 3.5));
              if (!voice) noise = 0.94 * noise + 0.06 * volume;
              consecutive = voice ? consecutive + 1 : 0;
              if (consecutive >= 2) speechAt = now;
              const delay = pause();
              if (
                delay &&
                speechAt &&
                now - start >= 1200 &&
                now - speechAt >= delay
              )
                finish();
            }
          );
        } catch {
          /* Manual finish and segment limits still work. */
        }
      }
      onStart(finish);
    });
  } finally {
    stopTracks(stream);
    disconnect?.();
  }
}
