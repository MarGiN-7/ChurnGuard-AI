'use client';

import { AgentIcon } from '@/components/agent/agent-icon';
import { BlockView } from '@/components/agent/blocks';
import { Button } from '@/components/ui/button';
import { parseSse } from '@/lib/agent';
import {
  type AssistantMessage,
  applyEvent,
  type Conversation,
  EMPTY_CONVERSATION,
  settle,
} from '@/lib/agent-chat';
import { cn } from '@/lib/utils';
import * as Dialog from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUp, Check, Loader2, Plus, Square, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import type React from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const STORAGE_KEY = 'churnguard:agent-conversation';
const MAX_MESSAGE = 4000;

interface AgentContextValue {
  /** Opens the drawer; with a prompt, puts it in the composer for the user to review and send. */
  openAgent: (prompt?: string) => void;
}

const AgentContext = createContext<AgentContextValue>({ openAgent: () => {} });

export function useAgent() {
  return useContext(AgentContext);
}

const SUGGESTIONS: Record<string, string[]> = {
  '/': [
    'Which customer segments have the highest churn risk?',
    'Chart the monthly churn trend.',
    'Who are the top 5 high-risk customers by spend, and what does the playbook recommend?',
    'Stage retention actions for the highest-value at-risk customers.',
  ],
  '/actions': [
    'Summarize open retention actions by status and type.',
    'Which open escalations need attention first?',
    'Stage retention actions for high-risk customers without an open action.',
    'How many actions have been waiting in New for more than a day?',
  ],
};

function loadConversation(): Conversation {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? settle({ ...EMPTY_CONVERSATION, ...JSON.parse(raw) }) : EMPTY_CONVERSATION;
  } catch {
    return EMPTY_CONVERSATION;
  }
}

export function AgentProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [conv, setConv] = useState<Conversation>(EMPTY_CONVERSATION);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const qc = useQueryClient();

  // Restore after hydration (sessionStorage is browser-only); persist every later change. The initial
  // EMPTY_CONVERSATION is never written, so a remount can't overwrite the stored thread before it loads.
  useEffect(() => {
    setConv(loadConversation());
  }, []);
  useEffect(() => {
    if (conv === EMPTY_CONVERSATION) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(conv));
    } catch {
      // storage full or blocked: the conversation still works for this page
    }
  }, [conv]);

  const openAgent = useCallback((prompt?: string) => {
    setOpen(true);
    if (prompt) setDraft(prompt);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }, []);

  // Cmd+K (macOS) / Ctrl+K (Windows, Linux) toggles the drawer from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim().slice(0, MAX_MESSAGE);
      if (!message || busy) return;
      const id = `${Date.now()}`;
      const pending: AssistantMessage = { id: `a${id}`, role: 'assistant', blocks: [], steps: [], phase: 'thinking' };
      let current: Conversation = {
        ...conv,
        messages: [...conv.messages, { id: `u${id}`, role: 'user', text: message }, pending],
      };
      setConv(current);
      setDraft('');
      setBusy(true);
      const controller = new AbortController();
      abortRef.current = controller;
      let staged = false;
      try {
        const r = await fetch('/api/agent', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            message,
            threadId: current.threadId,
            parentMessageId: current.threadId ? current.parentMessageId : 0,
          }),
          signal: controller.signal,
        });
        if (!r.ok || !r.body) {
          const body = await r.json().catch(() => ({}));
          throw new Error(body.error ?? 'The agent could not answer.');
        }
        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const { events, rest } = parseSse(buffer);
          buffer = rest;
          if (!events.length) continue;
          for (const e of events) {
            if (e.event === 'staged') staged = true;
            current = applyEvent(current, e.event, e.data);
          }
          setConv(current);
        }
        current = applyEvent(current, 'done', '');
      } catch (e) {
        const aborted = controller.signal.aborted;
        current = applyEvent(
          current,
          aborted ? 'done' : 'error',
          aborted ? '' : JSON.stringify({ message: e instanceof Error ? e.message : 'The agent could not answer.' }),
        );
      } finally {
        setConv(current);
        setBusy(false);
        abortRef.current = null;
        if (staged) qc.invalidateQueries({ queryKey: ['proposals'] });
      }
    },
    [busy, conv, qc],
  );

  const reset = () => {
    abortRef.current?.abort();
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setConv(EMPTY_CONVERSATION);
    setDraft('');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const value = useMemo(() => ({ openAgent }), [openAgent]);

  return (
    <AgentContext.Provider value={value}>
      {children}
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0a111d]/30 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l bg-card shadow-2xl data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=closed]:duration-200 data-[state=open]:duration-300 sm:max-w-[34rem]"
          >
            <DrawerBody
              conv={conv}
              busy={busy}
              draft={draft}
              setDraft={setDraft}
              inputRef={inputRef}
              onSend={send}
              onStop={() => abortRef.current?.abort()}
              onReset={reset}
              onNavigate={() => setOpen(false)}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AgentContext.Provider>
  );
}

