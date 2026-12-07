import {
  CREATE_ACTION_SQL,
  CUSTOMER_EXISTS_SQL,
  OPEN_ACTION_FOR_CUSTOMER_SQL,
} from '@/lib/actions';
import { firstValue, querySnowflake } from '@/lib/query';
import { ACTION_TYPES, isActionType, MAX_ASSIGNEE, MAX_NOTES } from '@/lib/workflow';

export interface CreateActionInput {
  customerKey: unknown;
  assignedTo: unknown;
  actionType: unknown;
  notes?: unknown;
  createdBy?: string | null;
}

export type CreateActionResult =
  | { status: 201; actionId: string }
  | { status: 409; actionId: string; error: string }
  | { status: 400 | 404 | 500; error: string };

/** Validates input. Returns the cleaned values or a list of problems. */
export function validateAction(input: CreateActionInput) {
  const customerKey = Number(input.customerKey);
  const assignedTo = typeof input.assignedTo === 'string' ? input.assignedTo.trim() : '';
  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  const errors: string[] = [];
  if (!Number.isSafeInteger(customerKey) || customerKey <= 0) errors.push('A valid customer is required.');
  if (!assignedTo) errors.push('Assignee is required.');
  if (assignedTo.length > MAX_ASSIGNEE) errors.push(`Assignee must be ${MAX_ASSIGNEE} characters or fewer.`);
  if (!isActionType(input.actionType)) errors.push(`Action type must be one of ${ACTION_TYPES.join(', ')}.`);
  if (notes.length > MAX_NOTES) errors.push(`Notes must be ${MAX_NOTES} characters or fewer.`);
  return { customerKey, assignedTo, notes, actionType: input.actionType as string, errors };
}

/**
 * Creates one retention action, enforcing one open (not Resolved) action per customer with a single
 * MERGE ... WHEN NOT MATCHED THEN INSERT. Shared by POST /api/actions and the MCP flag_customer tool.
 * Query errors propagate to the caller.
 */
export async function createAction(input: CreateActionInput): Promise<CreateActionResult> {
  const v = validateAction(input);
  if (v.errors.length) return { status: 400, error: v.errors.join(' ') };

  const actionId = crypto.randomUUID();
  const merged = await querySnowflake(CREATE_ACTION_SQL, [
    v.customerKey,
    actionId,
    v.assignedTo,
    v.actionType,
    v.notes,
    input.createdBy ?? null,
  ]);
  if (firstValue(merged) > 0) return { status: 201, actionId };

  // Nothing inserted: either the customer already has an open action, or it doesn't exist.
  const open = await querySnowflake<{ ACTION_ID: string }>(OPEN_ACTION_FOR_CUSTOMER_SQL, [v.customerKey]);
  if (open[0]) {
    return { status: 409, actionId: open[0].ACTION_ID, error: `already flagged: ${open[0].ACTION_ID}` };
  }
  const exists = await querySnowflake(CUSTOMER_EXISTS_SQL, [v.customerKey]);
  return exists.length
    ? { status: 500, error: 'The action was not created. Try again.' }
    : { status: 404, error: 'Customer not found.' };
}
