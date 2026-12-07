'use client';

import { AgentIcon } from '@/components/agent/agent-icon';
import { useAgent } from '@/components/agent/agent-provider';
import { type FlagTarget, FlagSheet } from '@/components/flag-sheet';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency, formatNumber } from '@/lib/format';
import { type DimensionKey, dimensionLabel, RISK_COLOR, type RiskLevel, segmentLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight, Flag, X } from 'lucide-react';
import { useState } from 'react';

export interface CustomerRow {
  C_CUSTOMER_SK: string;
  CD_CREDIT_RATING: string;
  CD_MARITAL_STATUS: string;
  CD_EDUCATION_STATUS: string;
  CD_GENDER: string;
  TOTAL_ORDERS: string;
  TOTAL_SPEND: string;
  TOTAL_RETURNS: string;
  TOTAL_RETURN_AMT: string;
  RETURN_RATE: string;
  CHURN_RISK: RiskLevel;
}

export interface CustomerPage {
  rows: CustomerRow[];
  total: number;
  page: number;
  pageSize: number;
}

const TABS: { key: RiskLevel | 'All'; label: string }[] = [
  { key: 'High', label: 'High risk' },
  { key: 'Medium', label: 'Medium' },
  { key: 'Low', label: 'Low' },
  { key: 'All', label: 'All' },
];

const RISK_INK: Record<RiskLevel, string> = {
  High: 'text-risk-high-ink',
  Medium: 'text-risk-medium-ink',
  Low: 'text-risk-low-ink',
};

