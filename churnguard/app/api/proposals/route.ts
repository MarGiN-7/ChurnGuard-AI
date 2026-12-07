import { errorResponse } from '@/lib/churn';
import {
  PENDING_COUNT_SQL,
  PENDING_PROPOSALS_SQL,
  type ProposalRow,
  PROPOSALS_LIMIT,
} from '@/lib/proposals';
import { querySnowflake } from '@/lib/query';

export const dynamic = 'force-dynamic';

/** Pending agent proposals. ?countOnly=1 returns just the count (used for the badge and load toast). */
export async function GET(request: Request) {
  const countOnly = new URL(request.url).searchParams.get('countOnly') === '1';
  try {
    const count = await querySnowflake<{ PENDING: string }>(PENDING_COUNT_SQL);
    const pending = Number(count[0]?.PENDING ?? 0);
    if (countOnly) return Response.json({ pending });
    const rows = await querySnowflake<ProposalRow>(PENDING_PROPOSALS_SQL, [PROPOSALS_LIMIT]);
    return Response.json({ rows, pending, truncated: pending > rows.length });
  } catch (e) {
    return errorResponse('list proposals', e);
  }
}
