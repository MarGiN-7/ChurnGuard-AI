import {
  CREATE_ACTION_SQL,
  CUSTOMER_EXISTS_SQL,
  listActionsSql,
  OPEN_ACTION_FOR_CUSTOMER_SQL,
  viewerName,
} from '@/lib/actions';
import { errorResponse } from '@/lib/churn';
import { firstValue, querySnowflake } from '@/lib/query';
import {
  ACTION_TYPES,
  ACTIONS_PAGE_SIZE,
  type ActionRow,
  isActionType,
  isStatus,
  MAX_ASSIGNEE,
  MAX_NOTES,
} from '@/lib/workflow';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const statusParam = params.get('status');
  if (statusParam && !isStatus(statusParam)) {
    return Response.json({ error: 'Unknown status.' }, { status: 400 });
  }
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.get('page') ?? '1', 10) || 1));
  const q = listActionsSql(statusParam);
  try {
    const [rows, count] = await Promise.all([
      querySnowflake<ActionRow>(q.sql, [...q.filter, ACTIONS_PAGE_SIZE, (page - 1) * ACTIONS_PAGE_SIZE]),
      querySnowflake<{ TOTAL: string }>(q.countSql, q.filter),
    ]);
    return Response.json({ rows, total: Number(count[0]?.TOTAL ?? 0), page, pageSize: ACTIONS_PAGE_SIZE });
  } catch (e) {
    return errorResponse('list actions', e);
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }

  const customerKey = Number(body.customerKey);
  const assignee = typeof body.assignedTo === 'string' ? body.assignedTo.trim() : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  const errors: string[] = [];
  if (!Number.isSafeInteger(customerKey) || customerKey <= 0) errors.push('A valid customer is required.');
  if (!assignee) errors.push('Assignee is required.');
  if (assignee.length > MAX_ASSIGNEE) errors.push(`Assignee must be ${MAX_ASSIGNEE} characters or fewer.`);
  if (!isActionType(body.actionType)) errors.push(`Action type must be one of ${ACTION_TYPES.join(', ')}.`);
  if (notes.length > MAX_NOTES) errors.push(`Notes must be ${MAX_NOTES} characters or fewer.`);
  if (errors.length) return Response.json({ error: errors.join(' ') }, { status: 400 });

  const actionId = crypto.randomUUID();
  try {
    const merged = await querySnowflake(CREATE_ACTION_SQL, [
      customerKey,
      actionId,
      assignee,
      body.actionType as string,
      notes,
      viewerName(request.headers),
    ]);
    if (firstValue(merged) > 0) {
      return Response.json({ actionId, status: 'New' }, { status: 201 });
    }

    // Nothing inserted: either the customer already has an open action, or it doesn't exist.
    const open = await querySnowflake<{ ACTION_ID: string }>(OPEN_ACTION_FOR_CUSTOMER_SQL, [customerKey]);
    if (open[0]) {
      return Response.json(
        { error: `already flagged: ${open[0].ACTION_ID}`, actionId: open[0].ACTION_ID },
        { status: 409 },
      );
    }
    const exists = await querySnowflake(CUSTOMER_EXISTS_SQL, [customerKey]);
    return exists.length
      ? Response.json({ error: 'The action was not created. Try again.' }, { status: 500 })
      : Response.json({ error: 'Customer not found.' }, { status: 404 });
  } catch (e) {
    return errorResponse('create action', e);
  }
}
