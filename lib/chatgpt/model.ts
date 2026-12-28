import OpenAI from 'openai';
import type { ResponseInput, Tool } from 'openai/resources/responses/responses';
import { expired, PlanError, readSession, type Session } from './session';

const baseURL = 'https://api.openai.com/v1';
export type Choice = { slug: string; display_name: string };
export type Selection = { ticket: string; model: string };

function failure(status?: number, code?: string | null) {
  switch (code) {
    case 'subscription_sharing_user_not_eligible':
    case 'subscription_sharing_route_not_supported':
      status = 403;
      break;
    case 'subscription_sharing_usage_limit_exceeded':
      status = 429;
      break;
    case 'subscription_sharing_usage_unavailable':
    case 'subscription_sharing_user_unavailable':
      status = 503;
      break;
    case 'subscription_sharing_invalid_user':
      status = 401;
      break;
    case 'subscription_sharing_unsupported_capability':
      return new PlanError(
        'This model or feature is unavailable. Select another model.',
        400
      );
  }
  if (status === 503)
    return new PlanError(
      'ChatGPT is temporarily unavailable. Try again later.',
      503
    );
  if (status === 401) return expired();
  if (status === 403)
    return new PlanError(
      'ChatGPT plan access is unavailable. Check your permissions.',
      403
    );
  if (status === 429)
    return new PlanError(
      'ChatGPT usage limit reached. Check your plan or try later.',
      429
    );
  return new PlanError(
    'ChatGPT could not complete the request. Please try again.',
    502
  );
}

export async function listModels(session: Session): Promise<Choice[]> {
  const res = await fetch(baseURL + '/models', {
    headers: { Authorization: 'Bearer ' + session.access },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  }).catch(() => {
    throw failure();
  });
  if (!res.ok) throw failure(res.status);
  const { models } = await res.json();
  if (!Array.isArray(models)) throw failure();
  const choices = new Map<string, Choice>();
  for (const item of models) {
    if (
      item?.visibility === 'list' &&
      typeof item.slug === 'string' &&
      item.slug.trim()
    ) {
      const label =
        typeof item.display_name === 'string' && item.display_name.trim();
      choices.set(item.slug, {
        slug: item.slug,
        display_name: label || item.slug,
      });
    }
  }
  return [...choices.values()];
}

export async function getModel(selection: Selection, signal?: AbortSignal) {
  const session = await readSession(selection?.ticket);
  const model = selection.model;
  if (!session.allowed?.includes(model))
    throw new PlanError(
      'That model is unavailable. Refresh the model list and choose another.',
      409
    );

  const client = new OpenAI({
    apiKey: session.access,
    baseURL,
    organization: null,
    project: null,
    maxRetries: 0,
    timeout: 120_000,
    logLevel: 'off',
    fetchOptions: { cache: 'no-store', redirect: 'error' },
  });
  return async (instructions: string, input: ResponseInput, tools?: Tool[]) => {
    try {
      const stream = await client.responses.create(
        {
          model,
          instructions,
          input,
          tools,
          store: false,
          stream: true,
        },
        { signal }
      );
      let deltas = '';
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta') deltas += event.delta;
        if (event.type === 'response.failed')
          throw failure(undefined, event.response.error?.code);
        if (event.type === 'error') throw failure(undefined, event.code);
        if (event.type === 'response.incomplete') throw failure();
        if (event.type === 'response.completed') {
          const { output, usage } = event.response;
          const calls = output.filter((item) => item.type === 'function_call');
          const text = (
            deltas ||
            output
              .flatMap((item) => (item.type === 'message' ? item.content : []))
              .map((part) => (part.type === 'output_text' ? part.text : ''))
              .join('')
          ).trim();
          if (!text && !calls.length) throw failure();
          return { text, calls, usage };
        }
      }
      throw failure();
    } catch (error) {
      if (error instanceof PlanError) throw error;
      if (error instanceof OpenAI.APIError)
        throw failure(error.status, error.code);
      throw failure();
    }
  };
}

export type Generate = Awaited<ReturnType<typeof getModel>>;
