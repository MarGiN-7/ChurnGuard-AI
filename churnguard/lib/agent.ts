/** Cortex Agent access for the chat drawer: thread creation, the agent:run call, and SSE filtering. */

export const AGENT_DATABASE = 'SFQUICKSTART_CHURNGUARD';
export const AGENT_SCHEMA = 'PUBLIC';
export const AGENT_NAME = 'CHURNGUARD_AGENT';
export const AGENT_RUN_PATH = `/api/v2/databases/${AGENT_DATABASE}/schemas/${AGENT_SCHEMA}/agents/${AGENT_NAME}:run`;
export const AGENT_FQN = `${AGENT_DATABASE}.${AGENT_SCHEMA}.${AGENT_NAME}`;
export const THREADS_PATH = '/api/v2/cortex/threads';
export const STAGE_TOOL = 'stage_retention_actions';
export const MAX_MESSAGE = 4000;
/** Long enough for a multi-tool agent run; the SDK deadline also covers reading the stream. */
export const AGENT_TIMEOUT_MS = 10 * 60_000;

export interface SseEvent {
  event: string;
  data: string;
}

/** Splits an SSE buffer into complete events; returns them and the unconsumed remainder. */
export function parseSse(buffer: string): { events: SseEvent[]; rest: string } {
  const events: SseEvent[] = [];
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  for (const block of blocks) {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (data.length || event !== 'message') events.push({ event, data: data.join('\n') });
  }
  return { events, rest };
}

export function formatSse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;
}

/** Events the browser needs. Everything else (thinking tokens, analyst deltas, the full final response) is dropped. */
const PASS_THROUGH = new Set([
  'response.status',
  'response.tool_result.status',
  'response.text.delta',
  'response.table',
  'response.chart',
  'metadata',
  'error',
  'done',
]);

function safeJson(text: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Pulls the staged count out of a stage_retention_actions result ("5 proposals staged"). */
export function stagedCount(result: unknown): number | null {
  const text = JSON.stringify(result ?? '');
  const m = text.match(/(\d+)\s+proposals?\s+staged/i);
  return m ? Number(m[1]) : null;
}

/**
 * Maps one upstream agent event to the events sent to the browser.
 * - Tool uses become a small `tool` event (name only, no inputs).
 * - A stage_retention_actions result becomes a `staged` event with the count.
 */
export function filterEvent(e: SseEvent): string[] {
  if (PASS_THROUGH.has(e.event)) {
    if (e.event === 'error') {
      const j = safeJson(e.data);
      // Snowflake's message can quote SQL; send a code and a plain message only.
      return [formatSse('error', { code: j?.code ?? null, message: 'The agent could not answer. Try again.' })];
    }
    return [formatSse(e.event, e.data)];
  }
  if (e.event === 'response.tool_use') {
    const j = safeJson(e.data);
    return j ? [formatSse('tool', { name: j.name, type: j.type })] : [];
  }
  if (e.event === 'response.tool_result') {
    const j = safeJson(e.data);
    if (j?.name === STAGE_TOOL) {
      return [formatSse('staged', { count: stagedCount(j.content), status: j.status ?? null })];
    }
  }
  return [];
}

export function runBody(threadId: number, parentMessageId: number, text: string) {
  return {
    thread_id: threadId,
    parent_message_id: parentMessageId,
    stream: true,
    messages: [{ role: 'user', content: [{ type: 'text', text }] }],
  };
}

/** The threads API has answered both a bare id and an object; accept either. */
export function threadIdFrom(body: unknown): number | null {
  const v =
    typeof body === 'number' || typeof body === 'string'
      ? body
      : (body as Record<string, unknown> | null)?.thread_id ?? (body as Record<string, unknown> | null)?.id;
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

interface ContentItem {
  type?: string;
  text?: string;
  table?: { result_set?: unknown; title?: string };
  chart?: { chart_spec?: string };
  tool_use?: { name?: string; type?: string };
  tool_result?: { name?: string; content?: unknown; status?: string };
}

/** Replays a non-streaming agent response (DATA_AGENT_RUN) as the browser's event stream. */
export function eventsFromResponse(response: { content?: ContentItem[] } | null): string[] {
  const out: string[] = [];
  for (const [i, item] of (response?.content ?? []).entries()) {
    if (item.type === 'text' && item.text) out.push(formatSse('response.text.delta', { content_index: i, text: item.text }));
    else if (item.type === 'table' && item.table) out.push(formatSse('response.table', item.table));
    else if (item.type === 'chart' && item.chart) out.push(formatSse('response.chart', item.chart));
    else if (item.type === 'tool_use' && item.tool_use) {
      out.push(formatSse('tool', { name: item.tool_use.name, type: item.tool_use.type }));
    } else if (item.type === 'tool_result' && item.tool_result?.name === STAGE_TOOL) {
      out.push(formatSse('staged', { count: stagedCount(item.tool_result.content), status: item.tool_result.status ?? null }));
    }
  }
  return out;
}
