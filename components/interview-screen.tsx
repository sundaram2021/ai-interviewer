'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioRecorder } from '@/hooks/use-audio-recorder';
import { useSpeechRecognition } from '@/hooks/use-speech-recognition';
import { useSpeechSynthesis } from '@/hooks/use-speech-synthesis';
import { useInterviewSession } from '@/hooks/use-interview-session';
import { useInterviewStart } from '@/hooks/use-interview-start';
import { EndInterview } from './end-interview';
import { InterviewControls } from './interview-controls';
import { InterviewStatus } from './interview-status';

interface InterviewScreenProps {
  userId: string;
  profile: string;
  candidateName: string;
  targetRole: string;
  onReset: () => void;
}

export function InterviewScreen({
  userId,
  profile,
  candidateName,
  targetRole,
  onReset,
}: InterviewScreenProps) {
  const {
    contextRef,
    ask,
    append,
    compacted,
    loading,
    error: sessionError,
  } = useInterviewSession({
    userId,
    profile,
    candidateName,
    targetRole,
  });
  const lastSpeechAtRef = useRef(0);
  const noteSpeechActivity = useCallback(() => {
    lastSpeechAtRef.current = Date.now();
  }, []);
  const {
    isRecording,
    isTranscribing,
    error: transcriptionError,
    hadSpeechRef,
    hitMaxRef,
    cancelRecording,
    startRecording,
    stopRecording,
  } = useAudioRecorder({ lastSpeechAtRef });
  const { isPlaying, error: speechError, speak, stop } = useSpeechSynthesis();
  const [userCaption, setUserCaption] = useState('');
  const [interviewerCaption, setInterviewerCaption] = useState('');
  const { start: startLiveTranscript, stop: stopLiveTranscript } =
    useSpeechRecognition(setUserCaption, noteSpeechActivity);

  const activeRef = useRef(false);
  const listeningRef = useRef(false);
  const listenRef = useRef<() => Promise<void>>(async () => {});

  const scheduleListening = useCallback(() => {
    window.setTimeout(() => {
      void listenRef.current();
    }, 300);
  }, []);

  const submit = useCallback(
    async (answer: string) => {
      const reply = await ask(
        answer
          ? [...contextRef.current.messages, { role: 'user', content: answer }]
          : []
      );
      if (!activeRef.current || !reply?.content) return;
      append([{ role: 'assistant', content: reply.content }]);
      setUserCaption('');
      setInterviewerCaption('');
      await speak(reply.content, setInterviewerCaption);
      if (activeRef.current) {
        setInterviewerCaption(reply.content);
        scheduleListening();
      }
    },
    [ask, append, contextRef, speak, scheduleListening]
  );

  const listenForAnswer = useCallback(async () => {
    if (!activeRef.current || listeningRef.current) return;

    listeningRef.current = true;
    setUserCaption('');
    startLiveTranscript();
    let combined = '';
    let hitMax = false;
    let segments = 0;
    do {
      const part = await startRecording({ autoStopOnSilence: true });
      if (part === null) {
        stopLiveTranscript();
        listeningRef.current = false;
        return;
      }
      segments += 1;
      combined = `${combined} ${part}`.trim();
      const reachedMax = hitMaxRef.current;
      hitMax = hitMax || reachedMax;
      if (!reachedMax) break;
      if (!hadSpeechRef.current && !part) break;
    } while (activeRef.current && segments < 6);
    const liveTranscript = stopLiveTranscript();
    listeningRef.current = false;

    if (!activeRef.current) return;

    const answer = (
      hitMax && liveTranscript.length > combined.length
        ? liveTranscript
        : combined || liveTranscript
    ).trim();
    if (!answer) {
      setUserCaption('');
      scheduleListening();
      return;
    }

    setUserCaption(answer);
    await submit(answer);
  }, [
    submit,
    hadSpeechRef,
    hitMaxRef,
    scheduleListening,
    startLiveTranscript,
    startRecording,
    stopLiveTranscript,
  ]);

  useEffect(() => {
    listenRef.current = listenForAnswer;
  }, [listenForAnswer]);

  useInterviewStart({
    activeRef,
    listeningRef,
    submit,
    stopLiveTranscript,
    stopSpeech: stop,
    cancelRecording,
  });

  const handleEndInterview = () => {
    activeRef.current = false;
    stopLiveTranscript();
    stop();
    cancelRecording();
    onReset();
  };

  const handleUserResponse = () => {
    if (isRecording) void stopRecording();
    else void listenForAnswer();
  };

  return (
    <div className="flex min-h-80 sm:min-h-[60dvh] w-full max-w-4xl flex-col items-center justify-between px-4 py-6">
      <InterviewStatus
        loading={loading}
        isRecording={isRecording}
        isPlaying={isPlaying}
        isTranscribing={isTranscribing}
        compacted={compacted}
        speechError={speechError}
        transcriptionError={transcriptionError}
        sessionError={sessionError}
      />

      {sessionError && (
        <button
          type="button"
          className="mt-2 rounded-xl border border-zinc-700 px-4 py-2 text-sm hover:bg-zinc-800"
          disabled={loading}
          onClick={() => void submit(userCaption)}
        >
          Retry this turn
        </button>
      )}

      <InterviewControls
        needsRetry={Boolean(sessionError)}
        isRecording={isRecording}
        isPlaying={isPlaying}
        loading={loading}
        isTranscribing={isTranscribing}
        interviewerCaption={interviewerCaption}
        userCaption={userCaption}
        onToggleMic={handleUserResponse}
      />

      <EndInterview onEnd={handleEndInterview} />
    </div>
  );
}
