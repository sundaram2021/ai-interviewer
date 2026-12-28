'use client';

import { useState } from 'react';
import { useLossWarning, usePlan } from '@/lib/chatgpt/provider';
import { PlanControls } from './plan-controls';
import { ArrowRight, Loader2 } from 'lucide-react';

interface ProfileModalProps {
  prime: () => void;
  onComplete: (profile: {
    userId: string;
    profile: string;
    candidateName: string;
    targetRole: string;
  }) => void;
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function ProfileModal({ onComplete, prime }: ProfileModalProps) {
  const [role, setRole] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const { model, select } = usePlan();
  useLossWarning(Boolean(role || githubUrl));
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!model || loading) return;
    if (!role.trim() || !githubUrl.trim()) {
      setError('Please provide a target role and a GitHub username or URL.');
      return;
    }

    prime();
    // Download the voice controls while the profile request is in flight.
    void import('./interview-screen').catch(() => {});
    setLoading(true);
    setError('');

    try {
      const selection = await select();
      const formData = new FormData();
      formData.append('ticket', selection.ticket);
      formData.append('model', selection.model);
      formData.append('role', role.trim());
      formData.append('githubUrl', githubUrl.trim());

      const res = await fetch('/api/analyze', {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(120_000),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to process profile');

      onComplete({
        userId: data.userId,
        profile: data.profile,
        candidateName: data.candidateName || 'Candidate',
        targetRole: data.targetRole || role.trim(),
      });
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'An error occurred during profiling.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <h1>Set up your interview</h1>
      <p>Enter your target role and public GitHub profile.</p>
      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="role">Target role</label>
          <input
            required
            maxLength={120}
            placeholder="e.g. Backend Engineer"
            id="role"
            autoComplete="off"
            disabled={loading}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="githubUrl">GitHub profile</label>
          <input
            required
            id="githubUrl"
            placeholder="Username or GitHub profile URL"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={loading}
            value={githubUrl}
            onChange={(e) => setGithubUrl(e.target.value)}
          />
        </div>
        <PlanControls disabled={loading} />
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        <button className="primary" type="submit" disabled={loading || !model}>
          {loading ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              Preparing interview…
            </>
          ) : (
            <>
              Start interview <ArrowRight size={18} />
            </>
          )}
        </button>
        <small>
          Questions use your ChatGPT plan’s Codex allowance. Sarvam handles
          voice. Answers send automatically when you stop speaking. Refreshing
          clears your interview.
        </small>
      </form>
    </>
  );
}
