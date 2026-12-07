import {
  AGENT_FQN,
  AGENT_RUN_PATH,
  AGENT_TIMEOUT_MS,
  eventsFromResponse,
  filterEvent,
  formatSse,
  MAX_MESSAGE,
  parseSse,
  runBody,
  threadIdFrom,
  THREADS_PATH,
} from '@/lib/agent';
import { querySnowflake } from '@/lib/query';
import { snowflake } from '@/lib/snowflake';
import { isSarError } from '@snowflake/sar-sdk';

export const dynamic = 'force-dynamic';

const JSON_HEADERS = { 'content-type': 'application/json', accept: 'application/json' };

const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-cache, no-transform',
  'x-accel-buffering': 'no',
};

/**
 * Local development only: the developer's SSO connection can't call REST APIs, so run the agent once
 * through SQL (no streaming, no thread) and replay the final response as the same events.
 */
async function sqlFallback(message: string): Promise<Response> {
  const rows = await querySnowflake<{ R: string }>('SELECT SNOWFLAKE.CORTEX.DATA_AGENT_RUN(?, ?) AS R', [
    AGENT_FQN,
    JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'text', text: message }] }] }),
  ]);
  const parsed = JSON.parse(rows[0]?.R ?? '{}');
  const body = [
    formatSse('notice', { message: 'Local preview: answers are not streamed and follow-ups start fresh.' }),
    ...eventsFromResponse(parsed),
    formatSse('done', '[DONE]'),
  ].join('');
  return new Response(body, { headers: SSE_HEADERS });
}

async function createThread(): Promise<number> {
  const r = await snowflake.fetch(THREADS_PATH, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ origin_application: 'churnguard' }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`threads API HTTP ${r.status}`);
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // bare id
  }
  const id = threadIdFrom(parsed);
  if (!id) throw new Error('threads API returned no thread id');
  return id;
}

/**
 * Streams CHURNGUARD_AGENT (owner's rights, the app's service role) to the browser as filtered SSE.
 * Body: { message, threadId?, parentMessageId? }. One thread per conversation: the first message
 * creates it and the `thread` event returns its id; follow-ups pass threadId and the last
 * assistant message id (from `metadata` events) as parentMessageId.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) return Response.json({ error: 'Message is required.' }, { status: 400 });
  if (message.length > MAX_MESSAGE) {
    return Response.json({ error: `Message must be ${MAX_MESSAGE} characters or fewer.` }, { status: 400 });
  }
  const givenThread = body.threadId == null ? null : threadIdFrom(body.threadId);
  if (body.threadId != null && !givenThread) return Response.json({ error: 'Invalid thread.' }, { status: 400 });
  const parent = Number(body.parentMessageId ?? 0);
  if (!Number.isSafeInteger(parent) || parent < 0) {
    return Response.json({ error: 'Invalid parent message.' }, { status: 400 });
  }

  let threadId: number;
  let upstream: Response;
  try {
    threadId = givenThread ?? (await createThread());
    upstream = await snowflake.fetch(AGENT_RUN_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify(runBody(threadId, givenThread ? parent : 0, message)),
      signal: request.signal,
      timeoutMs: AGENT_TIMEOUT_MS,
    });
  } catch (e) {
    if (isSarError(e) && e.code === 'AUTH_NOT_SUPPORTED_FOR_REST' && process.env.NODE_ENV === 'development') {
      try {
        return await sqlFallback(message);
      } catch (err) {
        console.error(new Date().toISOString(), '[agent] local SQL fallback failed', err);
      }
    }
    console.error(new Date().toISOString(), '[agent] request failed', e);
    return Response.json({ error: 'The agent is unavailable right now.' }, { status: 502 });
  }
  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '');
    console.error(new Date().toISOString(), `[agent] agent:run HTTP ${upstream.status}`, detail.slice(0, 2000));
    return Response.json(
      { error: upstream.status === 404 ? 'The ChurnGuard agent was not found.' : 'The agent could not answer.' },
      { status: 502 },
    );
  }

  const started = Date.now();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(formatSse('thread', { thread_id: threadId })));
      let buffer = '';
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const { events, rest } = parseSse(buffer);
          buffer = rest;
          for (const e of events) for (const out of filterEvent(e)) controller.enqueue(encoder.encode(out));
        }
        for (const e of parseSse(`${buffer}\n\n`).events) {
          for (const out of filterEvent(e)) controller.enqueue(encoder.encode(out));
        }
      } catch (e) {
        if (!request.signal.aborted) {
          console.error(new Date().toISOString(), '[agent] stream failed', e);
          controller.enqueue(encoder.encode(formatSse('error', { message: 'The answer was interrupted. Try again.' })));
        }
      } finally {
        console.log(`[agent] thread=${threadId} ms=${Date.now() - started}`);
        controller.close();
      }
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
