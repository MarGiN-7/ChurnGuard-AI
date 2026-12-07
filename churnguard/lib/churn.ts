import { isSarError } from '@snowflake/sar-sdk';

/** All ChurnGuard data lives in these two pre-computed tables. */
export const METRICS_TABLE = 'SFQUICKSTART_CHURNGUARD.PUBLIC.CHURN_METRICS';
export const TRENDS_TABLE = 'SFQUICKSTART_CHURNGUARD.PUBLIC.CHURN_TRENDS';

export const PAGE_SIZE = 10;

/** Allow-list of pivot dimensions. Column names never come from the request. */
export const DIMENSIONS = {
  credit: { column: 'CD_CREDIT_RATING', label: 'Credit rating' },
  marital: { column: 'CD_MARITAL_STATUS', label: 'Marital status' },
  education: { column: 'CD_EDUCATION_STATUS', label: 'Education level' },
  gender: { column: 'CD_GENDER', label: 'Gender' },
} as const;

export type DimensionKey = keyof typeof DIMENSIONS;

export const RISK_LEVELS = ['High', 'Medium', 'Low'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export function parseDimension(value: string | null): DimensionKey {
  return value && value in DIMENSIONS ? (value as DimensionKey) : 'credit';
}

export function parseRisk(value: string | null): RiskLevel | null {
  return RISK_LEVELS.includes(value as RiskLevel) ? (value as RiskLevel) : null;
}

export const SUMMARY_SQL = `
SELECT
  COUNT(*)                                                    AS TOTAL_CUSTOMERS,
  COUNT_IF(CHURN_RISK = 'High')                               AS HIGH,
  COUNT_IF(CHURN_RISK = 'Medium')                             AS MEDIUM,
  COUNT_IF(CHURN_RISK = 'Low')                                AS LOW,
  COUNT_IF(CHURN_RISK = 'High') / NULLIF(COUNT(*), 0)         AS CHURN_RATE,
  SUM(IFF(CHURN_RISK = 'High', TOTAL_SPEND, 0))               AS REVENUE_AT_RISK,
  SUM(TOTAL_SPEND)                                            AS TOTAL_REVENUE,
  AVG(RETURN_RATE)                                            AS AVG_RETURN_RATE
FROM ${METRICS_TABLE}`;

export function segmentsSql(dim: DimensionKey): string {
  const col = DIMENSIONS[dim].column;
  return `
SELECT COALESCE(${col}, 'Unknown') AS SEGMENT,
       COUNT(*)                                          AS CUSTOMERS,
       COUNT_IF(CHURN_RISK = 'High')                     AS HIGH,
       COUNT_IF(CHURN_RISK = 'Medium')                   AS MEDIUM,
       COUNT_IF(CHURN_RISK = 'Low')                      AS LOW,
       SUM(IFF(CHURN_RISK = 'High', TOTAL_SPEND, 0))     AS REVENUE_AT_RISK
FROM ${METRICS_TABLE}
GROUP BY 1
ORDER BY HIGH / NULLIF(CUSTOMERS, 0) DESC, SEGMENT`;
}

export const TRENDS_SQL = `
SELECT MONTH, ACTIVE_CUSTOMERS, CHURNING_CUSTOMERS
FROM ${TRENDS_TABLE}
ORDER BY MONTH`;

/** Builds the filtered customer query. Values are always bound, never interpolated. */
export function customersSql(
  dim: DimensionKey,
  segment: string | null,
  risk: RiskLevel | null,
  page: number,
): { sql: string; countSql: string; binds: (string | number)[]; countBinds: string[] } {
  const where: string[] = [];
  const binds: string[] = [];
  if (risk) {
    where.push('CHURN_RISK = ?');
    binds.push(risk);
  }
  if (segment) {
    where.push(`COALESCE(${DIMENSIONS[dim].column}, 'Unknown') = ?`);
    binds.push(segment);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return {
    sql: `
SELECT C_CUSTOMER_SK, CD_CREDIT_RATING, CD_MARITAL_STATUS, CD_EDUCATION_STATUS, CD_GENDER,
       TOTAL_ORDERS, TOTAL_SPEND, TOTAL_RETURNS, TOTAL_RETURN_AMT, RETURN_RATE, CHURN_RISK
FROM ${METRICS_TABLE}
${clause}
ORDER BY TOTAL_SPEND DESC NULLS LAST, C_CUSTOMER_SK
LIMIT ${PAGE_SIZE} OFFSET ?`,
    binds: [...binds, Math.max(0, page - 1) * PAGE_SIZE],
    countSql: `SELECT COUNT(*) AS TOTAL FROM ${METRICS_TABLE} ${clause}`,
    countBinds: binds,
  };
}

/** One customer's metrics with the playbook recommendation and open-action flag. Binds: customer key. */
export const CUSTOMER_RISK_SQL = `
SELECT CUSTOMER_KEY, CHURN_RISK, CREDIT_RATING, TOTAL_ORDERS, TOTAL_SPEND, TOTAL_RETURNS, RETURN_RATE,
       RECOMMENDED_ACTION, RULE_ID, REASON, HAS_OPEN_ACTION, OPEN_ACTION_TYPE
FROM SFQUICKSTART_CHURNGUARD.PUBLIC.CUSTOMER_RECOMMENDATIONS
WHERE CUSTOMER_KEY = ?`;

/** Logs the full error server-side and returns a browser-safe JSON response. */
export function errorResponse(context: string, e: unknown): Response {
  console.error(new Date().toISOString(), `[churnguard] ${context} failed`, e);
  const code = isSarError(e) ? e.details.errorCode : undefined;
  const message =
    code === '002003'
      ? 'The churn tables do not exist or the app cannot see them.'
      : code === '003001'
        ? "The app's role does not have access to the churn tables."
        : 'The query failed. Check the server log for details.';
  return Response.json({ error: message, code }, { status: 500 });
}
