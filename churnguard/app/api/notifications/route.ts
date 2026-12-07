import { RECENT_NOTIFICATIONS_SQL } from '@/lib/actions';
import { errorResponse } from '@/lib/churn';
import { querySnowflake } from '@/lib/query';
import type { NotificationRow } from '@/lib/workflow';

export const dynamic = 'force-dynamic';

/** Unacknowledged alert notifications from the last N hours (default 24, max 168). */
export async function GET(request: Request) {
  const hours = Math.max(1, Math.min(168, Number.parseInt(new URL(request.url).searchParams.get('hours') ?? '24', 10) || 24));
  try {
    const rows = await querySnowflake<NotificationRow>(RECENT_NOTIFICATIONS_SQL, [-hours]);
    return Response.json(rows);
  } catch (e) {
    return errorResponse('notifications', e);
  }
}
