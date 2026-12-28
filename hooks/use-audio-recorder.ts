import { useCallback, useRef, useState } from 'react';
import { usePlan } from '@/lib/chatgpt/provider';
import { capture } from '@/lib/voice/capture';
import type { Meter } from '@/lib/voice/meter';
import { postWithRetry, waitForRetry } from '@/lib/voice/retry';

interface Options {
  prime: () => AudioContext | null;
  meter: Meter;
  startLive: (track: MediaStreamTrack) => void;
  stopLive: () => Promise<string>;
  lastWord: () => number;
}

async function transcribe(
  audio: Promise<Blob>,
  getTicket: () => Promise<string>,
  signal: AbortSignal
): Promise<string | null> {
  try {
    const blob = await audio;
    signal.throwIfAborted();
    const data = new FormData();
    data.set('ticket', await getTicket());
    data.set('file', blob, 'audio.' + (blob.type.split('/')[1] || 'webm'));
    const result = await postWithRetry(
      '/api/speech?mode=stt',
      { method: 'POST', body: data },
      signal,
      15000
    );
    if (result.ok) {
      const { transcript } = await result.json();
      if (typeof transcript === 'string') return transcript.trim();
    }
  } catch {
    /* Browser captions can recover a failed or empty transcript. */
  }
  return null;
}

async function waitForPermission(signal: AbortSignal) {
  // Respect a denied prompt. Resume only after the user grants permission.
  const permission = await navigator.permissions
    ?.query({ name: 'microphone' as PermissionName })
    .catch(() => null);
  if (permission) {
    while (permission.state !== 'granted') await waitForRetry(500, signal);
    return;
  }
  // On browsers without a microphone permission query, wait for the user
  // to return from settings instead of repeatedly showing permission prompts.
  await new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const done = () => {
      window.removeEventListener('focus', done);
      navigator.mediaDevices?.removeEventListener('devicechange', done);
      signal.removeEventListener('abort', done);
      if (signal.aborted) reject(signal.reason);
      else resolve();
    };
    window.addEventListener('focus', done);
    navigator.mediaDevices?.addEventListener('devicechange', done);
    signal.addEventListener('abort', done);
  });
}

export function useAudioRecorder({
  prime,
  meter,
  startLive,
  stopLive,
  lastWord,
}: Options) {
  const { getTicket } = usePlan();
  const [phase, setPhase] = useState<
    'idle' | 'opening' | 'recording' | 'transcribing' | 'recovering'
  >('idle');
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  const fallback = useRef(false);
  const cancelRecording = useCallback(() => {
    active.current?.abort();
    active.current = null;
    void stopLive();
  }, [stopLive]);

  const record = useCallback(async () => {
    if (active.current) return null;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    let failures = 0;
    let repeat = false;
    setError('');
    try {
      while (!signal.aborted) {
        const uploads: Promise<string | null>[] = [];
        const attempt = new AbortController();
        const input = AbortSignal.any([signal, attempt.signal]);
        setPhase('opening');
        try {
          await capture({
            signal: input,
            context: prime(),
            fallback: fallback.current,
            lastWord,
            onLevel(volume) {
              if (repeat && volume > 0) {
                setError('');
                repeat = false;
              }
              meter(volume);
            },
            onStart(track) {
              if (!repeat) setError('');
              setPhase('recording');
              startLive(track);
            },
            onSegment(audio) {
              uploads.push(transcribe(audio, getTicket, input));
            },
          });
        } catch (error) {
          repeat = false;
          attempt.abort();
          await stopLive();
          if (signal.aborted) return null;
          setPhase('recovering');
          if (
            error instanceof DOMException &&
            ['NotAllowedError', 'SecurityError'].includes(error.name)
          ) {
            setError(
              'Allow microphone access in your browser. Listening will resume automatically.'
            );
            await waitForPermission(signal);
          } else {
            fallback.current = true;
            setError(
              'Microphone disconnected. Check your input device. Reconnecting…'
            );
          }
          await waitForRetry(Math.min(++failures * 800, 5000), signal);
          continue;
        }
        signal.throwIfAborted();
        setPhase('transcribing');
        const [segments, live] = await Promise.all([
          Promise.all(uploads),
          stopLive(),
        ]);
        signal.throwIfAborted();
        const missing = !segments.length || segments.some((s) => !s);
        const transcript = segments.join(' ').trim();
        // Never submit only a surviving fragment if a different upload failed.
        const answer =
          missing && live.trim()
            ? live.trim()
            : segments.includes(null)
              ? ''
              : transcript;
        if (answer) {
          setError('');
          return answer;
        }
        setPhase('recovering');
        repeat = true;
        setError(
          segments.includes(null)
            ? 'Couldn’t transcribe that answer. Please say it again.'
            : 'I didn’t catch that. Please say it again.'
        );
        // Switch input paths if this device returns empty audio repeatedly.
        fallback.current = !fallback.current;
        await waitForRetry(Math.min(++failures * 220, 2000), signal);
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPhase('idle');
      }
    }
    return null;
  }, [prime, meter, lastWord, startLive, getTicket, stopLive]);
  return { phase, error, record, cancelRecording };
}
