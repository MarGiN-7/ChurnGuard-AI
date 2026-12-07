/** Client-safe workflow constants and types, shared by the API and the UI. */

export const ACTION_TYPES = ['Call', 'Email', 'Offer', 'Escalate'] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const STATUSES = ['New', 'In Progress', 'Resolved'] as const;
export type ActionStatus = (typeof STATUSES)[number];

/** Forward-only workflow. Resolved is terminal, which keeps "one open action per customer" true. */
export const NEXT_STATUS: Record<ActionStatus, ActionStatus | null> = {
  New: 'In Progress',
  'In Progress': 'Resolved',
  Resolved: null,
};

export const ACTIONS_PAGE_SIZE = 25;
export const MAX_ASSIGNEE = 100;
export const MAX_NOTES = 2000;

export function isActionType(v: unknown): v is ActionType {
  return typeof v === 'string' && (ACTION_TYPES as readonly string[]).includes(v);
}

export function isStatus(v: unknown): v is ActionStatus {
  return typeof v === 'string' && (STATUSES as readonly string[]).includes(v);
}

export interface ActionRow {
  ACTION_ID: string;
  CUSTOMER_KEY: string;
  ASSIGNED_TO: string;
  ACTION_TYPE: ActionType;
  STATUS: ActionStatus;
  NOTES: string | null;
  CREATED_AT: string;
  UPDATED_AT: string;
  CREATED_BY: string | null;
  CHURN_RISK: string | null;
  TOTAL_SPEND: string | null;
}

export interface ActionPage {
  rows: ActionRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ActionSummary {
  TOTAL_ACTIONS: string;
  NEW_COUNT: string;
  IN_PROGRESS_COUNT: string;
  RESOLVED_COUNT: string;
  OPEN_ESCALATIONS: string;
  STALE_COUNT: string;
}

export interface NotificationRow {
  NOTIFICATION_ID: string;
  MESSAGE: string;
  SEVERITY: string;
  CREATED_AT: string;
}
