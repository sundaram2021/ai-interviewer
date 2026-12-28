'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePlan } from '@/lib/chatgpt/provider';
import { ProfileModal } from './profile-modal';
import { Home } from './home';
import { prepareInput } from '@/lib/voice/pcm';
import { Brand } from './brand';
import { PlanControls } from './plan-controls';
import type { CandidateAnalysis } from '@/lib/types';

const InterviewScreen = dynamic(
  () => import('./interview-screen').then((module) => module.InterviewScreen),
  {
    ssr: false,
    loading: () => (
      <p className="m-auto" role="status">
        Opening the studio…
      </p>
    ),
  }
);

type Profile = Pick<
  CandidateAnalysis,
  'profile' | 'candidateName' | 'targetRole'
> & { userId: string };

export function InterviewerContainer() {
  const { account } = usePlan();
  const [session, setSession] = useState<Profile | null>(null);
  const audio = useRef<AudioContext | null>(null);
  // Mobile browsers may require a user gesture before the first sound.
  const prime = useCallback(() => {
    try {
      audio.current ??= new AudioContext({ latencyHint: 'interactive' });
      void prepareInput(audio.current);
      void audio.current.resume().catch(() => {});
    } catch {
      /* Browser voice and text remain available. */
    }
    return audio.current;
  }, []);
  const release = useCallback(() => {
    const ctx = audio.current;
    audio.current = null;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
  }, []);
  useEffect(() => release, [release]);

  if (!account) return <Home />;
  if (session)
    return (
      <InterviewScreen
        {...session}
        prime={prime}
        onReset={() => {
          release();
          setSession(null);
        }}
      />
    );
  return (
    <div className="setup-page">
      <header className="site-header frame">
        <Brand />
        <PlanControls accountOnly />
      </header>
      <main className="setup">
        <ProfileModal onComplete={setSession} prime={prime} />
      </main>
    </div>
  );
}
