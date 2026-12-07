import { errorResponse, TRENDS_SQL } from '@/lib/churn';
import { snowflake } from '@/lib/snowflake';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { rows } = await snowflake.query(TRENDS_SQL);
    return Response.json(rows);
  } catch (e) {
    return errorResponse('trends', e);
  }
}