function DrawerBody({
  conv,
  busy,
  draft,
  setDraft,
  inputRef,
  onSend,
  onStop,
  onReset,
  onNavigate,
}: {
  conv: Conversation;
  busy: boolean;
  draft: string;
  setDraft: (s: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onSend: (text: string) => void;
  onStop: () => void;
  onReset: () => void;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const suggestions = SUGGESTIONS[pathname.startsWith('/actions') ? '/actions' : '/'];
  const scrollRef = useRef<HTMLDivElement>(null);
  const last = conv.messages.at(-1);

  // Follow the stream while the user is near the bottom.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [last]);

  return (
    <>
      <header className="flex items-center gap-3 border-b px-5 py-4">
        <span className="flex size-9 items-center justify-center rounded-lg bg-hero text-hero-foreground">
          <AgentIcon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <Dialog.Title className="font-display text-lg leading-tight font-semibold tracking-tight">Ask ChurnGuard</Dialog.Title>
          <p className="truncate text-xs text-muted-foreground">Cortex Agent · answers from CHURNGUARD_SV</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={onReset}
          disabled={!conv.messages.length && !busy}
          className="h-8 gap-1.5 text-[13px]"
        >
          <Plus className="size-4" aria-hidden /> New conversation
        </Button>
        <Dialog.Close
          aria-label="Close"
          title="Close (Esc)"
          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="size-4" aria-hidden />
        </Dialog.Close>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5" aria-live="polite">
        {!conv.messages.length ? (
          <div className="flex h-full flex-col justify-end gap-4">
            <div>
              <p className="font-display text-xl font-semibold tracking-tight">What should we look into?</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Ask about churn risk, segments, trends or retention actions. Staged proposals wait for approval on
                the Action Board; the agent never flags customers itself.
              </p>
            </div>
            <ul className="grid gap-2">
              {suggestions.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => onSend(s)}
                    className="group flex w-full items-center gap-3 rounded-xl border bg-background px-4 py-3 text-left text-sm transition-colors hover:border-primary/40 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <AgentIcon className="size-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">{s}</span>
                    <ArrowUp className="size-4 shrink-0 rotate-45 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className="space-y-5">
            {conv.messages.map((m) =>
              m.role === 'user' ? (
                <li key={m.id} className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-md bg-hero px-4 py-2.5 text-[14px] whitespace-pre-wrap text-hero-foreground">
                    {m.text}
                  </p>
                </li>
              ) : (
                <li key={m.id} className="flex gap-3">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary">
                    <AgentIcon className="size-3.5" />
                  </span>
                  <AssistantView m={m} onNavigate={onNavigate} />
                </li>
              ),
            )}
          </ol>
        )}
      </div>

      <form
        className="border-t p-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSend(draft);
        }}
      >
        <div className="flex items-end gap-2 rounded-xl border border-input bg-background p-2 focus-within:outline-2 focus-within:outline-ring">
          <label htmlFor="agent-input" className="sr-only">Message ChurnGuard</label>
          <textarea
            id="agent-input"
            ref={inputRef}
            rows={2}
            maxLength={MAX_MESSAGE}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSend(draft);
              }
            }}
            placeholder="Ask about churn risk, a customer, or next steps…"
            className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
          />
          {busy ? (
            <Button type="button" size="icon" variant="outline" onClick={onStop} aria-label="Stop answer" title="Stop" className="size-9 shrink-0">
              <Square className="size-3.5 fill-current" aria-hidden />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={!draft.trim()} aria-label="Send" title="Send (Enter)" className="size-9 shrink-0">
              <ArrowUp className="size-4" aria-hidden />
            </Button>
          )}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Enter to send · Shift+Enter for a new line · Esc to close</p>
      </form>
    </>
  );
}

/** Multi-phase answer: thinking dots → live status steps → shimmer → streamed blocks. */
function AssistantView({ m, onNavigate }: { m: AssistantMessage; onNavigate: () => void }) {
  const live = m.phase === 'thinking' || m.phase === 'working' || m.phase === 'streaming';
  const showSteps = m.steps.length > 0;
  return (
    <div className="min-w-0 flex-1 space-y-3">
      {m.phase === 'thinking' && (
        <p className="flex items-center gap-2 pt-1 text-sm text-muted-foreground">
          <span className="flex gap-1" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-1.5 animate-bounce rounded-full bg-primary/70" style={{ animationDelay: `${i * 140}ms` }} />
            ))}
          </span>
          Thinking…
        </p>
      )}

      {showSteps &&
        (m.phase === 'working' ? (
          <ol className="space-y-1.5 text-[13px]" aria-label="Progress">
            {m.steps.map((s, i) => {
              const current = i === m.steps.length - 1;
              return (
                <li key={`${s}${i}`} className={cn('flex items-center gap-2', current ? 'text-foreground' : 'text-muted-foreground')}>
                  {current ? <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden /> : <Check className="size-3.5 text-risk-low-ink" aria-hidden />}
                  {s}
                </li>
              );
            })}
          </ol>
        ) : (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none hover:text-foreground">
              {m.steps.length} step{m.steps.length === 1 ? '' : 's'}
            </summary>
            <ol className="mt-1.5 space-y-1 pl-1">
              {m.steps.map((s, i) => (
                <li key={`${s}${i}`} className="flex items-center gap-2">
                  <Check className="size-3 text-risk-low-ink" aria-hidden /> {s}
                </li>
              ))}
            </ol>
          </details>
        ))}

      {m.phase === 'working' && !m.blocks.length && (
        <div className="space-y-2" aria-hidden>
          {['w-11/12', 'w-4/5', 'w-2/3'].map((w) => (
            <div key={w} className={cn('h-3 rounded-full', w, 'animate-pulse bg-gradient-to-r from-muted via-accent to-muted')} />
          ))}
        </div>
      )}

      {m.blocks.map((b, i) => (
        <BlockView key={i} block={b} onNavigate={onNavigate} />
      ))}
      {m.phase === 'streaming' && <span className="inline-block h-4 w-1.5 animate-pulse rounded-sm bg-primary/60 align-middle" aria-hidden />}

      {m.notice && !live && <p className="text-[11px] text-muted-foreground">{m.notice}</p>}
      {m.phase === 'error' && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {m.error}
        </p>
      )}
    </div>
  );
}
