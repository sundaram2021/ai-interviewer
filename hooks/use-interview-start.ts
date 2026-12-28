'use client';

import { useEffect } from 'react';

interface Options {
  activeRef: { current: boolean };
  listeningRef: { current: boolean };
  submit: (answer: string) => Promise<void>;
  stopLiveTranscript: () => void;
  stopSpeech: () => void;
  cancelRecording: () => void;
}

export function useInterviewStart({
  activeRef,
  listeningRef,
  submit,
  stopLiveTranscript,
  stopSpeech,
  cancelRecording,
}: Options) {
  useEffect(() => {
    activeRef.current = true;
    const timer = window.setTimeout(() => void submit(''), 0);

    return () => {
      window.clearTimeout(timer);
      activeRef.current = false;
      listeningRef.current = false;
      stopLiveTranscript();
      stopSpeech();
      cancelRecording();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
