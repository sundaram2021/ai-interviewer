'use client';

import { useEffect, useState } from 'react';
import { PhoneOff } from 'lucide-react';
import { Brand } from './brand';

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

export function RoomHeader({ targetRole }: { targetRole: string }) {
  return (
    <header className="room-header frame">
      <Brand />
      <div className="role">{targetRole}</div>
      <Timer />
    </header>
  );
}

export function InterviewControls({ onEnd }: { onEnd: () => void }) {
  return (
    <footer className="dock frame">
      <button className="end" onClick={onEnd}>
        <PhoneOff size={17} />
        End interview
      </button>
    </footer>
  );
}
