import { errorResponse, parseDimension, segmentsSql } from '@/lib/churn';
import { snowflake } from '@/lib/snowflake';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const dim = parseDimension(new URL(request.url).searchParams.get('dim'));
  try {
    const { rows } = await snowflake.query(segmentsSql(dim));
    return Response.json({ dim, rows });
  } catch (e) {
    return errorResponse('segments', e);
  }
}
