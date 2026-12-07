import { errorResponse, SUMMARY_SQL } from '@/lib/churn';
import { snowflake } from '@/lib/snowflake';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { rows } = await snowflake.query(SUMMARY_SQL);
    return Response.json(rows[0] ?? null);
  } catch (e) {
    return errorResponse('summary', e);
  }
}
