import { customersSql, errorResponse, PAGE_SIZE, parseDimension, parseRisk } from '@/lib/churn';
import { snowflake } from '@/lib/snowflake';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const dim = parseDimension(params.get('dim'));
  const segment = params.get('segment')?.slice(0, 100) || null;
  const risk = parseRisk(params.get('risk'));
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.get('page') ?? '1', 10) || 1));
  const q = customersSql(dim, segment, risk, page);
  try {
    const [data, count] = await Promise.all([
      snowflake.query(q.sql, { binds: q.binds }),
      snowflake.query(q.countSql, { binds: q.countBinds }),
    ]);
    const total = Number(count.rows[0]?.TOTAL ?? 0);
    return Response.json({ rows: data.rows, total, page, pageSize: PAGE_SIZE });
  } catch (e) {
    return errorResponse('customers', e);
  }
}
