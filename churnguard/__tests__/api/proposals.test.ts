import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH } from '../../app/api/proposals/[id]/route';
import { GET } from '../../app/api/proposals/route';
import { approveProposal } from '../../lib/approve';
import type { ProposalRow } from '../../lib/proposals';

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../lib/snowflake', () => ({ snowflake: { query: mocks.query }, asCaller: vi.fn() }));

const patch = (id: string, body: unknown) =>
  PATCH(new Request(`http://x/api/proposals/${id}`, { method: 'PATCH', body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  });

describe('GET /api/proposals', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns only the pending count with countOnly=1', async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ PENDING: '25' }] });
    const res = await GET(new Request('http://x/api/proposals?countOnly=1'));
    expect(await res.json()).toEqual({ pending: 25 });
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.query.mock.calls[0][0]).toMatch(/STATUS = 'pending'/);
  });

  it('lists pending proposals with a bound limit', async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ PENDING: '2' }] })
      .mockResolvedValueOnce({ rows: [{ PROPOSAL_ID: '1' }, { PROPOSAL_ID: '2' }] });
    const json = await (await GET(new Request('http://x/api/proposals'))).json();
    expect(json).toMatchObject({ pending: 2, truncated: false });
    expect(json.rows).toHaveLength(2);
    const [sql, opts] = mocks.query.mock.calls[1];
    expect(sql).toMatch(/WHERE p\.STATUS = 'pending'[\s\S]*LIMIT \?/);
    expect(opts.binds).toEqual([200]);
  });
});

describe('PATCH /api/proposals/[id]', () => {
  beforeEach(() => vi.clearAllMocks());

  it('decides a pending proposal with bound values', async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ 'number of rows updated': '1' }] })
      .mockResolvedValueOnce({ rows: [{ PROPOSAL_ID: '7', STATUS: 'dismissed' }] });
    const res = await patch('7', { status: 'dismissed', reason: 'already flagged: abc' });
    expect(res.status).toBe(200);
    const [sql, opts] = mocks.query.mock.calls[0];
    expect(sql).toMatch(/AND STATUS = 'pending'/);
    expect(opts.binds).toEqual(['dismissed', 'already flagged: abc', 7]);
  });

  it('returns 409 when the proposal was already decided', async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ 'number of rows updated': '0' }] })
      .mockResolvedValueOnce({ rows: [{ PROPOSAL_ID: '7', STATUS: 'approved' }] });
    const res = await patch('7', { status: 'approved' });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/already approved/);
  });

  it.each([
    ['abc', { status: 'approved' }, 404],
    ['7', { status: 'pending' }, 400],
    ['7', { status: 'deleted' }, 400],
  ])('rejects id %s / %o', async (id, body, code) => {
    expect((await patch(id, body)).status).toBe(code);
    expect(mocks.query).not.toHaveBeenCalled();
  });
});

describe('approveProposal (Agent Suggested → POST /api/actions)', () => {
  const proposal: ProposalRow = {
    PROPOSAL_ID: '11', CUSTOMER_KEY: '45259370', ACTION_TYPE: 'Offer', RULE_ID: '2', REASON: 'High spend, high returns',
    SOURCE: 'agent', PROPOSED_AT: '2026-12-07T00:00:00Z', STATUS: 'pending', CHURN_RISK: 'High', TOTAL_SPEND: '100',
  };
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('creates the action assigned to Retention team, then marks the proposal approved', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ actionId: 'x' }, { status: 201 })).mockResolvedValueOnce(Response.json({}));
    expect(await approveProposal(proposal)).toBe('approved');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/actions');
    expect(JSON.parse(init.body)).toMatchObject({ customerKey: '45259370', assignedTo: 'Retention team', actionType: 'Offer' });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/proposals/11');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ status: 'approved' });
  });

  it('dismisses with the 409 message when the customer is already flagged', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ error: 'already flagged: abc-123' }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({}));
    expect(await approveProposal(proposal)).toBe('duplicate');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ status: 'dismissed', reason: 'already flagged: abc-123' });
  });

  it('throws on other failures and leaves the proposal pending', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: 'Customer not found.' }, { status: 404 }));
    await expect(approveProposal(proposal)).rejects.toThrow('Customer not found.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
