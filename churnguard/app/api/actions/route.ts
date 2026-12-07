import { listActionsSql, viewerName } from '@/lib/actions';
import { errorResponse } from '@/lib/churn';
import { createAction } from '@/lib/create-action';
import { querySnowflake } from '@/lib/query';
import { ACTIONS_PAGE_SIZE, type ActionRow, isStatus } from '@/lib/workflow';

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

  try {
    const result = await createAction({
      customerKey: body.customerKey,
      assignedTo: body.assignedTo,
      actionType: body.actionType,
      notes: body.notes,
      createdBy: viewerName(request.headers),
    });
    if (result.status === 201) return Response.json({ actionId: result.actionId, status: 'New' }, { status: 201 });
    if (result.status === 409) {
      return Response.json({ error: result.error, actionId: result.actionId }, { status: 409 });
    }
    return Response.json({ error: result.error }, { status: result.status });
  } catch (e) {
    return errorResponse('create action', e);
  }
}
