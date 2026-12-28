'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioRecorder } from '@/hooks/use-audio-recorder';
import { useSpeechRecognition } from '@/hooks/use-speech-recognition';
import { useSpeechSynthesis } from '@/hooks/use-speech-synthesis';
import { useInterviewSession } from '@/hooks/use-interview-session';
import { InterviewControls, RoomHeader } from './interview-controls';
import { MicrophoneStage } from './microphone-stage';

interface InterviewScreenProps {
  userId: string;
  profile: string;
  candidateName: string;
  targetRole: string;
  prime: () => AudioContext | null;
  onReset: () => void;
}

export function InterviewScreen(props: InterviewScreenProps) {
  const { prime, targetRole, candidateName, onReset } = props;
  const session = useInterviewSession(props);
  const [answer, setAnswer] = useState('');
  const [question, setQuestion] = useState('');
  const [turn, setTurn] = useState(0);
  const [pause, setPause] = useState(1400);
  const delay = useRef(pause);
  const speechAt = useRef(0);
  const active = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  const meter = useCallback((volume: number) => {
    stage.current?.style.setProperty(
      '--level',
      String(Math.min(1, volume * 9))
    );
  }, []);
  const noteWord = useCallback(() => {
    speechAt.current = Date.now();
  }, []);
  const live = useSpeechRecognition(setAnswer, noteWord);
  const voice = useSpeechSynthesis(prime, meter);
  const recorder = useAudioRecorder({
    prime,
    meter,
    startLive: live.start,
    stopLive: live.stop,
    lastWord: useCallback(() => speechAt.current, []),
    pause: useCallback(() => delay.current, []),
  });
  const { record, cancelRecording } = recorder;
  const { speak, stop } = voice;
  const { ask, contextRef, append } = session;

  // Each interview has a single owner of the audio devices. Await the speaker
  // before opening the microphone and release it before asking the next turn.
  const run = useCallback(
    async (initial: string | null, retryAudio = false) => {
      let text = initial;
      while (active.current) {
        if (text === null) {
          speechAt.current = 0;
          if (!retryAudio) setAnswer('');
          text = await record(retryAudio);
          retryAudio = false;
          if (!active.current || !text) return;
          setAnswer(text);
        }
        const reply = await ask(
          text
            ? [...contextRef.current.messages, { role: 'user', content: text }]
            : []
        );
        if (!active.current || !reply?.content) return;
        append([{ role: 'assistant', content: reply.content }]);
        setTurn((n) => n + 1);
        setAnswer('');
        setQuestion(reply.content);
        await speak(reply.content);
        text = null;
      }
    },
    [record, ask, append, contextRef, speak]
  );

  const shutDown = useCallback(() => {
    active.current = false;
    stop();
    cancelRecording();
  }, [stop, cancelRecording]);

  useEffect(() => {
    active.current = true;
    const timer = window.setTimeout(() => void run(''), 0);
    window.addEventListener('pagehide', shutDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', shutDown);
      shutDown();
    };
  }, [run, shutDown]);

  const recording = recorder.phase === 'recording';
  const playing = voice.phase !== 'idle';
  const status = session.loading
    ? question
      ? 'Considering your answer…'
      : 'Preparing your first question…'
    : voice.phase === 'buffering'
      ? 'Preparing audio…'
      : playing
        ? 'Interviewer speaking'
        : recording
          ? 'Listening'
          : recorder.phase === 'opening'
            ? 'Connecting microphone…'
            : recorder.phase === 'transcribing'
              ? 'Transcribing…'
              : session.error || recorder.error
                ? 'Paused'
                : 'Getting ready…';
  const failure = session.error || recorder.error;
  return (
    <div className="room">
      <RoomHeader
        targetRole={targetRole}
        pause={pause}
        onPauseChange={(ms) => {
          delay.current = ms;
          setPause(ms);
        }}
      />
      <main className="interview">
        <MicrophoneStage
          stage={stage}
          candidate={candidateName}
          speaking={voice.phase === 'speaking'}
          recording={recording}
          status={status}
        />
        <section className="captions" aria-label="Interview captions">
          <div className="cue">
            {turn ? `Question ${String(turn).padStart(2, '0')}` : 'Interviewer'}
          </div>
          <h1 key={turn} aria-live="polite">
            {question ||
              (session.error
                ? 'Couldn’t start the interview.'
                : 'Preparing your first question…')}
          </h1>
          <Answer text={answer} />
        </section>
        <div className="notices" role="status">
          {failure ? (
            <p className="warning">{failure}</p>
          ) : voice.error ? (
            <p>{voice.error}</p>
          ) : (
            session.compacted && (
              <p>Earlier conversation summarized to save context.</p>
            )
          )}
        </div>
      </main>
      <InterviewControls
        recording={recording}
        playing={playing}
        retryTurn={!!session.error}
        retryAudio={recorder.retryable}
        busy={
          session.loading ||
          recorder.phase === 'transcribing' ||
          recorder.phase === 'opening'
        }
        onRetryAudio={() => void run(null, true)}
        onAction={() => {
          prime();
          if (playing) stop();
          else if (recording) recorder.finish();
          else void run(session.error ? answer : null);
        }}
        onEnd={() => {
          shutDown();
          onReset();
        }}
      />
    </div>
  );
}

function Answer({ text }: { text: string }) {
  const area = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (area.current) area.current.scrollTop = area.current.scrollHeight;
  }, [text]);
  return (
    <div className="answer">
      {text && (
        <p ref={area}>
          <strong>You</strong>
          {text}
        </p>
      )}
    </div>
  );
}
