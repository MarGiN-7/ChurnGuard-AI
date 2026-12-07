'use client';

import { AgentIcon } from '@/components/agent/agent-icon';
import { useAgent } from '@/components/agent/agent-provider';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { approveProposal, decideProposal as decide, PROPOSAL_ASSIGNEE } from '@/lib/approve';
import { formatCurrency, formatDateTime, formatNumber, formatRelative } from '@/lib/format';
import { fetchJson, RISK_COLOR, type RiskLevel } from '@/lib/labels';
import type { ProposalRow } from '@/lib/proposals';
import { cn } from '@/lib/utils';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, Check, CheckCheck, Gift, Loader2, Mail, Phone, X } from 'lucide-react';
import { useState } from 'react';

const TYPE_ICON = { Call: Phone, Email: Mail, Offer: Gift, Escalate: AlertOctagon } as const;

interface ProposalList {
  rows: ProposalRow[];
  pending: number;
  truncated: boolean;
}

export function SuggestedActions() {
  const toast = useToast();
  const qc = useQueryClient();
  const { openAgent } = useAgent();
  const [busy, setBusy] = useState<Record<string, 'approve' | 'dismiss'>>({});
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);

  const list = useQuery({
    queryKey: ['proposals', 'list'],
    queryFn: () => fetchJson<ProposalList>('/api/proposals'),
    refetchInterval: 60_000,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['proposals'] });
    qc.invalidateQueries({ queryKey: ['actions'] });
    qc.invalidateQueries({ queryKey: ['action-summary'] });
  };

  // Drop a decided card right away instead of waiting for the refetch.
  const removeLocal = (id: string) =>
    qc.setQueryData<ProposalList>(['proposals', 'list'], (d) =>
      d ? { ...d, rows: d.rows.filter((r) => r.PROPOSAL_ID !== id), pending: Math.max(0, d.pending - 1) } : d,
    );

  const run = async (p: ProposalRow, kind: 'approve' | 'dismiss') => {
    setBusy((b) => ({ ...b, [p.PROPOSAL_ID]: kind }));
    try {
      if (kind === 'dismiss') {
        await decide(p.PROPOSAL_ID, 'dismissed', 'Dismissed by reviewer');
        toast({ tone: 'info', title: `Suggestion for #${p.CUSTOMER_KEY} dismissed` });
      } else {
        const outcome = await approveProposal(p);
        toast(
          outcome === 'approved'
            ? { tone: 'success', title: `Customer #${p.CUSTOMER_KEY} flagged`, description: `${p.ACTION_TYPE} assigned to ${PROPOSAL_ASSIGNEE}.` }
            : { tone: 'info', title: `Customer #${p.CUSTOMER_KEY} is already flagged`, description: 'Suggestion dismissed as a duplicate.' },
        );
      }
      removeLocal(p.PROPOSAL_ID);
    } catch (e) {
      toast({ tone: 'error', title: 'Suggestion not updated', description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(({ [p.PROPOSAL_ID]: _, ...rest }) => rest);
      refresh();
    }
  };

  const approveAll = async () => {
    const rows = list.data?.rows ?? [];
    if (!rows.length) return;
    const tally = { approved: 0, duplicate: 0, failed: 0 };
    setBulk({ done: 0, total: rows.length });
    // One at a time: each POST checks the open-action rule against the previous insert.
    for (const [i, p] of rows.entries()) {
      try {
        tally[await approveProposal(p)]++;
        removeLocal(p.PROPOSAL_ID);
      } catch (e) {
        tally.failed++;
        console.error('approve proposal failed', p.PROPOSAL_ID, e);
      }
      setBulk({ done: i + 1, total: rows.length });
    }
    setBulk(null);
    refresh();
    const parts = [
      `${formatNumber(tally.approved)} approved`,
      `${formatNumber(tally.duplicate)} skipped as duplicate${tally.duplicate === 1 ? '' : 's'}`,
    ];
    if (tally.failed) parts.push(`${formatNumber(tally.failed)} failed`);
    toast({
      tone: tally.failed ? 'error' : 'success',
      title: tally.failed ? 'Some suggestions were not approved' : 'Suggestions approved',
      description: `${parts.join(' · ')}. Approved actions are assigned to ${PROPOSAL_ASSIGNEE}.`,
      duration: 10_000,
    });
  };

  const rows = list.data?.rows ?? [];
  const anyBusy = bulk != null || Object.keys(busy).length > 0;

  return (
    <section aria-labelledby="suggested-title" className="animate-rise mt-6 min-w-0 rounded-2xl bg-card shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:px-7">
        <div className="min-w-0">
          <h2 id="suggested-title" className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight">
            <AgentIcon className="size-5 text-primary" /> Agent suggested
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Staged by ChurnGuard from the retention playbook. Approving creates the action, assigned to {PROPOSAL_ASSIGNEE}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => openAgent('Stage retention actions for the highest-value high-risk customers without an open action.')}
          >
            <AgentIcon className="size-4" /> Ask for more
          </Button>
          <Button size="sm" className="gap-1.5" disabled={!rows.length || anyBusy} onClick={approveAll}>
            {bulk ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CheckCheck className="size-4" aria-hidden />}
            {bulk ? `Approving ${bulk.done}/${bulk.total}…` : `Approve all${rows.length ? ` (${formatNumber(rows.length)})` : ''}`}
          </Button>
        </div>
      </div>

      <div className="border-t p-5 sm:px-7" aria-busy={list.isFetching}>
        {list.error ? (
          <p className="rounded-lg bg-muted p-4 text-sm text-destructive">Could not load suggestions: {list.error.message}</p>
        ) : list.isPending ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-40 w-full rounded-xl" />)}
          </div>
        ) : !rows.length ? (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <AgentIcon className="size-5" />
            </span>
            <p className="font-medium">No suggestions waiting</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Ask ChurnGuard to stage retention actions, or wait for the scheduled suggestion task.
            </p>
          </div>
        ) : (
          <>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {rows.map((p) => {
                const Icon = TYPE_ICON[p.ACTION_TYPE as keyof typeof TYPE_ICON] ?? Phone;
                const state = busy[p.PROPOSAL_ID];
                const risk = p.CHURN_RISK as RiskLevel | null;
                return (
                  <li key={p.PROPOSAL_ID} className="flex min-w-0 flex-col gap-3 rounded-xl border bg-background p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-display text-lg leading-tight font-semibold tabular-nums">#{p.CUSTOMER_KEY}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          {risk && <span className="size-2 rounded-full" style={{ background: RISK_COLOR[risk] }} aria-hidden />}
                          {risk ? `${risk} risk` : 'Risk unknown'}
                          {p.TOTAL_SPEND && <> · {formatCurrency(p.TOTAL_SPEND)} spend</>}
                        </p>
                      </div>
                      <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold', p.ACTION_TYPE === 'Escalate' && 'text-risk-high-ink')}>
                        <Icon className="size-3.5" aria-hidden /> {p.ACTION_TYPE}
                      </span>
                    </div>
                    <p className="flex-1 text-[13px] leading-relaxed">
                      {p.RULE_ID && <span className="mr-1 font-semibold text-muted-foreground">Rule {p.RULE_ID}:</span>}
                      {p.REASON ?? 'No reason recorded.'}
                    </p>
                    <div className="flex items-center justify-between gap-2 border-t pt-3">
                      <span className="truncate text-[11px] text-muted-foreground" title={formatDateTime(p.PROPOSED_AT)}>
                        {formatRelative(p.PROPOSED_AT)}
                      </span>
                      <div className="flex shrink-0 gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 gap-1.5 text-muted-foreground"
                          disabled={state != null || bulk != null}
                          onClick={() => run(p, 'dismiss')}
                          aria-label={`Dismiss suggestion for customer #${p.CUSTOMER_KEY}`}
                        >
                          {state === 'dismiss' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <X className="size-4" aria-hidden />}
                          Dismiss
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5"
                          disabled={state != null || bulk != null}
                          onClick={() => run(p, 'approve')}
                          aria-label={`Approve ${p.ACTION_TYPE} for customer #${p.CUSTOMER_KEY}`}
                        >
                          {state === 'approve' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
                          Approve
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            {list.data?.truncated && (
              <p className="mt-4 text-xs text-muted-foreground">
                Showing the newest {formatNumber(rows.length)} of {formatNumber(list.data.pending)} pending suggestions.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
