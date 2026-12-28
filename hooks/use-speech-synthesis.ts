import { useCallback, useRef, useState } from 'react';
import { usePlan } from '@/lib/chatgpt/provider';
import { playStream, browserVoice } from '@/lib/voice/playback';
import type { Meter } from '@/lib/voice/meter';

export function useSpeechSynthesis(
  prime: () => AudioContext | null,
  meter: Meter
) {
  const { getTicket } = usePlan();
  const request = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<'idle' | 'buffering' | 'speaking'>('idle');
  const [error, setError] = useState('');
  const stop = useCallback(() => request.current?.abort(), []);
  const speak = useCallback(
    async (text: string) => {
      stop();
      const controller = new AbortController();
      request.current = controller;
      const { signal } = controller;
      setError('');
      setPhase('buffering');
      let audible = false;
      const started = () => {
        audible = true;
        setPhase('speaking');
      };
      try {
        const ctx = prime();
        if (!ctx) throw new Error('No Web Audio');
        await playStream(ctx, await getTicket(), text, signal, started, meter);
      } catch {
        if (signal.aborted) return;
        if (audible) {
          setError('Playback was interrupted. The full question is below.');
          return;
        }
        try {
          setError('Using your browser’s voice.');
          await browserVoice(text, signal, started);
        } catch {
          if (!signal.aborted)
            setError('Audio unavailable. Read the question below.');
        }
      } finally {
        if (request.current === controller) {
          request.current = null;
          setPhase('idle');
        }
      }
    },
    [getTicket, meter, prime, stop]
  );
  return { phase, error, speak, stop };
}
