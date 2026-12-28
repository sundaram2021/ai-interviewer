'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { postWithRetry } from '@/lib/voice/retry';
import { emptyContext, normalizeContext } from '@/lib/context';
import { usePlan } from '@/lib/chatgpt/provider';
import type {
  ChatMessage,
  InterviewContext,
  InterviewResponseBody,
} from '@/lib/types';

interface Options {
  userId: string;
  profile: string;
  candidateName: string;
  targetRole: string;
}

export function useInterviewSession({
  userId,
  profile,
  candidateName,
  targetRole,
}: Options) {
  const { select } = usePlan();
  const contextRef = useRef<InterviewContext>(emptyContext());
  const abort = useRef<AbortController | null>(null);
  const [compacted, setCompacted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => abort.current?.abort(), []);

  const send = useCallback(
    async (messages: ChatMessage[]) => {
      setError('');
      try {
        const controller = new AbortController();
        abort.current = controller;
        const response = await postWithRetry(
          '/api/interview',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              selection: await select(),
              userId,
              profile,
              candidateName,
              targetRole,
              context: { ...contextRef.current, messages },
            }),
          },
          controller.signal,
          120_000
        );
        const data =
          (await response.json()) as Partial<InterviewResponseBody> & {
            error?: string;
          };
        if (!response.ok) {
          throw new Error(data.error || 'Failed to get interview response');
        }

        if (!data.content?.trim() || !data.context)
          throw new Error('The interviewer could not complete this reply.');
        const next = normalizeContext(data.context);
        contextRef.current = next;
        setCompacted(Boolean(data.compacted));
        return {
          content: data.content,
          compacted: Boolean(data.compacted),
        };
      } catch (requestError) {
        const message =
          requestError instanceof Error
            ? requestError.message
            : 'Failed to get interview response';
        setError(message);
        return null;
      }
    },
    [userId, profile, candidateName, targetRole, select]
  );

  const append = useCallback((messages: ChatMessage[]) => {
    contextRef.current = {
      ...contextRef.current,
      messages: [...contextRef.current.messages, ...messages],
    };
  }, []);

  const ask = useCallback(
    async (messages: ChatMessage[]) => {
      setLoading(true);
      try {
        return await send(messages);
      } finally {
        setLoading(false);
      }
    },
    [send]
  );

  return { contextRef, ask, append, compacted, loading, error };
}
