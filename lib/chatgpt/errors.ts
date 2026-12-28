import { PlanError } from './session';

export function planFailure(error: unknown) {
  const known = error instanceof PlanError;
  return Response.json(
    { error: known ? error.message : 'The request failed. Please try again.' },
    {
      status: known ? error.status : 502,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
