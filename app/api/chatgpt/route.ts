import {
  advance,
  beginDevice,
  connection,
  disconnect,
} from '@/lib/chatgpt/device';
import { sameSite, PlanError, readSession, seal } from '@/lib/chatgpt/session';

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
export async function POST(request: Request) {
  try {
    sameSite(request.headers);
    const body = await request.json();
    switch (body.action) {
      case 'device':
        if (body.consent !== true)
          throw new PlanError('Confirm access to continue.', 403);
        return json(await beginDevice());
      case 'poll':
        return json(await advance(body.transaction, true));
      case 'renew':
        return json(await advance(body.ticket, false));
      case 'cancel':
        return json(await disconnect(body.transaction));
      case 'logout':
        return json(await disconnect(body.ticket));
      case 'models': {
        const session = await readSession(body.ticket);
        const sdk = connection(session);
        const models = await sdk.models();
        const ticket = await seal(
          body.ticket.slice(0, 43),
          {
            ...sdk.snapshot(session.end),
            allowed: models.map((item) => item.slug),
          },
          false
        );
        return json({
          models,
          ticket,
          account: session.record.user?.email || 'ChatGPT',
          end: session.end,
        });
      }
      default:
        return json({ error: 'Unknown action.' }, 400);
    }
  } catch (error) {
    if (error instanceof PlanError)
      return json({ error: error.message }, error.status);
    const code = (error as { code?: string })?.code;
    if (code === 'device_code_disabled')
      return json(
        {
          error:
            'Device login is unavailable. Check your ChatGPT security settings.',
        },
        403
      );
    if (code === 'refresh_token_invalid')
      return json(
        { error: 'Your connection expired. Please sign in again.' },
        401
      );
    return json(
      { error: 'Could not connect to ChatGPT. Please try again.' },
      502
    );
  }
}
