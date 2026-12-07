import { iso } from '@/lib/actions';

/** Agent-staged proposals, created by STAGE_RETENTION_PROPOSALS (iteration-3 setup). */
export const PROPOSALS_TABLE = 'SFQUICKSTART_CHURNGUARD.PUBLIC.PROPOSED_ACTIONS';

export const PROPOSAL_DECISIONS = ['approved', 'dismissed'] as const;
export type ProposalDecision = (typeof PROPOSAL_DECISIONS)[number];

export const PROPOSALS_LIMIT = 200;

export function isDecision(v: unknown): v is ProposalDecision {
  return typeof v === 'string' && (PROPOSAL_DECISIONS as readonly string[]).includes(v);
}

export interface ProposalRow {
  PROPOSAL_ID: string;
  CUSTOMER_KEY: string;
  ACTION_TYPE: string;
  RULE_ID: string | null;
  REASON: string | null;
  SOURCE: string | null;
  PROPOSED_AT: string;
  STATUS: string;
  CHURN_RISK: string | null;
  TOTAL_SPEND: string | null;
}

/** Pending proposals, newest first, with the customer's risk and spend. Binds: limit. */
export const PENDING_PROPOSALS_SQL = `
SELECT p.PROPOSAL_ID, p.CUSTOMER_KEY, p.ACTION_TYPE, p.RULE_ID, p.REASON, p.SOURCE,
       ${iso('p.PROPOSED_AT')} AS PROPOSED_AT, p.STATUS, m.CHURN_RISK, m.TOTAL_SPEND
FROM ${PROPOSALS_TABLE} p
LEFT JOIN SFQUICKSTART_CHURNGUARD.PUBLIC.CHURN_METRICS m ON m.C_CUSTOMER_SK = p.CUSTOMER_KEY
WHERE p.STATUS = 'pending'
ORDER BY p.PROPOSED_AT DESC, p.PROPOSAL_ID DESC
LIMIT ?`;

export const PENDING_COUNT_SQL = `SELECT COUNT(*) AS PENDING FROM ${PROPOSALS_TABLE} WHERE STATUS = 'pending'`;

/** Decides a proposal only while it is still pending. Binds: status, status_reason, proposal_id. */
export const DECIDE_PROPOSAL_SQL = `
UPDATE ${PROPOSALS_TABLE}
SET STATUS = ?, STATUS_REASON = ?
WHERE PROPOSAL_ID = ? AND STATUS = 'pending'`;

export const PROPOSAL_BY_ID_SQL = `
SELECT PROPOSAL_ID, CUSTOMER_KEY, ACTION_TYPE, RULE_ID, REASON, STATUS, STATUS_REASON
FROM ${PROPOSALS_TABLE} WHERE PROPOSAL_ID = ?`;
