'use client';

import { type CustomerPage, CustomerTable } from '@/components/customer-table';
import { KpiHero, type Summary } from '@/components/kpi-hero';
import { SegmentChart, type SegmentRow } from '@/components/segment-chart';
import { ThemeToggle } from '@/components/theme-toggle';
import { type TrendRow, TrendChart } from '@/components/trend-chart';
import { DIMENSION_OPTIONS, type DimensionKey, fetchJson, RISK_LEVELS, type RiskLevel } from '@/lib/labels';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

/** Dashboard state lives in the URL: ?dim=&segment=&risk=&page= */
export function Dashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const dimParam = params.get('dim');
  const dim: DimensionKey = DIMENSION_OPTIONS.some((d) => d.key === dimParam) ? (dimParam as DimensionKey) : 'credit';
  const segment = params.get('segment');
  const riskParam = params.get('risk');
  const risk: RiskLevel | 'All' =
    riskParam === 'All' ? 'All' : RISK_LEVELS.includes(riskParam as RiskLevel) ? (riskParam as RiskLevel) : 'High';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const update = useCallback(
    (next: Record<string, string | null>) => {
      const sp = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(next)) {
        if (v == null) sp.delete(k);
        else sp.set(k, v);
      }
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const summary = useQuery({ queryKey: ['summary'], queryFn: () => fetchJson<Summary | null>('/api/summary'), staleTime: 300_000 });
  const segments = useQuery({
    queryKey: ['segments', dim],
    queryFn: () => fetchJson<{ dim: DimensionKey; rows: SegmentRow[] }>(`/api/segments?dim=${dim}`),
    staleTime: 300_000,
    placeholderData: keepPreviousData,
  });
  const trends = useQuery({ queryKey: ['trends'], queryFn: () => fetchJson<TrendRow[]>('/api/trends'), staleTime: 300_000 });

  const customerQs = new URLSearchParams({ dim, page: String(page) });
  if (risk !== 'All') customerQs.set('risk', risk);
  if (segment) customerQs.set('segment', segment);
  const customers = useQuery({
    queryKey: ['customers', customerQs.toString()],
    queryFn: () => fetchJson<CustomerPage>(`/api/customers?${customerQs}`),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });

  // Segment rows from a previous dimension are still on screen while the new one loads.
  const segmentRows = segments.data?.dim === dim ? segments.data.rows : undefined;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <header className="mb-6 flex items-center justify-between gap-4 lg:mb-8">
        <div className="flex min-w-0 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-9 shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight">ChurnGuard</h1>
            <p className="truncate text-sm text-muted-foreground">Churn risk across 2002 customer activity · TPC-DS sample</p>
          </div>
        </div>
        <ThemeToggle />
      </header>

      <main className="grid gap-5 lg:gap-6">
        <KpiHero data={summary.data} isPending={summary.isPending} error={summary.error} />

        <div className="grid min-w-0 gap-5 lg:gap-6 xl:grid-cols-[1.15fr_1fr]">
          <SegmentChart
            dim={dim}
            onDimChange={(d) => update({ dim: d, segment: null, page: null })}
            rows={segmentRows}
            isPending={!segmentRows && !segments.error}
            error={segments.error}
            selected={segment}
            onSelect={(s) => update({ segment: s === segment ? null : s, page: null })}
          />
          <TrendChart rows={trends.data} isPending={trends.isPending} error={trends.error} />
        </div>

        <CustomerTable
          data={customers.data}
          isPending={customers.isPending}
          isFetching={customers.isFetching}
          error={customers.error}
          risk={risk}
          onRiskChange={(r) => update({ risk: r === 'High' ? null : r, page: null })}
          dim={dim}
          segment={segment}
          onClearSegment={() => update({ segment: null, page: null })}
          page={page}
          onPageChange={(p) => update({ page: p > 1 ? String(p) : null })}
        />
      </main>

      <footer className="mt-8 text-xs text-muted-foreground">
        Source: SFQUICKSTART_CHURNGUARD.PUBLIC.CHURN_METRICS and CHURN_TRENDS. Churn rate = share of customers flagged high
        risk; revenue at risk = lifetime spend of high-risk customers.
      </footer>
    </div>
  );
}
