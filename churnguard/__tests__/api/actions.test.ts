import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH } from '../../app/api/actions/[id]/route';
import { GET, POST } from '../../app/api/actions/route';
import { GET as SUMMARY } from '../../app/api/actions/summary/route';
import { GET as NOTIFICATIONS } from '../../app/api/notifications/route';

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../lib/snowflake', () => ({ snowflake: { query: mocks.query }, asCaller: vi.fn() }));

const ID = '0b6f3c1e-8a4d-4c55-9a3e-2f1d7c9b8e10';
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request('http://x/api/actions', { method: 'POST', body: JSON.stringify(body), headers }));
const patch = (id: string, body: unknown) =>
  PATCH(new Request(`http://x/api/actions/${id}`, { method: 'PATCH', body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  });
const valid = { customerKey: 45259370, assignedTo: 'Priya', actionType: 'Call', notes: 'call back' };

describe('POST /api/actions', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates the action with one MERGE and bound values', async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ 'number of rows inserted': '1' }] });
    const res = await post(valid, { 'sf-context-current-user': 'ALICE' });
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(json.actionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    const [sql, opts] = mocks.query.mock.calls[0];
    expect(sql).toMatch(/MERGE INTO [\s\S]*ACTIONS/);
    expect(sql).toMatch(/STATUS <> 'Resolved'/);
    expect(sql).toMatch(/WHEN NOT MATCHED THEN INSERT/);
    expect(sql).not.toContain('Priya');
    expect(opts.binds).toEqual([45259370, json.actionId, 'Priya', 'Call', 'call back', 'ALICE']);
  });

  it('returns 409 with the open action id when the MERGE inserts nothing', async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ 'number of rows inserted': '0' }] })
      .mockResolvedValueOnce({ rows: [{ ACTION_ID: ID }] });
    const res = await post(valid);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(`already flagged: ${ID}`);
    expect(mocks.query.mock.calls[1][1].binds).toEqual([45259370]);
  });

  it('returns 404 when the customer does not exist', async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ 'number of rows inserted': '0' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    expect((await post(valid)).status).toBe(404);
  });

  it.each([
    [{ ...valid, actionType: 'Delete' }, /Action type/],
    [{ ...valid, assignedTo: '  ' }, /Assignee is required/],
    [{ ...valid, customerKey: 'abc' }, /valid customer/],
    [{ ...valid, notes: 'x'.repeat(2001) }, /Notes/],
  ])('rejects invalid input %#', async (body, msg) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(msg);
    expect(mocks.query).not.toHaveBeenCalled();
  });
});

describe('GET /api/actions', () => {
  beforeEach(() => vi.clearAllMocks());

  it('pages 25 at a time with bound status, limit and offset', async () => {
    mocks.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ TOTAL: '60' }] });
    const res = await GET(new Request('http://x/api/actions?status=In%20Progress&page=3'));
    const json = await res.json();
    expect(json).toMatchObject({ total: 60, page: 3, pageSize: 25 });
    expect(mocks.query.mock.calls[0][1].binds).toEqual(['In Progress', 25, 50]);
    expect(mocks.query.mock.calls[0][0]).toContain(`'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM'`);
  });

  it('rejects an unknown status', async () => {
    expect((await GET(new Request('http://x/api/actions?status=Done'))).status).toBe(400);
  });
});

describe('PATCH /api/actions/[id]', () => {
  beforeEach(() => vi.clearAllMocks());

  it('advances one step and sets UPDATED_AT', async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ 'number of rows updated': '1' }] })
      .mockResolvedValueOnce({ rows: [{ ACTION_ID: ID, STATUS: 'In Progress' }] });
    const res = await patch(ID, { from: 'New', to: 'In Progress' });
    expect(res.status).toBe(200);
    const [sql, opts] = mocks.query.mock.calls[0];
    expect(sql).toMatch(/UPDATED_AT = CURRENT_TIMESTAMP\(\)/);
    expect(opts.binds).toEqual(['In Progress', ID, 'New']);
  });

  it('returns 409 when the status changed underneath', async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ 'number of rows updated': '0' }] })
      .mockResolvedValueOnce({ rows: [{ ACTION_ID: ID, STATUS: 'Resolved' }] });
    expect((await patch(ID, { from: 'New', to: 'In Progress' })).status).toBe(409);
  });

  it.each([
    [{ from: 'New', to: 'Resolved' }],
    [{ from: 'Resolved', to: 'New' }],
    [{ from: 'New', to: 'Done' }],
  ])('rejects invalid transitions %#', async (body) => {
    expect((await patch(ID, body)).status).toBe(400);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('rejects a non-UUID id without querying', async () => {
    expect((await patch("1' OR '1'='1", { from: 'New', to: 'In Progress' })).status).toBe(404);
    expect(mocks.query).not.toHaveBeenCalled();
  });
});

describe('summary and notifications', () => {
  beforeEach(() => vi.clearAllMocks());

  it('computes the summary from ACTIONS, not the dynamic table', async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ TOTAL_ACTIONS: '3' }] });
    await SUMMARY();
    expect(mocks.query.mock.calls[0][0]).toMatch(/FROM SFQUICKSTART_CHURNGUARD\.PUBLIC\.ACTIONS\b/);
    expect(mocks.query.mock.calls[0][0]).not.toContain('ACTION_SUMMARY');
  });

  it('binds the notification window', async () => {
    mocks.query.mockResolvedValueOnce({ rows: [] });
    await NOTIFICATIONS(new Request('http://x/api/notifications?hours=48'));
    expect(mocks.query.mock.calls[0][1].binds).toEqual([-48]);
  });
});
