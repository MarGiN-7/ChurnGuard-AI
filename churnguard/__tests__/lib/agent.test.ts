import { describe, expect, it } from 'vitest';
import { applyEvent, type AssistantMessage, type Conversation, EMPTY_CONVERSATION, settle } from '../../lib/agent-chat';
import { eventsFromResponse, filterEvent, parseSse, stagedCount, threadIdFrom } from '../../lib/agent';

describe('parseSse', () => {
  it('splits complete events and keeps the partial remainder', () => {
    const { events, rest } = parseSse('event: a\ndata: {"x":1}\n\nevent: b\r\ndata: 2\r\n\r\nevent: c\ndata: par');
    expect(events).toEqual([
      { event: 'a', data: '{"x":1}' },
      { event: 'b', data: '2' },
    ]);
    expect(rest).toBe('event: c\ndata: par');
  });
});

describe('filterEvent', () => {
  const ev = (event: string, data: unknown) => ({ event, data: JSON.stringify(data) });

  it('passes text, tables, charts, status and metadata through', () => {
    for (const name of ['response.text.delta', 'response.table', 'response.chart', 'response.status', 'metadata']) {
      expect(filterEvent(ev(name, { a: 1 }))).toEqual([`event: ${name}\ndata: {"a":1}\n\n`]);
    }
  });

  it('drops thinking and the full final response', () => {
    expect(filterEvent(ev('response.thinking.delta', { text: 'secret' }))).toEqual([]);
    expect(filterEvent(ev('response', { content: [] }))).toEqual([]);
  });

  it('reduces tool use to the tool name and never forwards inputs', () => {
    const [out] = filterEvent(ev('response.tool_use', { name: 'churn_analytics', type: 'cortex_analyst_text_to_sql', input: { query: 'x' } }));
    expect(out).toContain('event: tool');
    expect(out).not.toContain('query');
  });

  it('turns a stage_retention_actions result into a staged count', () => {
    const [out] = filterEvent(ev('response.tool_result', { name: 'stage_retention_actions', status: 'success', content: [{ json: { result: '5 proposals staged' } }] }));
    expect(out).toBe('event: staged\ndata: {"count":5,"status":"success"}\n\n');
  });

  it('sanitizes agent errors', () => {
    const [out] = filterEvent(ev('error', { code: '399504', message: 'SQL compilation error: SELECT * FROM secret' }));
    expect(out).not.toContain('secret');
    expect(out).toContain('399504');
  });
});

describe('helpers', () => {
  it('reads staged counts and thread ids', () => {
    expect(stagedCount('1 proposal staged')).toBe(1);
    expect(stagedCount('nothing')).toBeNull();
    expect(threadIdFrom(42)).toBe(42);
    expect(threadIdFrom('42')).toBe(42);
    expect(threadIdFrom({ thread_id: 7 })).toBe(7);
    expect(threadIdFrom({ id: -1 })).toBeNull();
  });

  it('replays a non-streaming response as events', () => {
    const out = eventsFromResponse({
      content: [
        { type: 'tool_use', tool_use: { name: 'churn_analytics', type: 'x' } },
        { type: 'text', text: 'Hi' },
        { type: 'tool_result', tool_result: { name: 'stage_retention_actions', content: '3 proposals staged' } },
      ],
    }).join('');
    expect(out).toContain('event: tool');
    expect(out).toContain('event: response.text.delta\ndata: {"content_index":1,"text":"Hi"}');
    expect(out).toContain('"count":3');
  });
});

describe('applyEvent', () => {
  const start = (): Conversation => ({
    ...EMPTY_CONVERSATION,
    messages: [
      { id: 'u', role: 'user', text: 'q' },
      { id: 'a', role: 'assistant', blocks: [], steps: [], phase: 'thinking' },
    ],
  });
  const last = (c: Conversation) => c.messages.at(-1) as AssistantMessage;

  it('moves through thinking → working → streaming → done', () => {
    let c = start();
    c = applyEvent(c, 'thread', '{"thread_id":99}');
    expect(c.threadId).toBe(99);
    c = applyEvent(c, 'response.status', '{"message":"Planning the next steps"}');
    expect(last(c).phase).toBe('working');
    c = applyEvent(c, 'response.status', '{"message":"Planning the next steps"}');
    expect(last(c).steps).toEqual(['Planning the next steps']);
    c = applyEvent(c, 'tool', '{"name":"churn_analytics"}');
    expect(last(c).steps.at(-1)).toBe('Querying churn data');
    c = applyEvent(c, 'response.text.delta', '{"text":"There are "}');
    c = applyEvent(c, 'response.text.delta', '{"text":"**17,629**"}');
    expect(last(c).phase).toBe('streaming');
    expect(last(c).blocks).toEqual([{ kind: 'text', text: 'There are **17,629**' }]);
    c = applyEvent(c, 'response.text.delta', '{"content_index":4,"text":"Next item"}');
    c = applyEvent(c, 'response.text.delta', '{"content_index":4,"text":" continues"}');
    expect(last(c).blocks.at(-1)).toEqual({ kind: 'text', text: 'Next item continues', index: 4 });
    expect(last(c).blocks).toHaveLength(2);
    c = applyEvent(c, 'metadata', '{"role":"assistant","message_id":1234}');
    expect(c.parentMessageId).toBe(1234);
    c = applyEvent(c, 'done', '[DONE]');
    expect(last(c).phase).toBe('done');
  });

  it('adds tables, charts and staged cards as blocks', () => {
    let c = start();
    c = applyEvent(c, 'response.table', JSON.stringify({
      result_set: { resultSetMetaData: { rowType: [{ name: 'RISK' }, { name: 'N' }] }, data: [['High', '17629']] },
    }));
    c = applyEvent(c, 'response.chart', JSON.stringify({ chart_spec: '{"mark":"bar"}' }));
    c = applyEvent(c, 'response.chart', JSON.stringify({ chart_spec: '{not json' }));
    c = applyEvent(c, 'staged', '{"count":5}');
    expect(last(c).blocks).toEqual([
      { kind: 'table', title: undefined, columns: ['RISK', 'N'], rows: [['High', '17629']] },
      { kind: 'chart', spec: { mark: 'bar' } },
      { kind: 'staged', count: 5 },
    ]);
  });

  it('records errors and settles interrupted messages after a reload', () => {
    const errored = applyEvent(start(), 'error', '{"message":"nope"}');
    expect(last(errored)).toMatchObject({ phase: 'error', error: 'nope' });
    expect(last(settle(start()))).toMatchObject({ phase: 'error', error: 'This answer was interrupted.' });
  });
});
