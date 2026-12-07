'use client';

import { CHART_THEME, formatTick, getYAxisWidth, niceTicks } from '@/components/chart-utils';
import { Skeleton } from '@/components/ui/skeleton';
import { formatNumber, formatPercent } from '@/lib/format';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface TrendRow {
  MONTH: string;
  ACTIVE_CUSTOMERS: string;
  CHURNING_CUSTOMERS: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthLabel(m: string): string {
  const [y, mm] = m.split('-');
  return `${MONTHS[Number(mm) - 1] ?? mm} ${y?.slice(2) ?? ''}`.trim();
}

interface Point {
  month: string;
  label: string;
  active: number;
  churning: number;
  ratio: number;
}

function TrendTooltip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="min-w-44 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <p className="mb-1.5 font-semibold">{p.label}</p>
      <p className="flex justify-between gap-4">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span className="size-2 rounded-full bg-brand" /> Active
        </span>
        <span className="font-semibold tabular-nums">{formatNumber(p.active)}</span>
      </p>
      <p className="flex justify-between gap-4">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span className="size-2 rounded-full bg-risk-high" /> Churning
        </span>
        <span className="font-semibold tabular-nums">{formatNumber(p.churning)}</span>
      </p>
      <p className="mt-1 flex justify-between gap-4 border-t pt-1">
        <span className="text-muted-foreground">Churn indicator</span>
        <span className="font-semibold tabular-nums">{formatPercent(p.ratio)}</span>
      </p>
    </div>
  );
}

export function TrendChart({ rows, isPending, error }: { rows?: TrendRow[]; isPending: boolean; error: Error | null }) {
  const data: Point[] = (rows ?? []).map((r) => {
    const active = Number(r.ACTIVE_CUSTOMERS);
    const churning = Number(r.CHURNING_CUSTOMERS);
    return { month: r.MONTH, label: monthLabel(r.MONTH), active, churning, ratio: active ? churning / active : 0 };
  });

  const activeTicks = data.length ? niceTicks(Math.min(...data.map((d) => d.active)), Math.max(...data.map((d) => d.active)), 5) : [0, 1];
  const churnTicks = data.length ? niceTicks(0, Math.max(...data.map((d) => d.churning)), 5, true) : [0, 1];
  const peak = data.reduce<Point | null>((best, d) => (!best || d.ratio > best.ratio ? d : best), null);
  const first = data[0];
  const last = data.at(-1);

  return (
    <section
      aria-labelledby="trend-title"
      className="animate-rise min-w-0 rounded-2xl bg-card p-5 shadow-[var(--shadow-card)] sm:p-7"
      style={{ animationDelay: '200ms' }}
    >
      <h2 id="trend-title" className="font-display text-xl font-semibold tracking-tight">
        Active vs churning customers
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {peak && first && last
          ? `Monthly, ${monthLabel(first.month)} – ${monthLabel(last.month)}. Churn pressure peaked in ${monthLabel(peak.month)} at ${formatPercent(peak.ratio)} of active customers.`
          : 'Monthly active customers against those showing churn signals.'}
      </p>

      <div className="mt-4 flex flex-wrap gap-x-5 text-[13px] text-muted-foreground">
        <span className="flex items-center gap-2"><span className="h-2.5 w-4 rounded-sm bg-brand/70" /> Active (left axis)</span>
        <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-risk-high" /> Churning (right axis)</span>
      </div>

      <div className="mt-3 h-72" role="img" aria-label={data.map((d) => `${d.label}: ${d.active} active, ${d.churning} churning`).join('; ')}>
        {error ? (
          <p className="rounded-lg bg-muted p-4 text-sm text-destructive">Could not load trends: {error.message}</p>
        ) : isPending ? (
          <Skeleton className="h-full w-full" />
        ) : data.length === 0 ? (
          <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">No trend data yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="activeFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--brand)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
              <XAxis dataKey="label" tick={CHART_THEME.tick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={12} />
              <YAxis
                yAxisId="active"
                domain={[activeTicks[0], activeTicks.at(-1)!]}
                ticks={activeTicks}
                tickFormatter={formatTick}
                width={getYAxisWidth(data as unknown as Record<string, unknown>[], 'active')}
                tick={CHART_THEME.tick}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="churn"
                orientation="right"
                domain={[churnTicks[0], churnTicks.at(-1)!]}
                ticks={churnTicks}
                tickFormatter={formatTick}
                width={getYAxisWidth(data as unknown as Record<string, unknown>[], 'churning')}
                tick={CHART_THEME.tick}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<TrendTooltip />} cursor={{ stroke: CHART_THEME.axis, strokeDasharray: '3 3' }} />
              <Area yAxisId="active" type="monotone" dataKey="active" name="Active" stroke="var(--brand)" strokeWidth={2} fill="url(#activeFill)" isAnimationActive={false} />
              <Line yAxisId="churn" type="monotone" dataKey="churning" name="Churning" stroke="var(--risk-high)" strokeWidth={2.5} dot={{ r: 3, fill: 'var(--risk-high)', strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
