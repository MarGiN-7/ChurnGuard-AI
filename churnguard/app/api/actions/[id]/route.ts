import { ACTION_BY_ID_SQL, UPDATE_STATUS_SQL } from '@/lib/actions';
import { errorResponse } from '@/lib/churn';
import { firstValue, querySnowflake } from '@/lib/query';
import { type ActionRow, isStatus, NEXT_STATUS } from '@/lib/workflow';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Advances an action one step: New → In Progress → Resolved. Body: { from, to }. */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: 'Unknown action.' }, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const { from, to } = body;
  if (!isStatus(from) || !isStatus(to)) {
    return Response.json({ error: 'Status must be New, In Progress or Resolved.' }, { status: 400 });
  }
  if (NEXT_STATUS[from] !== to) {
    return Response.json({ error: `Cannot move an action from ${from} to ${to}.` }, { status: 400 });
  }

  try {
    const updated = await querySnowflake(UPDATE_STATUS_SQL, [to, id, from]);
    const [row] = await querySnowflake<ActionRow>(ACTION_BY_ID_SQL, [id]);
    if (!row) return Response.json({ error: 'Unknown action.' }, { status: 404 });
    if (firstValue(updated) === 0) {
      return Response.json(
        { error: `This action is already ${row.STATUS}. Refresh to see the latest.`, action: row },
        { status: 409 },
      );
    }
    return Response.json({ action: row });
  } catch (e) {
    return errorResponse('update action', e);
  }
}