export function CustomerTable({
  data,
  isPending,
  isFetching,
  error,
  risk,
  onRiskChange,
  dim,
  segment,
  onClearSegment,
  page,
  onPageChange,
}: {
  data?: CustomerPage;
  isPending: boolean;
  isFetching: boolean;
  error: Error | null;
  risk: RiskLevel | 'All';
  onRiskChange: (r: RiskLevel | 'All') => void;
  dim: DimensionKey;
  segment: string | null;
  onClearSegment: () => void;
  page: number;
  onPageChange: (p: number) => void;
}) {
  const total = data?.total ?? 0;
  const { openAgent } = useAgent();
  const [flagTarget, setFlagTarget] = useState<FlagTarget | null>(null);
  const pageSize = data?.pageSize ?? 10;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);

  return (
    <section
      aria-labelledby="customers-title"
      className="animate-rise min-w-0 rounded-2xl bg-card shadow-[var(--shadow-card)]"
      style={{ animationDelay: '280ms' }}
    >
      <div className="flex flex-wrap items-end justify-between gap-4 p-5 pb-4 sm:p-7 sm:pb-4">
        <div className="min-w-0">
          <h2 id="customers-title" className="font-display text-xl font-semibold tracking-tight">
            Customers to prioritize
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Ranked by lifetime spend, highest first.</p>
        </div>
        <div role="tablist" aria-label="Filter by risk level" className="flex flex-wrap gap-1 rounded-lg bg-secondary p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={risk === t.key}
              onClick={() => onRiskChange(t.key)}
              className={cn(
                'flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                risk === t.key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t.key !== 'All' && <span className="size-2 rounded-full" style={{ background: RISK_COLOR[t.key] }} />}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {segment != null && (
        <div className="mx-5 mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-accent px-4 py-2.5 text-sm sm:mx-7">
          <span className="min-w-0">
            Filtered to <span className="text-muted-foreground">{dimensionLabel(dim)}:</span>{' '}
            <span className="font-semibold">{segmentLabel(dim, segment)}</span>
          </span>
          <Button size="sm" variant="outline" onClick={onClearSegment} className="ml-auto h-8 gap-1.5">
            <X className="size-3.5" aria-hidden /> Clear filter
          </Button>
        </div>
      )}

      <div className={cn('border-t transition-opacity', isFetching && !isPending && 'opacity-60')} aria-busy={isFetching}>
        {error ? (
          <p className="m-5 rounded-lg bg-muted p-4 text-sm text-destructive">Could not load customers: {error.message}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5 sm:pl-7">Customer</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead className="hidden md:table-cell">Credit rating</TableHead>
                <TableHead className="hidden lg:table-cell">Education</TableHead>
                <TableHead className="hidden xl:table-cell">Marital · Gender</TableHead>
                <TableHead numeric className="hidden sm:table-cell">Orders</TableHead>
                <TableHead numeric>Lifetime spend</TableHead>
                <TableHead numeric className="hidden md:table-cell">Returned</TableHead>
                <TableHead numeric>Return rate</TableHead>
                <TableHead className="w-24 pr-5 text-right sm:pr-7">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isPending ? (
                Array.from({ length: 10 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={10} className="px-5 sm:px-7">
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : !data?.rows.length ? (
                <TableRow>
                  <TableCell colSpan={10} className="py-12 text-center text-muted-foreground">
                    No customers match these filters.
                  </TableCell>
                </TableRow>
              ) : (
                data.rows.map((c) => {
                  const rate = Number(c.RETURN_RATE);
                  return (
                    <TableRow key={c.C_CUSTOMER_SK}>
                      <TableCell className="pl-5 font-medium tabular-nums sm:pl-7">#{c.C_CUSTOMER_SK}</TableCell>
                      <TableCell>
                        <span className={cn('inline-flex items-center gap-1.5 text-[13px] font-semibold', RISK_INK[c.CHURN_RISK])}>
                          <span className="size-2 rounded-full" style={{ background: RISK_COLOR[c.CHURN_RISK] }} />
                          {c.CHURN_RISK}
                        </span>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{c.CD_CREDIT_RATING}</TableCell>
                      <TableCell className="hidden lg:table-cell">{c.CD_EDUCATION_STATUS}</TableCell>
                      <TableCell className="hidden text-muted-foreground xl:table-cell">
                        {segmentLabel('marital', c.CD_MARITAL_STATUS)} · {segmentLabel('gender', c.CD_GENDER)}
                      </TableCell>
                      <TableCell numeric className="hidden sm:table-cell">{formatNumber(c.TOTAL_ORDERS)}</TableCell>
                      <TableCell numeric className="font-semibold">{formatCurrency(c.TOTAL_SPEND)}</TableCell>
                      <TableCell numeric className="hidden text-muted-foreground md:table-cell">{formatCurrency(c.TOTAL_RETURN_AMT)}</TableCell>
                      <TableCell numeric>
                        <span className="inline-flex items-center justify-end gap-2">
                          <span className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-muted sm:inline-block" aria-hidden>
                            <span className="block h-full rounded-full bg-primary/70" style={{ width: `${Math.min(100, rate)}%` }} />
                          </span>
                          {rate.toFixed(1)}%
                        </span>
                      </TableCell>
                      <TableCell className="pr-5 text-right whitespace-nowrap sm:pr-7">
                        <button
                          type="button"
                          onClick={() =>
                            openAgent(
                              `Tell me about customer #${c.C_CUSTOMER_SK}: churn risk, spend, returns, and the playbook's recommended retention action with its reason.`,
                            )
                          }
                          aria-label={`Ask about customer #${c.C_CUSTOMER_SK}`}
                          title="Ask about this customer"
                          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <AgentIcon className="size-4" />
                        </button>
                        {c.CHURN_RISK === 'High' && (
                          <button
                            type="button"
                            onClick={() => setFlagTarget({ customerKey: c.C_CUSTOMER_SK, spend: c.TOTAL_SPEND, risk: c.CHURN_RISK })}
                            aria-label={`Flag customer #${c.C_CUSTOMER_SK} for retention`}
                            title="Flag for Retention"
                            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-risk-high-ink focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            <Flag className="size-4" aria-hidden />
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
          {total ? `${formatNumber(from)}–${formatNumber(to)} of ${formatNumber(total)} customers` : isPending ? 'Loading…' : '0 customers'}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-8" disabled={page <= 1 || isFetching} onClick={() => onPageChange(page - 1)} aria-label="Previous page">
            <ChevronLeft className="size-4" aria-hidden /> Prev
          </Button>
          <span className="min-w-20 text-center text-muted-foreground tabular-nums">
            Page {formatNumber(page)} / {formatNumber(pages)}
          </span>
          <Button variant="outline" size="sm" className="h-8" disabled={page >= pages || isFetching} onClick={() => onPageChange(page + 1)} aria-label="Next page">
            Next <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
      <FlagSheet target={flagTarget} onClose={() => setFlagTarget(null)} />
    </section>
  );
}
