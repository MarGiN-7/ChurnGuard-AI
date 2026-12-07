import type { ProposalRow } from '@/lib/proposals';

/** Who approved agent proposals are assigned to. */
export const PROPOSAL_ASSIGNEE = 'Retention team';

export type ApproveOutcome = 'approved' | 'duplicate';

export async function decideProposal(id: string, status: 'approved' | 'dismissed', reason?: string) {
  const r = await fetch(`/api/proposals/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status, reason }),
  });
  if (r.status === 409) return; // someone else already decided it; the refresh will drop it
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body.error ?? 'The proposal could not be updated.');
  }
}

/**
 * Approves one proposal the same way a person flags a customer: POST /api/actions (which enforces
 * one open action per customer), then records the decision. A 409 "already flagged" is not an error:
 * the proposal is dismissed with that message as its STATUS_REASON.
 */
export async function approveProposal(p: ProposalRow): Promise<ApproveOutcome> {
  const r = await fetch('/api/actions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      customerKey: p.CUSTOMER_KEY,
      assignedTo: PROPOSAL_ASSIGNEE,
      actionType: p.ACTION_TYPE,
      notes: `Agent suggestion${p.RULE_ID ? ` (rule ${p.RULE_ID})` : ''}: ${p.REASON ?? ''}`.trim(),
    }),
  });
  const body = (await r.json().catch(() => ({}))) as { error?: string };
  if (r.status === 201) {
    await decideProposal(p.PROPOSAL_ID, 'approved');
    return 'approved';
  }
  if (r.status === 409 && body.error?.startsWith('already flagged')) {
    await decideProposal(p.PROPOSAL_ID, 'dismissed', body.error);
    return 'duplicate';
  }
  throw new Error(body.error ?? 'The action could not be created.');
}
