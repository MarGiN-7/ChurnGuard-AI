/**
 * Client-side model of an agent conversation. `applyEvent` folds one SSE event from /api/agent into
 * the assistant message being streamed. Pure, so it is unit-tested without a browser.
 */

export interface TableBlock {
  kind: 'table';
  title?: string;
  columns: string[];
  rows: unknown[][];
}
export type Block =
  | { kind: 'text'; text: string; index?: number }
  | TableBlock
  | { kind: 'chart'; spec: Record<string, unknown>; title?: string }
  | { kind: 'staged'; count: number | null };

export interface UserMessage {
  id: string;
  role: 'user';
  text: string;
}
export interface AssistantMessage {
  id: string;
  role: 'assistant';
  blocks: Block[];
  /** Live progress lines from response.status / tool events, deduplicated. */
  steps: string[];
  phase: 'thinking' | 'working' | 'streaming' | 'done' | 'error';
  error?: string;
  notice?: string;
}
export type ChatMessage = UserMessage | AssistantMessage;

export interface Conversation {
  threadId: number | null;
  /** The last assistant message id; the next turn's parent_message_id. */
  parentMessageId: number;
  messages: ChatMessage[];
}

export const EMPTY_CONVERSATION: Conversation = { threadId: null, parentMessageId: 0, messages: [] };

const TOOL_STEP: Record<string, string> = {
  churn_analytics: 'Querying churn data',
  data_to_chart: 'Building a chart',
  stage_retention_actions: 'Staging retention proposals',
};

function parse(data: string): Record<string, unknown> {
  try {
    const v = JSON.parse(data);
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function addStep(steps: string[], step: unknown): string[] {
  if (typeof step !== 'string' || !step.trim()) return steps;
  const s = step.trim();
  return steps.at(-1) === s ? steps : [...steps, s].slice(-8);
}

/** A result_set from response.table: rowType names under resultSetMetaData, rows as arrays. */
export function tableFrom(payload: Record<string, unknown>): TableBlock | null {
  const rs = (payload.result_set ?? payload) as Record<string, unknown>;
  const meta = (rs.resultSetMetaData ?? rs) as Record<string, unknown>;
  const rowType = Array.isArray(meta.rowType) ? (meta.rowType as { name?: string }[]) : null;
  const data = Array.isArray(rs.data) ? (rs.data as unknown[][]) : null;
  if (!rowType || !data) return null;
  return {
    kind: 'table',
    title: typeof payload.title === 'string' ? payload.title : undefined,
    columns: rowType.map((c, i) => c.name ?? `Column ${i + 1}`),
    rows: data.slice(0, 200),
  };
}

/** Applies one event to the last (assistant) message of the conversation. */
export function applyEvent(conv: Conversation, event: string, data: string): Conversation {
  const last = conv.messages.at(-1);
  if (event === 'thread') {
    const id = Number(parse(data).thread_id);
    return Number.isSafeInteger(id) && id > 0 ? { ...conv, threadId: id } : conv;
  }
  if (event === 'metadata') {
    const j = parse(data);
    const id = Number(j.message_id);
    return j.role === 'assistant' && Number.isSafeInteger(id) ? { ...conv, parentMessageId: id } : conv;
  }
  if (!last || last.role !== 'assistant') return conv;

  let m: AssistantMessage = last;
  const j = parse(data);
  switch (event) {
    case 'response.status':
    case 'response.tool_result.status':
      m = { ...m, steps: addStep(m.steps, j.message), phase: m.phase === 'thinking' ? 'working' : m.phase };
      break;
    case 'tool': {
      const label = TOOL_STEP[String(j.name)];
      if (label) m = { ...m, steps: addStep(m.steps, label), phase: m.phase === 'thinking' ? 'working' : m.phase };
      break;
    }
    case 'response.text.delta': {
      const text = typeof j.text === 'string' ? j.text : '';
      if (!text) break;
      // Each content item is its own block; deltas of the same item (same content_index) are joined.
      const index = typeof j.content_index === 'number' ? j.content_index : undefined;
      const blocks = [...m.blocks];
      const tail = blocks.at(-1);
      if (tail?.kind === 'text' && tail.index === index) blocks[blocks.length - 1] = { ...tail, text: tail.text + text };
      else blocks.push(index === undefined ? { kind: 'text', text } : { kind: 'text', text, index });
      m = { ...m, blocks, phase: 'streaming' };
      break;
    }
    case 'response.table': {
      const t = tableFrom(j);
      if (t) m = { ...m, blocks: [...m.blocks, t] };
      break;
    }
    case 'response.chart': {
      try {
        const spec = typeof j.chart_spec === 'string' ? JSON.parse(j.chart_spec) : j.chart_spec;
        if (spec && typeof spec === 'object') m = { ...m, blocks: [...m.blocks, { kind: 'chart', spec }] };
      } catch {
        // malformed spec: skip the chart, keep the answer
      }
      break;
    }
    case 'staged': {
      const count = j.count == null ? null : Number(j.count);
      m = { ...m, blocks: [...m.blocks, { kind: 'staged', count }] };
      break;
    }
    case 'notice':
      m = { ...m, notice: typeof j.message === 'string' ? j.message : undefined };
      break;
    case 'error':
      m = { ...m, phase: 'error', error: typeof j.message === 'string' ? j.message : 'The agent could not answer.' };
      break;
    case 'done':
      if (m.phase !== 'error') m = { ...m, phase: 'done' };
      break;
    default:
      return conv;
  }
  return { ...conv, messages: [...conv.messages.slice(0, -1), m] };
}

/** Messages restored from storage mid-stream can't resume; close them out. */
export function settle(conv: Conversation): Conversation {
  return {
    ...conv,
    messages: conv.messages.map((m) =>
      m.role === 'assistant' && m.phase !== 'done' && m.phase !== 'error'
        ? { ...m, phase: m.blocks.length ? 'done' : 'error', error: m.blocks.length ? undefined : 'This answer was interrupted.' }
        : m,
    ),
  };
}
