'use client';

import { AgentIcon } from '@/components/agent/agent-icon';
import { useAgent } from '@/components/agent/agent-provider';
import { SuggestedActions } from '@/components/suggested-actions';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime, formatNumber, formatRelative } from '@/lib/format';
import { fetchJson } from '@/lib/labels';
import { cn } from '@/lib/utils';
import {
  type ActionPage,
  type ActionRow,
  type ActionStatus,
  type ActionSummary,
  isStatus,
  NEXT_STATUS,
  STATUSES,
} from '@/lib/workflow';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, ArrowRight, Check, ChevronLeft, ChevronRight, Flag, Gift, Mail, Phone, PlayCircle } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** Status colors: blue = waiting, amber = being worked, teal = done. */
const STATUS_STYLE: Record<ActionStatus, { pill: string; dot: string }> = {
  New: { pill: 'bg-primary/10 text-primary ring-primary/25', dot: 'bg-primary' },
  'In Progress': { pill: 'bg-risk-medium/15 text-risk-medium-ink ring-risk-medium/30', dot: 'bg-risk-medium' },
  Resolved: { pill: 'bg-risk-low/12 text-risk-low-ink ring-risk-low/30', dot: 'bg-risk-low' },
};

const TYPE_ICON = { Call: Phone, Email: Mail, Offer: Gift, Escalate: AlertOctagon } as const;

function StatusPill({
  action,
  onAdvance,
  pending,
}: {
  action: ActionRow;
  onAdvance: (a: ActionRow) => void;
  pending: boolean;
}) {
  const next = NEXT_STATUS[action.STATUS];
  const style = STATUS_STYLE[action.STATUS];
  const content = (
    <>
      <span className={cn('size-1.5 rounded-full', style.dot)} aria-hidden />
      {action.STATUS}
      {next && <ArrowRight className="size-3 opacity-0 transition-opacity group-hover:opacity-70" aria-hidden />}
    </>
  );
  const cls = cn(
    'group inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
    style.pill,
  );
  if (!next) return <span className={cls}>{content}</span>;
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => onAdvance(action)}
      title={`Move to ${next}`}
      aria-label={`Status ${action.STATUS}. Move to ${next}`}
      className={cn(cls, 'transition-shadow hover:shadow-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50')}
    >
      {content}
    </button>
  );
}

