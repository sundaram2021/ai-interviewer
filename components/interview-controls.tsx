'use client';

import { useRef, useEffect, useState } from 'react';
import {
  Mic,
  PhoneOff,
  RefreshCw,
  SkipForward,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import { Brand } from './brand';
import { PlanControls } from './plan-controls';

function Timer() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const interval = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - start) / 1000)),
      1000
    );
    return () => window.clearInterval(interval);
  }, []);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <span className="timer">
      {pad(Math.floor(elapsed / 60))}:{pad(elapsed % 60)}
    </span>
  );
}

export function RoomHeader({
  targetRole,
  pause,
  onPauseChange,
}: {
  targetRole: string;
  pause: number;
  onPauseChange: (value: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <header className="room-header frame">
      <Brand />
      <div className="role">{targetRole}</div>
      <Timer />
      <button
        className="square"
        aria-label="Interview settings"
        onClick={() => dialog.current?.showModal()}
      >
        <SlidersHorizontal size={18} />
      </button>
      <dialog className="modal" ref={dialog} aria-labelledby="settings-heading">
        <button
          className="close"
          aria-label="Close settings"
          onClick={() => dialog.current?.close()}
        >
          <X size={18} />
        </button>
        <div className="settings">
          <h2 id="settings-heading">Interview settings</h2>
          <PlanControls />
          <div>
            <label htmlFor="pause">Send my answer</label>
            <select
              id="pause"
              value={pause}
              onChange={(e) => onPauseChange(Number(e.target.value))}
            >
              <option value="800">After 0.8 seconds of silence</option>
              <option value="1400">After 1.4 seconds of silence</option>
              <option value="4000">After 4 seconds of silence</option>
              <option value="0">When I press Finish answer</option>
            </select>
          </div>
          <small>
            Audio continues while settings are open. Answers are limited to 2
            minutes 48 seconds. Refreshing clears this interview.
          </small>
          <PlanControls accountOnly />
        </div>
      </dialog>
    </header>
  );
}

interface Controls {
  playing: boolean;
  recording: boolean;
  busy: boolean;
  retryAudio: boolean;
  retryTurn: boolean;
  onAction: () => void;
  onRetryAudio: () => void;
  onEnd: () => void;
}
export function InterviewControls({
  playing,
  recording,
  busy,
  retryAudio,
  retryTurn,
  onAction,
  onRetryAudio,
  onEnd,
}: Controls) {
  return (
    <footer className="dock frame">
      {retryAudio && (
        <button className="secondary" onClick={onRetryAudio} disabled={busy}>
          <RefreshCw size={16} />
          Retry transcription
        </button>
      )}
      <button className="primary" disabled={busy} onClick={onAction}>
        {retryTurn ? (
          <>
            <RefreshCw size={17} />
            Retry this turn
          </>
        ) : playing ? (
          <>
            <SkipForward size={18} />
            Skip audio
          </>
        ) : recording ? (
          <>
            <Square size={15} fill="currentColor" />
            Finish answer
          </>
        ) : (
          <>
            <Mic size={17} />
            {retryAudio ? 'Record again' : 'Start mic'}
          </>
        )}
      </button>
      <button className="end" onClick={onEnd} aria-label="End interview">
        <PhoneOff size={17} />
        End interview
      </button>
    </footer>
  );
}
