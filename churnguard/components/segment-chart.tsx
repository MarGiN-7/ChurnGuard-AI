'use client';

import { AgentIcon } from '@/components/agent/agent-icon';
import { useAgent } from '@/components/agent/agent-provider';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCompact, formatNumber, formatPercent } from '@/lib/format';
import {
  DIMENSION_OPTIONS,
  type DimensionKey,
  dimensionLabel,
  RISK_COLOR,
  RISK_LEVELS,
  type RiskLevel,
  segmentLabel,
} from '@/lib/labels';
import { cn } from '@/lib/utils';

export interface SegmentRow {
  SEGMENT: string;
  CUSTOMERS: string;
  HIGH: string;
  MEDIUM: string;
  LOW: string;
  REVENUE_AT_RISK: string;
}

/**
 * 100%-stacked share bars, one per segment. Each row's main button drills the customer table into
 * that segment; a separate sparkle button beside it asks the agent to explain the segment.
 */
export function SegmentChart({
  dim,
  onDimChange,
  rows,
  isPending,
  error,
  selected,
  onSelect,
}: {
  dim: DimensionKey;
  onDimChange: (d: DimensionKey) => void;
  rows?: SegmentRow[];
  isPending: boolean;
  error: Error | null;
  selected: string | null;
  onSelect: (segment: string) => void;
}) {
  const { openAgent } = useAgent();
  return (
    <section
      aria-labelledby="segment-title"
      className="animate-rise min-w-0 rounded-2xl bg-card p-5 shadow-[var(--shadow-card)] sm:p-7"
      style={{ animationDelay: '120ms' }}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id="segment-title" className="font-display text-xl font-semibold tracking-tight">
            Churn risk by segment
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sorted by high-risk share. Click a segment to filter the customer list.
          </p>
        </div>
        <div role="radiogroup" aria-label="Group segments by" className="flex flex-wrap gap-1 rounded-lg bg-secondary p-1">
          {DIMENSION_OPTIONS.map((o) => (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={dim === o.key}
              onClick={() => onDimChange(o.key)}
              className={cn(
                'rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                dim === o.key
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
        {RISK_LEVELS.map((r) => (
          <li key={r} className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm" style={{ background: RISK_COLOR[r] }} /> {r}
          </li>
        ))}
      </ul>

      <div className="mt-4 space-y-1.5" aria-busy={isPending}>
        {error ? (
          <p className="rounded-lg bg-muted p-4 text-sm text-destructive">Could not load segments: {error.message}</p>
        ) : isPending || !rows ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)
        ) : rows.length === 0 ? (
          <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">No customers in this grouping.</p>
        ) : (
          rows.map((row, i) => {
            const total = Math.max(1, Number(row.CUSTOMERS));
            const counts: Record<RiskLevel, number> = {
              High: Number(row.HIGH),
              Medium: Number(row.MEDIUM),
              Low: Number(row.LOW),
            };
            const isSelected = selected === row.SEGMENT;
            const dimmed = selected != null && !isSelected;
            const label = segmentLabel(dim, row.SEGMENT);
            return (
              <div key={row.SEGMENT} className={cn('group/row flex items-center gap-1 rounded-lg', dimmed && 'opacity-45 hover:opacity-100')}>
              <button
                type="button"
                onClick={() => onSelect(row.SEGMENT)}
                aria-pressed={isSelected}
                aria-label={`${label}: ${formatPercent(counts.High / total)} high risk of ${formatNumber(total)} customers. Filter customers to this segment.`}
                className={cn(
                  'group grid min-w-0 flex-1 grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-center gap-3 rounded-lg px-2 py-2 text-left transition-all sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_6.5rem]',
                  'hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring',
                  isSelected && 'bg-accent ring-1 ring-primary/40',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{label}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {formatNumber(total)} customers
                  </span>
                </span>
                <span className="flex h-7 min-w-0 overflow-hidden rounded-md bg-muted">
                  {RISK_LEVELS.map((r, j) => {
                    const share = counts[r] / total;
                    return (
                      <span
                        key={r}
                        className="animate-grow-x relative flex h-full items-center justify-start overflow-hidden"
                        style={{
                          width: `${share * 100}%`,
                          background: RISK_COLOR[r],
                          animationDelay: `${i * 60 + j * 90}ms`,
                        }}
                      >
                        {share >= 0.12 && (
                          <span className="px-2 text-[11px] font-semibold text-white tabular-nums [text-shadow:0_1px_1px_rgba(0,0,0,0.35)]">
                            {formatPercent(share, 0)}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </span>
                <span className="col-span-2 text-xs text-muted-foreground tabular-nums sm:col-span-1 sm:text-right">
                  <span className="font-semibold text-foreground">${formatCompact(row.REVENUE_AT_RISK)}</span> at risk
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openAgent(
                    `Explain the ${dimensionLabel(dim).toLowerCase()} segment "${label}": ${formatPercent(counts.High / total)} of its ${formatNumber(total)} customers are high risk. What drives that, and where should retention focus?`,
                  )
                }
                aria-label={`Explain the ${label} segment`}
                title="Explain this segment"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-60 transition-all group-hover/row:opacity-100 hover:bg-accent hover:text-primary focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <AgentIcon className="size-4" />
              </button>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
