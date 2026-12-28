import type { ResponseInput, Tool } from 'openai/resources/responses/responses';
import type { Generate } from './chatgpt/model';
import { searchWeb } from './exa-client';

const search: Tool = {
  type: 'namespace',
  name: 'research',
  description: 'Check current facts before asking the candidate a question.',
  tools: [
    {
      type: 'function',
      name: 'search_web',
      strict: true,
      description:
        'Look up a specific current fact. Never include personal information.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
        additionalProperties: false,
      },
    },
  ],
};

async function lookup(args: string) {
  try {
    const query = JSON.parse(args).query;
    if (typeof query === 'string' && query.trim()) {
      const results = await searchWeb(query.trim().slice(0, 300));
      return (
        results
          .map((result) => result.title + '\n' + result.text.slice(0, 1200))
          .join('\n\n') || 'No results.'
      );
    }
  } catch {
    /* A failed search should not interrupt the interview. */
  }
  return 'Search unavailable. Ask a question without it.';
}

export async function interviewReply(
  generate: Generate,
  instructions: string,
  input: ResponseInput
) {
  if (!process.env.EXA_API_KEY)
    return generate(instructions + '\nSearch is unavailable.', input);
  const first = await generate(instructions, input, [search]);
  if (!first.calls.length) return first;
  const call = first.calls.find((item) => item.name === 'search_web');
  const result = call ? await lookup(call.arguments) : 'Search unavailable.';
  // Supply every tool result, execute at most one lookup and disable further calls.
  return generate(
    instructions + '\nAsk one spoken question now. Do not search again.',
    [
      ...input,
      ...first.calls.map(({ name, namespace, arguments: args, call_id }) => ({
        type: 'function_call' as const,
        name,
        namespace,
        arguments: args,
        call_id,
      })),
      ...first.calls.map((item) => ({
        type: 'function_call_output' as const,
        call_id: item.call_id,
        output: item === call ? result : 'One search per turn.',
      })),
    ]
  );
}
