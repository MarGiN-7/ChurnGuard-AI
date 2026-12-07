import { METRICS_TABLE } from '@/lib/churn';

/** Retention workflow tables, created by iteration-2-setup.sql. */
export const ACTIONS_TABLE = 'SFQUICKSTART_CHURNGUARD.PUBLIC.ACTIONS';
export const NOTIFICATIONS_TABLE = 'SFQUICKSTART_CHURNGUARD.PUBLIC.NOTIFICATIONS';

/** TIMESTAMP_LTZ → ISO 8601 with offset, e.g. 2026-12-07T08:01:02.123-08:00. */
export const iso = (col: string) => `TO_VARCHAR(${col}, 'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM')`;

const ACTION_COLUMNS = `
  a.ACTION_ID, a.CUSTOMER_KEY, a.ASSIGNED_TO, a.ACTION_TYPE, a.STATUS, a.NOTES,
  ${iso('a.CREATED_AT')} AS CREATED_AT, ${iso('a.UPDATED_AT')} AS UPDATED_AT, a.CREATED_BY`;

/**
 * Inserts the action only when the customer exists and has no action that isn't Resolved.
 * Binds: customer key, action id, assignee, action type, notes, created-by (nullable).
 */
export const CREATE_ACTION_SQL = `
MERGE INTO ${ACTIONS_TABLE} t
USING (SELECT C_CUSTOMER_SK AS CUSTOMER_KEY FROM ${METRICS_TABLE} WHERE C_CUSTOMER_SK = ?) s
  ON t.CUSTOMER_KEY = s.CUSTOMER_KEY AND t.STATUS <> 'Resolved'
WHEN NOT MATCHED THEN INSERT
  (ACTION_ID, CUSTOMER_KEY, ASSIGNED_TO, ACTION_TYPE, STATUS, NOTES, CREATED_AT, UPDATED_AT, CREATED_BY)
VALUES
  (?, s.CUSTOMER_KEY, ?, ?, 'New', ?, CURRENT_TIMESTAMP(), CURRENT_TIMESTAMP(), COALESCE(?, CURRENT_USER()))`;

export const OPEN_ACTION_FOR_CUSTOMER_SQL = `
SELECT ACTION_ID FROM ${ACTIONS_TABLE}
WHERE CUSTOMER_KEY = ? AND STATUS <> 'Resolved'
ORDER BY CREATED_AT DESC LIMIT 1`;

export const CUSTOMER_EXISTS_SQL = `SELECT 1 AS FOUND FROM ${METRICS_TABLE} WHERE C_CUSTOMER_SK = ? LIMIT 1`;

export const ACTION_BY_ID_SQL = `
SELECT ${ACTION_COLUMNS}, m.CHURN_RISK, m.TOTAL_SPEND
FROM ${ACTIONS_TABLE} a LEFT JOIN ${METRICS_TABLE} m ON m.C_CUSTOMER_SK = a.CUSTOMER_KEY
WHERE a.ACTION_ID = ?`;

/** Moves an action only if it is still in the status the client saw (no lost updates). */
export const UPDATE_STATUS_SQL = `
UPDATE ${ACTIONS_TABLE}
SET STATUS = ?, UPDATED_AT = CURRENT_TIMESTAMP()
WHERE ACTION_ID = ? AND STATUS = ?`;

export function listActionsSql(status: string | null): { sql: string; countSql: string; filter: string[] } {
  const where = status ? 'WHERE a.STATUS = ?' : '';
  return {
    sql: `
SELECT ${ACTION_COLUMNS}, m.CHURN_RISK, m.TOTAL_SPEND
FROM ${ACTIONS_TABLE} a LEFT JOIN ${METRICS_TABLE} m ON m.C_CUSTOMER_SK = a.CUSTOMER_KEY
${where}
ORDER BY CASE a.STATUS WHEN 'New' THEN 0 WHEN 'In Progress' THEN 1 ELSE 2 END,
         a.UPDATED_AT DESC, a.ACTION_ID
LIMIT ? OFFSET ?`,
    countSql: `SELECT COUNT(*) AS TOTAL FROM ${ACTIONS_TABLE} a ${where}`,
    filter: status ? [status] : [],
  };
}

/** Same definitions as the ACTION_SUMMARY dynamic table, read live from ACTIONS (no lag). */
export const ACTION_SUMMARY_SQL = `
SELECT
  COUNT(*)                                                     AS TOTAL_ACTIONS,
  COUNT_IF(STATUS = 'New')                                     AS NEW_COUNT,
  COUNT_IF(STATUS = 'In Progress')                             AS IN_PROGRESS_COUNT,
  COUNT_IF(STATUS = 'Resolved')                                AS RESOLVED_COUNT,
  COUNT_IF(ACTION_TYPE = 'Escalate' AND STATUS != 'Resolved')  AS OPEN_ESCALATIONS,
  COUNT_IF(STATUS = 'New' AND CREATED_AT < DATEADD('hour', -24, CURRENT_TIMESTAMP())) AS STALE_COUNT
FROM ${ACTIONS_TABLE}`;

export const RECENT_NOTIFICATIONS_SQL = `
SELECT NOTIFICATION_ID, MESSAGE, SEVERITY, ${iso('CREATED_AT')} AS CREATED_AT
FROM ${NOTIFICATIONS_TABLE}
WHERE ACKNOWLEDGED = FALSE AND CREATED_AT > DATEADD('hour', ?, CURRENT_TIMESTAMP())
ORDER BY CREATED_AT DESC
LIMIT 5`;

/** The signed-in viewer's name from the ingress header, when present (deployed app only). */
export function viewerName(headers: Headers): string | null {
  const name = headers.get('sf-context-current-user')?.trim();
  return name ? name.slice(0, 256) : null;
}
