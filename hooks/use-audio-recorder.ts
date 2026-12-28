import { useCallback, useRef, useState } from 'react';
import { usePlan } from '@/lib/chatgpt/provider';
import { capture } from '@/lib/voice/capture';
import type { Meter } from '@/lib/voice/meter';

type Segment = Blob | string;
type Options = {
  prime: () => AudioContext | null;
  meter: Meter;
  startLive: () => void;
  stopLive: () => string;
  lastWord: () => number;
  pause: () => number;
};

function describe(error: unknown) {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'Allow microphone access in your browser, then try again.';
      case 'NotFoundError':
        return 'Connect a microphone and try again.';
      case 'NotReadableError':
        return 'Your microphone is busy. Close other recording apps and try again.';
      case 'TimeoutError':
        return 'Microphone access timed out. Check permissions and try again.';
      default:
        return 'Recording was interrupted. Check your microphone and try again.';
    }
  }
  return error instanceof Error
    ? error.message
    : 'Unable to record. Please try again.';
}

async function transcribe(
  blob: Blob,
  getTicket: () => Promise<string>,
  signal: AbortSignal
): Promise<Segment> {
  try {
    const data = new FormData();
    data.set('ticket', await getTicket());
    const extension = blob.type.split('/')[1] || 'webm';
    data.append('file', blob, 'audio.' + extension);
    const res = await fetch('/api/speech?mode=stt', {
      method: 'POST',
      body: data,
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (res.ok) {
      const { transcript } = await res.json();
      if (typeof transcript === 'string') return transcript.trim();
    }
  } catch {
    /* Keep only failed audio in memory for an explicit retry. */
  }
  return blob;
}

export function useAudioRecorder({
  prime,
  meter,
  startLive,
  stopLive,
  lastWord,
  pause,
}: Options) {
  const { getTicket } = usePlan();
  const [phase, setPhase] = useState<
    'idle' | 'opening' | 'recording' | 'transcribing'
  >('idle');
  const [error, setError] = useState('');
  const [retryable, setRetryable] = useState(false);
  const saved = useRef<Segment[]>([]);
  const active = useRef<AbortController | null>(null);
  const finish = useRef<(() => void) | null>(null);
  const cancelRecording = useCallback(() => {
    active.current?.abort();
    active.current = null;
    finish.current = null;
    saved.current = [];
    stopLive();
  }, [stopLive]);

  const record = useCallback(
    async (retry = false) => {
      if (active.current) return null;
      const controller = new AbortController();
      active.current = controller;
      const { signal } = controller;
      setError('');
      setRetryable(false);
      const uploads: Promise<Segment>[] = [];
      try {
        let live = '';
        if (retry) {
          for (const segment of saved.current) {
            uploads.push(
              typeof segment === 'string'
                ? Promise.resolve(segment)
                : transcribe(segment, getTicket, signal)
            );
          }
        } else {
          saved.current = [];
          setPhase('opening');
          await capture({
            signal,
            context: prime(),
            pause,
            lastWord,
            onLevel: meter,
            onStart(stop) {
              finish.current = stop;
              setPhase('recording');
              startLive();
            },
            onSegment(blob) {
              uploads.push(transcribe(blob, getTicket, signal));
            },
          });
          finish.current = null;
          live = stopLive();
        }
        if (signal.aborted) return null;
        setPhase('transcribing');
        const segments = await Promise.all(uploads);
        if (signal.aborted) return null;
        if (segments.some((part) => typeof part !== 'string')) {
          saved.current = segments;
          setRetryable(true);
          setError(
            'Transcription failed. Retry the saved audio or record a new answer.'
          );
          return null;
        }
        saved.current = [];
        const answer = segments.join(' ').trim() || live.trim();
        if (!answer) {
          setError('No speech detected. Check your mic and try again.');
          return null;
        }
        return answer;
      } catch (error) {
        if (!signal.aborted) {
          controller.abort();
          stopLive();
          setError(describe(error));
        }
        return null;
      } finally {
        if (active.current === controller) {
          active.current = null;
          finish.current = null;
          setPhase('idle');
        }
      }
    },
    [prime, pause, lastWord, meter, getTicket, startLive, stopLive]
  );
  return {
    phase,
    error,
    retryable,
    record,
    cancelRecording,
    finish: () => finish.current?.(),
  };
}
