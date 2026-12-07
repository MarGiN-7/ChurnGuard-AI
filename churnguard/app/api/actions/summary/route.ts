import { ACTION_SUMMARY_SQL } from '@/lib/actions';
import { errorResponse } from '@/lib/churn';
import { querySnowflake } from '@/lib/query';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const rows = await querySnowflake(ACTION_SUMMARY_SQL);
    return Response.json(rows[0] ?? null);
  } catch (e) {
    return errorResponse('action summary', e);
  }
}
