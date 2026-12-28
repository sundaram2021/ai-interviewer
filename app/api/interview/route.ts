import { NextRequest, NextResponse } from 'next/server';
import { getModel } from '@/lib/chatgpt/model';
import { planFailure } from '@/lib/chatgpt/errors';
import { normalizeContext, STARTER_MESSAGE } from '@/lib/context';
import { getBudgets, projectTokens, shouldCompact } from '@/lib/context-budget';
import { buildModelMessages, compactContext } from '@/lib/compaction';
import { buildSystemPrompt } from '@/lib/prompts';
import { interviewReply } from '@/lib/interview-tools';
import type { InterviewResponseBody } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const userId =
      typeof body.userId === 'string' ? body.userId.slice(0, 200) : '';
    const profile =
      typeof body.profile === 'string' ? body.profile.slice(0, 24_000) : '';
    const targetRole =
      typeof body.targetRole === 'string'
        ? body.targetRole.replace(/\s+/g, ' ').trim().slice(0, 120)
        : '';
    const candidateName =
      typeof body.candidateName === 'string'
        ? body.candidateName.replace(/\s+/g, ' ').trim().slice(0, 80)
        : '';

    if (!userId) {
      return NextResponse.json({ error: 'Missing userId' }, { status: 400 });
    }

    let context = normalizeContext(body.context);
    if (context.messages.length === 0) {
      context = { ...context, messages: [STARTER_MESSAGE] };
    }

    const budgets = getBudgets();
    const projectedTokens = projectTokens(context, profile);
    const generate = await getModel(body.selection, req.signal, 'voice');
    const previous = context;
    if (shouldCompact(projectedTokens, context, budgets.retryGapMessages)) {
      context = await compactContext(
        generate,
        context,
        projectedTokens,
        targetRole
      );
    }
    const compacted = previous !== context;
    const compactionMethod = compacted ? 'manual' : null;
    const result = await interviewReply(
      generate,
      buildSystemPrompt(profile, targetRole, candidateName),
      buildModelMessages(context)
    );
    const content = result.text;
    if (!content) throw new Error('Empty interview reply');
    const usage = {
      inputTokens: result.usage?.input_tokens ?? 0,
      outputTokens: result.usage?.output_tokens ?? 0,
      cacheReadTokens: result.usage?.input_tokens_details?.cached_tokens ?? 0,
      cacheWriteTokens: 0,
    };

    context = {
      ...context,
      baseline: {
        inputTokens: usage.inputTokens || projectTokens(context, profile),
        messageCount: context.messages.length,
      },
    };

    const payload: InterviewResponseBody = {
      role: 'assistant',
      content,
      context,
      compacted,
      compactionMethod,
      usage,
    };

    return NextResponse.json(payload);
  } catch (error: unknown) {
    return planFailure(error);
  }
}
