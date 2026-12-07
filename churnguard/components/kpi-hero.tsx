'use client';

import { AgentIcon } from '@/components/agent/agent-icon';
import { useAgent } from '@/components/agent/agent-provider';
import { CountUp } from '@/components/count-up';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCompact, formatNumber, formatPercent } from '@/lib/format';
import { RISK_COLOR, RISK_LEVELS, type RiskLevel } from '@/lib/labels';
import { AlertTriangle } from 'lucide-react';
import type React from 'react';

export interface Summary {
  TOTAL_CUSTOMERS: string;
  HIGH: string;
  MEDIUM: string;
  LOW: string;
  CHURN_RATE: string;
  REVENUE_AT_RISK: string;
  TOTAL_REVENUE: string;
  AVG_RETURN_RATE: string;
}

const usd0 = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

/** Focal panel: revenue at risk plus the three supporting KPIs and the risk mix bar. */
export function KpiHero({
  data,
  isPending,
  error,
}: {
  data?: Summary | null;
  isPending: boolean;
  error: Error | null;
}) {
  const { openAgent } = useAgent();
  if (error) {
    return (
      <section className="rounded-2xl bg-hero p-8 text-hero-foreground">
        <p className="flex items-center gap-2 text-sm">
          <AlertTriangle className="size-4" aria-hidden /> Could not load the headline metrics: {error.message}
        </p>
      </section>
    );
  }

  const total = Number(data?.TOTAL_CUSTOMERS ?? 0);
  const atRisk = Number(data?.REVENUE_AT_RISK ?? 0);
  const totalRevenue = Number(data?.TOTAL_REVENUE ?? 0);
  const counts: Record<RiskLevel, number> = {
    High: Number(data?.HIGH ?? 0),
    Medium: Number(data?.MEDIUM ?? 0),
    Low: Number(data?.LOW ?? 0),
  };

  return (
    <section
      aria-label="Headline churn metrics"
      className="animate-rise relative overflow-hidden rounded-2xl bg-hero text-hero-foreground shadow-[var(--shadow-card)]"
    >
      {/* Faint ledger grid behind the focal number. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          maskImage: 'radial-gradient(ellipse at 20% 30%, black 20%, transparent 75%)',
        }}
      />
      <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.35fr_1fr] lg:gap-12 lg:p-10">
        <div className="min-w-0">
          <p className="text-sm font-medium text-hero-muted">Revenue at risk</p>
          {isPending || !data ? (
            <Skeleton className="mt-3 h-20 w-3/4 bg-white/10" />
          ) : (
            <p className="mt-2 font-display text-[clamp(3rem,7vw,5.5rem)] leading-none font-semibold tracking-tight tabular-nums">
              <CountUp value={atRisk} format={usd0} />
            </p>
          )}
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-hero-muted">
            {data ? (
              <>
                <span className="font-semibold text-hero-foreground">{formatNumber(counts.High)}</span> high-risk
                customers hold{' '}
                <span className="font-semibold text-hero-foreground">
                  {formatPercent(totalRevenue ? atRisk / totalRevenue : 0)}
                </span>{' '}
                of lifetime spend (${formatCompact(totalRevenue)} across all customers).
              </>
            ) : (
              'Loading customer spend…'
            )}
          </p>

          {/* Risk mix share bar */}
          <div className="mt-6">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/10" role="img"
              aria-label={RISK_LEVELS.map((r) => `${r} ${formatNumber(counts[r])}`).join(', ')}>
              {data &&
                RISK_LEVELS.map((r, i) => (
                  <div
                    key={r}
                    className="animate-grow-x h-full"
                    style={{
                      width: `${(counts[r] / Math.max(1, total)) * 100}%`,
                      background: RISK_COLOR[r],
                      animationDelay: `${200 + i * 120}ms`,
                    }}
                  />
                ))}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-hero-muted">
              {RISK_LEVELS.map((r) => (
                <li key={r} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: RISK_COLOR[r] }} />
                  {r} risk
                  <span className="font-semibold text-hero-foreground tabular-nums">
                    {data ? formatPercent(counts[r] / Math.max(1, total)) : '—'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <dl className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
          <Kpi label="Total customers" pending={isPending}
            value={data ? <CountUp value={total} format={formatNumber} /> : null}
            note="Customers with order history" />
          <Kpi label="Churn rate" pending={isPending}
            value={data ? formatPercent(Number(data.CHURN_RATE)) : null}
            note="Share flagged high risk" accent
            action={
              data ? (
                <button
                  type="button"
                  onClick={() =>
                    openAgent(
                      `Why are ${formatPercent(Number(data.CHURN_RATE))} of customers (${formatNumber(counts.High)}) high risk? Break down what drives it by segment and return behavior.`,
                    )
                  }
                  title="Ask why the churn rate is this high"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-hero-foreground/90 ring-1 ring-white/15 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
                >
                  <AgentIcon className="size-3.5" /> Why?
                </button>
              ) : null
            } />
          <Kpi label="Avg return rate" pending={isPending}
            value={data ? `${Number(data.AVG_RETURN_RATE).toFixed(1)}%` : null}
            note="Returns ÷ orders, per customer" />
        </dl>
      </div>
    </section>
  );
}

function Kpi({
  label,
  value,
  note,
  pending,
  accent,
  action,
}: {
  label: string;
  value: React.ReactNode;
  note: string;
  pending: boolean;
  accent?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.05] px-5 py-4 backdrop-blur-[1px]">
      <dt className="flex items-center justify-between gap-2 text-[13px] text-hero-muted">
        {label}
        {action}
      </dt>
      <dd className="mt-1">
        {pending || value == null ? (
          <Skeleton className="h-8 w-24 bg-white/10" />
        ) : (
          <span
            className="font-display text-3xl font-semibold tabular-nums"
            style={accent ? { color: '#ff9aa9' } : undefined}
          >
            {value}
          </span>
        )}
        <span className="mt-0.5 block text-xs text-hero-muted">{note}</span>
      </dd>
    </div>
  );
}
