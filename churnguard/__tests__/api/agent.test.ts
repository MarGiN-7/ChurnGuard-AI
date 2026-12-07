import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../../app/api/agent/route';

const mocks = vi.hoisted(() => ({ query: vi.fn(), fetch: vi.fn() }));
vi.mock('../../lib/snowflake', () => ({ snowflake: { query: mocks.query, fetch: mocks.fetch }, asCaller: vi.fn() }));

const send = (body: unknown) =>
  POST(new Request('http://x/api/agent', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }));

const sse = (text: string) =>
  new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(text)); c.close(); } }), {
    headers: { 'content-type': 'text/event-stream' },
  });

describe('POST /api/agent', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([[{}], [{ message: '   ' }], [{ message: 'x'.repeat(4001) }], [{ message: 'hi', threadId: 'abc' }], [{ message: 'hi', parentMessageId: -1 }]])(
    'rejects invalid input %#',
    async (body) => {
      expect((await send(body)).status).toBe(400);
      expect(mocks.fetch).not.toHaveBeenCalled();
    },
  );

  it('creates a thread, runs the agent and streams filtered events', async () => {
    mocks.fetch
      .mockResolvedValueOnce(Response.json({ thread_id: 555 }))
      .mockResolvedValueOnce(
        sse('event: response.thinking.delta\ndata: {"text":"hidden"}\n\nevent: response.text.delta\ndata: {"text":"Hello"}\n\nevent: done\ndata: [DONE]\n\n'),
      );
    const res = await send({ message: 'How many high risk?' });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const text = await res.text();
    expect(text.startsWith('event: thread\ndata: {"thread_id":555}')).toBe(true);
    expect(text).toContain('event: response.text.delta');
    expect(text).not.toContain('hidden');

    const [threadPath, threadInit] = mocks.fetch.mock.calls[0];
    expect(threadPath).toBe('/api/v2/cortex/threads');
    expect(threadInit.method).toBe('POST');
    const [runPath, runInit] = mocks.fetch.mock.calls[1];
    expect(runPath).toBe('/api/v2/databases/SFQUICKSTART_CHURNGUARD/schemas/PUBLIC/agents/CHURNGUARD_AGENT:run');
    expect(JSON.parse(runInit.body)).toEqual({
      thread_id: 555,
      parent_message_id: 0,
      stream: true,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'How many high risk?' }] }],
    });
    expect(runInit.timeoutMs).toBeGreaterThanOrEqual(5 * 60_000);
  });

  it('continues an existing thread from the last assistant message', async () => {
    mocks.fetch.mockResolvedValueOnce(sse('event: done\ndata: [DONE]\n\n'));
    await (await send({ message: 'And medium?', threadId: 555, parentMessageId: 9001 })).text();
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mocks.fetch.mock.calls[0][1].body)).toMatchObject({ thread_id: 555, parent_message_id: 9001 });
  });

  it('returns 502 without upstream details when agent:run fails', async () => {
    mocks.fetch.mockResolvedValueOnce(new Response('{"message":"internal detail"}', { status: 404 }));
    const res = await send({ message: 'hi', threadId: 1 });
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('internal detail');
  });
});
