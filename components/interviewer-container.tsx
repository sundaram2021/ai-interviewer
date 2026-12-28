'use client';

import { useState } from 'react';
import { ProfileModal } from './profile-modal';
import dynamic from 'next/dynamic';
import { PlanControls } from './plan-controls';
import type { CandidateAnalysis } from '@/lib/types';

const InterviewScreen = dynamic(
  () => import('./interview-screen').then((module) => module.InterviewScreen),
  { ssr: false }
);

type Profile = Pick<
  CandidateAnalysis,
  'profile' | 'candidateName' | 'targetRole'
> & { userId: string };

export function InterviewerContainer() {
  const [session, setSession] = useState<Profile | null>(null);
  return (
    <div className="flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-4">
      {!session ? (
        <ProfileModal onComplete={setSession} />
      ) : (
        <>
          <header className="mb-2 flex w-full max-w-sm flex-col items-center text-center">
            <h1 className="text-xl font-semibold text-zinc-100">
              {session.candidateName}
            </h1>
            <p className="mb-4 mt-1 text-sm text-zinc-400">
              Interviewing for {session.targetRole}
            </p>
            <div className="w-full">
              <PlanControls />
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              Refreshing clears this interview.
            </p>
          </header>
          <InterviewScreen {...session} onReset={() => setSession(null)} />
        </>
      )}
    </div>
  );
}
