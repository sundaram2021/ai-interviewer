'use client';

import { useCallback, useEffect, useRef } from 'react';

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface RecognitionEvent {
  results: ArrayLike<RecognitionResult>;
}

interface RecognitionErrorEvent {
  error?: string;
}

interface RecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
}

type RecognitionCtor = new () => RecognitionInstance;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return scope.SpeechRecognition || scope.webkitSpeechRecognition || null;
}

export function useSpeechRecognition(
  onPartial: (text: string) => void,
  onActivity?: () => void
) {
  const recognitionRef = useRef<RecognitionInstance | null>(null);
  const finalRef = useRef('');
  const committedRef = useRef('');
  const partialRef = useRef('');
  const restartRef = useRef(false);

  useEffect(() => {
    return () => {
      restartRef.current = false;
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      try {
        recognition?.abort();
      } catch {
        // Recognition may already be stopped.
      }
    };
  }, []);

  const start = useCallback(
    (track: MediaStreamTrack) => {
      finalRef.current = '';
      committedRef.current = '';
      partialRef.current = '';
      const Ctor = getRecognitionCtor();
      if (!Ctor) return;

      const previous = recognitionRef.current;
      recognitionRef.current = null;
      try {
        previous?.abort();
      } catch {
        // Ignore a recognition session that already ended.
      }

      let recognition: RecognitionInstance;
      try {
        recognition = new Ctor();
      } catch {
        return;
      }
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-IN';
      recognition.onresult = (event) => {
        if (recognitionRef.current !== recognition) return;
        let finalText = committedRef.current;
        let interimText = '';
        for (let index = 0; index < event.results.length; index += 1) {
          const result = event.results[index];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) finalText += ' ' + text;
          else interimText += text;
        }
        finalRef.current = finalText.trim();
        partialRef.current = interimText.trim();
        if (interimText || finalRef.current) onActivity?.();
        onPartial(`${finalText} ${interimText}`.trim());
      };
      recognition.onerror = (event) => {
        if (recognitionRef.current !== recognition) return;
        if (
          event.error === 'not-allowed' ||
          event.error === 'service-not-allowed' ||
          event.error === 'network' ||
          event.error === 'audio-capture' ||
          event.error === 'aborted'
        ) {
          restartRef.current = false;
        }
      };
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return;
        committedRef.current = finalRef.current + ' ';
        if (!restartRef.current) return;
        try {
          recognition.start(track);
        } catch {
          restartRef.current = false;
        }
      };

      recognitionRef.current = recognition;
      restartRef.current = true;
      try {
        recognition.start(track);
      } catch {
        restartRef.current = false;
      }
    },
    [onActivity, onPartial]
  );

  const stop = useCallback(async () => {
    restartRef.current = false;
    const recognition = recognitionRef.current;
    const current = () =>
      [finalRef.current, partialRef.current].join(' ').trim();
    if (!recognition) return current();
    // Some engines only produce final words after stop(). Drain them while
    // the speech upload is running, without waiting on a stalled recognizer.
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(finish, 220);
      function finish() {
        window.clearTimeout(timer);
        recognition!.onend = null;
        resolve();
      }
      recognition.onend = finish;
      try {
        recognition.stop();
      } catch {
        finish();
      }
    });
    if (recognitionRef.current === recognition) recognitionRef.current = null;
    try {
      recognition.abort();
    } catch {
      /* Already ended. */
    }
    return current();
  }, []);
  return { start, stop };
}
