import { start, complete, signOut, renew } from '@/lib/chatgpt/oauth';
import { origin, PlanError, readSession, seal } from '@/lib/chatgpt/session';
import { listModels } from '@/lib/chatgpt/model';

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request) {
  try {
    if (!origin || request.headers.get('origin') !== origin) {
      return json(
        {
          error:
            'ChatGPT sign-in needs the configured site address. Check CHATGPT_ORIGIN.',
        },
        403
      );
    }
    const body = await request.json();
    switch (body.action) {
      case 'start':
        return json(await start());
      case 'complete':
        return json(await complete(body.transaction, body.result));
      case 'renew':
        return json(await renew(body.ticket));
      case 'models': {
        const session = await readSession(body.ticket);
        const models = await listModels(session);
        // Bind the catalog to the verified account without a network round trip per turn.
        const ticket = await seal(
          body.ticket.slice(0, 43),
          'session',
          {
            ...session,
            allowed: models.map((model) => model.slug),
          },
          session.end,
          false
        );
        return json({ models, ticket });
      }
      case 'logout':
        return json(await signOut(body.ticket));
      default:
        return json({ error: 'Unknown action.' }, 400);
    }
  } catch (error) {
    if (error instanceof PlanError)
      return json({ error: error.message }, error.status);
    return json(
      { error: 'Could not connect to ChatGPT. Please try again.' },
      502
    );
  }
}
