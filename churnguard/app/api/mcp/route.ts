import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { ACTION_SUMMARY_SQL, listActionsSql, viewerName } from '@/lib/actions';
import { CUSTOMER_RISK_SQL, SUMMARY_SQL } from '@/lib/churn';
import { createAction } from '@/lib/create-action';
import { PENDING_COUNT_SQL } from '@/lib/proposals';
import { querySnowflake } from '@/lib/query';
import { ACTION_TYPES, type ActionRow, STATUSES } from '@/lib/workflow';

export const dynamic = 'force-dynamic';

/**
 * MCP server (Streamable HTTP, stateless, JSON responses). The App Runtime ingress has already
 * authenticated the caller, exactly as for every other /api route, so there is no key check here.
 * Tools run with owner's rights and reuse the same SQL and create-action rule as the UI.
 */

const MAX_ROWS = 200;

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

const ok = (data: unknown): ToolResult => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
const fail = (message: string): ToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

const num = (v: unknown) => (v == null ? null : Number(v));
/** Counts: COUNT_IF over an empty ACTIONS table comes back NULL; report 0. */
const count = (v: unknown) => Number(v ?? 0);

function buildServer(request: Request, log: { tool?: string; status?: string }) {
  const server = new McpServer({ name: 'churnguard', version: '1.0.0' });

  /** Wraps a tool so failures come back as tool errors and the request log names the tool. */
  const run =
    <A,>(name: string, fn: (args: A) => Promise<ToolResult>) =>
    async (args: A): Promise<ToolResult> => {
      log.tool = name;
      try {
        const result = await fn(args);
        log.status = result.isError ? 'tool_error' : 'ok';
        return result;
      } catch (e) {
        console.error(new Date().toISOString(), `[mcp] ${name} failed`, e);
        log.status = 'error';
        return fail('The query failed. Check the ChurnGuard server log for details.');
      }
    };

  server.registerTool(
    'flag_customer',
    {
      description:
        'Create a retention action for one customer (status New). Each customer can have only one open ' +
        '(not Resolved) action: if one exists, this returns the error "already flagged: <action_id>" and ' +
        'creates nothing. Returns the new action_id.',
      inputSchema: {
        customer_key: z.number().int().positive().describe('Customer key (C_CUSTOMER_SK).'),
        action_type: z.enum(ACTION_TYPES).describe('Retention action from the playbook.'),
        assigned_to: z.string().trim().min(1).max(100).optional().describe('Owner. Defaults to "Retention team".'),
        notes: z.string().max(1000).optional().describe('Optional context for the owner.'),
      },
    },
    run('flag_customer', async (args: { customer_key: number; action_type: string; assigned_to?: string; notes?: string }) => {
      const who = viewerName(request.headers);
      const result = await createAction({
        customerKey: args.customer_key,
        actionType: args.action_type,
        assignedTo: args.assigned_to ?? 'Retention team',
        notes: args.notes ?? '',
        createdBy: who ? `${who} (MCP)` : 'MCP',
      });
      if (result.status === 201) return ok({ action_id: result.actionId, status: 'New' });
      return fail(result.error);
    }),
  );

  server.registerTool(
    'list_actions',
    {
      description:
        'List retention actions, open first (New, In Progress, then Resolved), most recently updated first. ' +
        'Includes the customer churn risk and total spend (USD). Timestamps are ISO 8601.',
      inputSchema: {
        status: z.enum(STATUSES).optional().describe('Only actions in this status.'),
        limit: z.number().int().min(1).max(MAX_ROWS).default(50).describe(`Max rows (1-${MAX_ROWS}).`),
      },
    },
    run('list_actions', async (args: { status?: string; limit: number }) => {
      const q = listActionsSql(args.status ?? null);
      const [rows, count] = await Promise.all([
        querySnowflake<ActionRow>(q.sql, [...q.filter, args.limit, 0]),
        querySnowflake<{ TOTAL: string }>(q.countSql, q.filter),
      ]);
      const total = Number(count[0]?.TOTAL ?? 0);
      return ok({
        total,
        returned: rows.length,
        truncated: total > rows.length,
        actions: rows.map((r) => ({
          action_id: r.ACTION_ID,
          customer_key: num(r.CUSTOMER_KEY),
          action_type: r.ACTION_TYPE,
          status: r.STATUS,
          assigned_to: r.ASSIGNED_TO,
          notes: r.NOTES || null,
          created_at: r.CREATED_AT,
          updated_at: r.UPDATED_AT,
          churn_risk: r.CHURN_RISK,
          total_spend_usd: num(r.TOTAL_SPEND),
        })),
      });
    }),
  );

  server.registerTool(
    'get_customer_risk',
    {
      description:
        "One customer's churn risk (High/Medium/Low), orders, spend (USD), returns, return rate (percent), the " +
        'playbook-recommended action with its rule and reason, and whether an open action already exists.',
      inputSchema: { customer_key: z.number().int().positive().describe('Customer key (C_CUSTOMER_SK).') },
    },
    run('get_customer_risk', async (args: { customer_key: number }) => {
      const [r] = await querySnowflake<Record<string, string | boolean | null>>(CUSTOMER_RISK_SQL, [args.customer_key]);
      if (!r) return fail(`Customer ${args.customer_key} not found.`);
      return ok({
        customer_key: num(r.CUSTOMER_KEY),
        churn_risk: r.CHURN_RISK,
        credit_rating: r.CREDIT_RATING,
        total_orders: num(r.TOTAL_ORDERS),
        total_spend_usd: num(r.TOTAL_SPEND),
        total_returns: num(r.TOTAL_RETURNS),
        return_rate_pct: num(r.RETURN_RATE),
        recommended_action: r.RECOMMENDED_ACTION,
        rule_id: num(r.RULE_ID),
        reason: r.REASON,
        has_open_action: r.HAS_OPEN_ACTION === true || r.HAS_OPEN_ACTION === 'true',
        open_action_type: r.OPEN_ACTION_TYPE,
      });
    }),
  );

  server.registerTool(
    'get_churn_summary',
    {
      description:
        'Portfolio churn summary: customers by risk level, churn rate (share of High risk, 0-1), revenue at ' +
        'risk and total revenue (USD), average return rate (percent), retention action counts by status, open ' +
        'escalations, and agent proposals awaiting approval.',
      inputSchema: {},
    },
    run('get_churn_summary', async () => {
      const [[s], [a], [p]] = await Promise.all([
        querySnowflake<Record<string, string>>(SUMMARY_SQL),
        querySnowflake<Record<string, string>>(ACTION_SUMMARY_SQL),
        querySnowflake<{ PENDING: string }>(PENDING_COUNT_SQL),
      ]);
      return ok({
        customers: {
          total: num(s?.TOTAL_CUSTOMERS),
          high: num(s?.HIGH),
          medium: num(s?.MEDIUM),
          low: num(s?.LOW),
        },
        churn_rate: num(s?.CHURN_RATE),
        revenue_at_risk_usd: num(s?.REVENUE_AT_RISK),
        total_revenue_usd: num(s?.TOTAL_REVENUE),
        avg_return_rate_pct: num(s?.AVG_RETURN_RATE),
        actions: {
          total: count(a?.TOTAL_ACTIONS),
          new: count(a?.NEW_COUNT),
          in_progress: count(a?.IN_PROGRESS_COUNT),
          resolved: count(a?.RESOLVED_COUNT),
          open_escalations: count(a?.OPEN_ESCALATIONS),
          stale_new_over_24h: count(a?.STALE_COUNT),
        },
        pending_agent_proposals: count(p?.PENDING),
      });
    }),
  );

  return server;
}

export async function POST(request: Request) {
  const started = Date.now();
  const log: { tool?: string; status?: string } = {};
  const server = buildServer(request, log);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  let method = '?';
  try {
    const body = await request.clone().json().catch(() => null);
    method = Array.isArray(body) ? 'batch' : typeof body?.method === 'string' ? body.method : '?';
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    console.log(
      `[mcp] method=${method} tool=${log.tool ?? '-'} status=${log.status ?? response.status} ms=${Date.now() - started}`,
    );
    return response;
  } catch (e) {
    console.error(new Date().toISOString(), '[mcp] request failed', e);
    return Response.json(
      { jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null },
      { status: 500 },
    );
  } finally {
    // JSON responses are fully built by now; release the per-request server.
    void transport.close();
    void server.close();
  }
}

const notAllowed = () => new Response(null, { status: 405, headers: { allow: 'POST' } });
export const GET = notAllowed;
export const DELETE = notAllowed;