export function ActionBoard() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const qc = useQueryClient();
  const { openAgent } = useAgent();
  const tab = params.get('tab') === 'suggested' ? 'suggested' : 'all';

  const statusParam = params.get('status');
  const status: ActionStatus | null = isStatus(statusParam) ? statusParam : null;
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const setParams = (next: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) v == null ? sp.delete(k) : sp.set(k, v);
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const summary = useQuery({
    queryKey: ['action-summary'],
    queryFn: () => fetchJson<ActionSummary | null>('/api/actions/summary'),
    refetchInterval: 30_000,
  });

  const pendingCount = useQuery({
    queryKey: ['proposals', 'count'],
    queryFn: () => fetchJson<{ pending: number }>('/api/proposals?countOnly=1'),
    refetchInterval: 60_000,
  });
  const pending = pendingCount.data?.pending ?? 0;

  const listQs = new URLSearchParams({ page: String(page) });
  if (status) listQs.set('status', status);
  const list = useQuery({
    queryKey: ['actions', listQs.toString()],
    queryFn: () => fetchJson<ActionPage>(`/api/actions?${listQs}`),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  const advance = useMutation({
    mutationFn: async (a: ActionRow) => {
      const to = NEXT_STATUS[a.STATUS];
      const r = await fetch(`/api/actions/${a.ACTION_ID}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ from: a.STATUS, to }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error ?? 'The status could not be changed.');
      return body.action as ActionRow;
    },
    onSuccess: (row) => {
      toast({ tone: 'success', title: `Customer #${row.CUSTOMER_KEY} → ${row.STATUS}` });
    },
    onError: (e: Error) => toast({ tone: 'error', title: 'Status not changed', description: e.message }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['actions'] });
      qc.invalidateQueries({ queryKey: ['action-summary'] });
    },
  });

  const s = summary.data;
  const n = (v?: string) => Number(v ?? 0);
  const open = n(s?.NEW_COUNT) + n(s?.IN_PROGRESS_COUNT);
  const total = list.data?.total ?? 0;
  const pageSize = list.data?.pageSize ?? 25;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  const cards: { label: string; value: number; note: string; tone?: string; status?: ActionStatus }[] = [
    { label: 'Open actions', value: open, note: `${formatNumber(n(s?.TOTAL_ACTIONS))} logged in total` },
    { label: 'New', value: n(s?.NEW_COUNT), note: `${formatNumber(n(s?.STALE_COUNT))} waiting over 24h`, status: 'New' },
    { label: 'In progress', value: n(s?.IN_PROGRESS_COUNT), note: 'Being worked now', status: 'In Progress' },
    { label: 'Resolved', value: n(s?.RESOLVED_COUNT), note: n(s?.TOTAL_ACTIONS) ? `${Math.round((n(s?.RESOLVED_COUNT) / n(s?.TOTAL_ACTIONS)) * 100)}% of all actions` : 'No actions yet', status: 'Resolved' },
    { label: 'Open escalations', value: n(s?.OPEN_ESCALATIONS), note: 'Raise a team alert', tone: n(s?.OPEN_ESCALATIONS) ? 'text-risk-high-ink' : undefined },
  ];

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-semibold tracking-tight">Action board</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Retention tasks from SFQUICKSTART_CHURNGUARD.PUBLIC.ACTIONS. Click a status to move it forward.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <Link href="/?risk=High"><Flag className="size-4" aria-hidden /> Flag more customers</Link>
        </Button>
      </div>

      <section aria-label="Action summary" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cards.map((c, i) => (
          <div
            key={c.label}
            className="animate-rise min-w-0 rounded-2xl bg-card p-5 shadow-[var(--shadow-card)] first:col-span-2 first:bg-hero first:text-hero-foreground md:first:col-span-1"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <p className={cn('flex items-center gap-2 text-[13px]', i === 0 ? 'text-hero-muted' : 'text-muted-foreground')}>
              {c.status && <span className={cn('size-2 rounded-full', STATUS_STYLE[c.status].dot)} aria-hidden />}
              {c.label}
            </p>
            {summary.isPending ? (
              <Skeleton className={cn('mt-2 h-9 w-16', i === 0 && 'bg-white/10')} />
            ) : summary.error ? (
              <p className="mt-2 text-sm text-destructive">Unavailable</p>
            ) : (
              <p className={cn('mt-1 font-display text-4xl font-semibold tabular-nums', c.tone)}>{formatNumber(c.value)}</p>
            )}
            <p className={cn('mt-1 truncate text-xs', i === 0 ? 'text-hero-muted' : 'text-muted-foreground')}>{c.note}</p>
          </div>
        ))}
      </section>

      <div role="tablist" aria-label="Board view" className="mt-6 flex w-fit gap-1 rounded-lg bg-secondary p-1">
        {([
          { key: 'all', label: 'All actions' },
          { key: 'suggested', label: 'Agent suggested' },
        ] as const).map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setParams({ tab: t.key === 'all' ? null : t.key, status: null, page: null })}
            className={cn(
              'flex items-center gap-2 rounded-md px-3.5 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring',
              tab === t.key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t.key === 'suggested' && <AgentIcon className="size-4 text-primary" />}
            {t.label}
            {t.key === 'suggested' && pending > 0 && (
              <span className="min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] leading-5 font-semibold text-primary-foreground tabular-nums" aria-label={`${pending} pending`}>
                {pending > 99 ? '99+' : pending}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'suggested' ? (
        <SuggestedActions />
      ) : (
      <section aria-labelledby="board-title" className="animate-rise mt-4 min-w-0 rounded-2xl bg-card shadow-[var(--shadow-card)]" style={{ animationDelay: '200ms' }}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:px-7">
          <h2 id="board-title" className="font-display text-xl font-semibold tracking-tight">All actions</h2>
          <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-1 rounded-lg bg-secondary p-1">
            {[null, ...STATUSES].map((st) => (
              <button
                key={st ?? 'all'}
                type="button"
                role="tab"
                aria-selected={status === st}
                onClick={() => setParams({ status: st, page: null })}
                className={cn(
                  'flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                  status === st ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {st && <span className={cn('size-2 rounded-full', STATUS_STYLE[st].dot)} aria-hidden />}
                {st ?? 'All'}
              </button>
            ))}
          </div>
        </div>

        <div className={cn('border-t transition-opacity', list.isFetching && !list.isPending && 'opacity-70')} aria-busy={list.isFetching}>
          {list.error ? (
            <p className="m-5 rounded-lg bg-muted p-4 text-sm text-destructive">Could not load actions: {list.error.message}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5 sm:pl-7">Customer</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Assignee</TableHead>
                  <TableHead className="hidden lg:table-cell">Notes</TableHead>
                  <TableHead className="hidden sm:table-cell">Updated</TableHead>
                  <TableHead className="hidden xl:table-cell">Created by</TableHead>
                  <TableHead className="w-24 pr-5 text-right sm:pr-7"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isPending ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}><TableCell colSpan={8} className="px-5 sm:px-7"><Skeleton className="h-5 w-full" /></TableCell></TableRow>
                  ))
                ) : !list.data?.rows.length ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-14 text-center text-muted-foreground">
                      {status ? `No ${status.toLowerCase()} actions.` : 'No retention actions yet. Flag a high-risk customer from the dashboard to start.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  list.data.rows.map((a) => {
                    const Icon = TYPE_ICON[a.ACTION_TYPE] ?? Phone;
                    const next = NEXT_STATUS[a.STATUS];
                    const busy = advance.isPending && advance.variables?.ACTION_ID === a.ACTION_ID;
                    return (
                      <TableRow key={a.ACTION_ID} className={cn(a.STATUS === 'Resolved' && 'text-muted-foreground')}>
                        <TableCell className="pl-5 sm:pl-7">
                          <span className="block font-medium tabular-nums text-foreground">#{a.CUSTOMER_KEY}</span>
                          <span className="block text-xs text-muted-foreground">{a.CHURN_RISK ? `${a.CHURN_RISK} risk` : '—'}</span>
                        </TableCell>
                        <TableCell>
                          <span className={cn('inline-flex items-center gap-1.5 text-sm font-medium', a.ACTION_TYPE === 'Escalate' && a.STATUS !== 'Resolved' && 'text-risk-high-ink')}>
                            <Icon className="size-4" aria-hidden /> {a.ACTION_TYPE}
                          </span>
                        </TableCell>
                        <TableCell><StatusPill action={a} onAdvance={(x) => advance.mutate(x)} pending={busy} /></TableCell>
                        <TableCell className="hidden md:table-cell">{a.ASSIGNED_TO}</TableCell>
                        <TableCell className="hidden max-w-72 lg:table-cell">
                          <span className="block truncate text-muted-foreground" title={a.NOTES ?? ''}>{a.NOTES || '—'}</span>
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap sm:table-cell" title={formatDateTime(a.UPDATED_AT)}>
                          {formatRelative(a.UPDATED_AT)}
                        </TableCell>
                        <TableCell className="hidden max-w-48 truncate text-muted-foreground xl:table-cell">{a.CREATED_BY ?? '—'}</TableCell>
                        <TableCell className="pr-5 text-right whitespace-nowrap sm:pr-7">
                          {a.STATUS !== 'Resolved' && (
                            <button
                              type="button"
                              onClick={() =>
                                openAgent(
                                  `Suggest the next step for the open ${a.ACTION_TYPE} action on customer #${a.CUSTOMER_KEY} (status ${a.STATUS}, assigned to ${a.ASSIGNED_TO}${a.NOTES ? `, notes: "${a.NOTES.slice(0, 300)}"` : ''}). Use the customer's risk profile and the retention playbook.`,
                                )
                              }
                              title="Suggest next step"
                              aria-label={`Suggest next step for customer #${a.CUSTOMER_KEY}`}
                              className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <AgentIcon className="size-4" />
                            </button>
                          )}
                          {next && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => advance.mutate(a)}
                              title={next === 'Resolved' ? 'Mark resolved' : 'Start work'}
                              aria-label={`${next === 'Resolved' ? 'Mark resolved' : 'Start work'}: customer #${a.CUSTOMER_KEY}`}
                              className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                            >
                              {next === 'Resolved' ? <Check className="size-4" aria-hidden /> : <PlayCircle className="size-4" aria-hidden />}
                            </button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 text-sm sm:px-7">
          <p className="text-muted-foreground tabular-nums" aria-live="polite">
            {total
              ? `${formatNumber((page - 1) * pageSize + 1)}–${formatNumber(Math.min(total, page * pageSize))} of ${formatNumber(total)} actions`
              : list.isPending ? 'Loading…' : '0 actions'}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="h-8" disabled={page <= 1 || list.isFetching} onClick={() => setParams({ page: page > 2 ? String(page - 1) : null })} aria-label="Previous page">
              <ChevronLeft className="size-4" aria-hidden /> Prev
            </Button>
            <span className="min-w-20 text-center text-muted-foreground tabular-nums">Page {formatNumber(page)} / {formatNumber(pages)}</span>
            <Button variant="outline" size="sm" className="h-8" disabled={page >= pages || list.isFetching} onClick={() => setParams({ page: String(page + 1) })} aria-label="Next page">
              Next <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      </section>
      )}
    </div>
  );
}
