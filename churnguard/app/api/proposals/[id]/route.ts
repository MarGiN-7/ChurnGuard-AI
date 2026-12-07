import { errorResponse } from '@/lib/churn';
import { DECIDE_PROPOSAL_SQL, isDecision, PROPOSAL_BY_ID_SQL } from '@/lib/proposals';
import { firstValue, querySnowflake } from '@/lib/query';

export const dynamic = 'force-dynamic';

const MAX_REASON = 500;

/**
 * Records a human decision on a pending proposal. Body: { status: 'approved' | 'dismissed', reason? }.
 * This never creates an action: the UI creates it first through POST /api/actions, then calls this.
 */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const proposalId = Number(id);
  if (!Number.isSafeInteger(proposalId) || proposalId <= 0) {
    return Response.json({ error: 'Unknown proposal.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  if (!isDecision(body.status)) {
    return Response.json({ error: "Status must be 'approved' or 'dismissed'." }, { status: 400 });
  }
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, MAX_REASON) : null;

  try {
    const updated = await querySnowflake(DECIDE_PROPOSAL_SQL, [body.status, reason || null, proposalId]);
    const [row] = await querySnowflake(PROPOSAL_BY_ID_SQL, [proposalId]);
    if (!row) return Response.json({ error: 'Unknown proposal.' }, { status: 404 });
    if (firstValue(updated) === 0) {
      return Response.json({ error: `This proposal is already ${row.STATUS}.`, proposal: row }, { status: 409 });
    }
    return Response.json({ proposal: row });
  } catch (e) {
    return errorResponse('decide proposal', e);
  }
}
