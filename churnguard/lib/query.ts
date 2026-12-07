import { snowflake } from '@/lib/snowflake';

type Bind = string | number | null;

/**
 * Runs one statement with owner's rights and `?` bind variables. Every value that comes from a
 * request goes through `binds`, never into the SQL text.
 */
export async function querySnowflake<T = Record<string, unknown>>(sql: string, binds: Bind[] = []): Promise<T[]> {
  const { rows } = await snowflake.query(sql, binds.length ? { binds } : undefined);
  return rows as T[];
}

/** First column of the first row, e.g. "number of rows inserted" from a MERGE or UPDATE. */
export function firstValue(rows: Record<string, unknown>[]): number {
  const row = rows[0];
  if (!row) return 0;
  const value = Object.values(row)[0];
  return Number(value ?? 0) || 0;
}
