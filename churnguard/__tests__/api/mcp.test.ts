import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, POST } from '../../app/api/mcp/route';

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../lib/snowflake', () => ({ snowflake: { query: mocks.query }, asCaller: vi.fn() }));

let id = 0;
async function rpc(method: string, params?: unknown) {
  const res = await POST(
    new Request('http://x/api/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
    }),
  );
  expect(res.status).toBe(200);
  return (await res.json()).result;
}
const call = (name: string, args: unknown) => rpc('tools/call', { name, arguments: args });

describe('/api/mcp', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists the four tools', async () => {
    const { tools } = await rpc('tools/list');
    expect(tools.map((t: { name: string }) => t.name).sort()).toEqual(
      ['flag_customer', 'get_churn_summary', 'get_customer_risk', 'list_actions'],
    );
  });

  it('flag_customer creates an action through the shared MERGE', async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ 'number of rows inserted': '1' }] });
    const result = await call('flag_customer', { customer_key: 45259370, action_type: 'Call' });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0].text)).toMatchObject({ status: 'New' });
    const [sql, opts] = mocks.query.mock.calls[0];
    expect(sql).toMatch(/MERGE INTO/);
    expect(opts.binds[2]).toBe('Retention team');
    expect(opts.binds[5]).toBe('MCP');
  });

  it('flag_customer returns "already flagged: <id>" as a tool error', async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ 'number of rows inserted': '0' }] })
      .mockResolvedValueOnce({ rows: [{ ACTION_ID: 'abc-123' }] });
    const result = await call('flag_customer', { customer_key: 45259370, action_type: 'Offer' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('already flagged: abc-123');
  });

  it('rejects invalid arguments before querying', async () => {
    const result = await call('flag_customer', { customer_key: 1, action_type: 'Delete' });
    expect(result.isError).toBe(true);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('get_customer_risk binds the key and reports not found as a tool error', async () => {
    mocks.query.mockResolvedValueOnce({ rows: [] });
    const result = await call('get_customer_risk', { customer_key: 12 });
    expect(result.isError).toBe(true);
    expect(mocks.query.mock.calls[0][1].binds).toEqual([12]);
  });

  it('list_actions caps the limit and returns query failures as tool errors', async () => {
    const tooMany = await call('list_actions', { limit: 500 });
    expect(tooMany.isError).toBe(true);
    mocks.query.mockRejectedValue(new Error('boom'));
    const failed = await call('list_actions', { limit: 5 });
    expect(failed.isError).toBe(true);
    expect(failed.content[0].text).not.toContain('boom');
    mocks.query.mockReset();
  });

  it('get_churn_summary combines churn, action and proposal counts', async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ TOTAL_CUSTOMERS: '30000', HIGH: '17629', CHURN_RATE: '0.58' }] })
      .mockResolvedValueOnce({ rows: [{ TOTAL_ACTIONS: '0', NEW_COUNT: null }] })
      .mockResolvedValueOnce({ rows: [{ PENDING: '25' }] });
    const s = JSON.parse((await call('get_churn_summary', {})).content[0].text);
    expect(s).toMatchObject({ customers: { total: 30000, high: 17629 }, actions: { total: 0, new: 0 }, pending_agent_proposals: 25 });
  });

  it('answers GET and DELETE with 405', () => {
    expect(GET().status).toBe(405);
    expect(DELETE().status).toBe(405);
  });
});
