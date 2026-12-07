'use client';

import { ChartTooltip, CHART_COLORS, CHART_THEME, formatTick, getYAxisWidth } from '@/components/chart-utils';
import { AgentIcon } from '@/components/agent/agent-icon';
import { Markdown } from '@/components/agent/markdown';
import type { Block, TableBlock } from '@/lib/agent-chat';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type React from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function cellText(v: unknown): string {
  if (v == null) return '—';
  const s = String(v);
  const n = Number(s);
  if (s.trim() !== '' && Number.isFinite(n) && !/^0\d/.test(s)) {
    return Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  return s;
}

export function DataTable({ block }: { block: Pick<TableBlock, 'columns' | 'rows' | 'title'> }) {
  const numeric = block.columns.map((_, c) => block.rows.every((r) => r[c] == null || Number.isFinite(Number(r[c]))));
  return (
    <figure className="min-w-0 overflow-hidden rounded-xl border bg-background">
      {block.title && <figcaption className="border-b px-3 py-2 text-xs font-semibold">{block.title}</figcaption>}
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-[12.5px]">
          <thead className="sticky top-0 bg-muted text-muted-foreground">
            <tr>
              {block.columns.map((c, i) => (
                <th key={c + i} className={`px-3 py-2 font-medium whitespace-nowrap ${numeric[i] ? 'text-right' : 'text-left'}`}>
                  {c.replaceAll('_', ' ').toLowerCase()}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((r, i) => (
              <tr key={i} className="border-t">
                {block.columns.map((_, c) => (
                  <td key={c} className={`px-3 py-1.5 whitespace-nowrap ${numeric[c] ? 'text-right tabular-nums' : ''}`}>
                    {cellText(r[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground tabular-nums">
        {block.rows.length.toLocaleString('en-US')} row{block.rows.length === 1 ? '' : 's'}
      </p>
    </figure>
  );
}

interface Enc {
  field?: string;
  type?: string;
  title?: string;
  axis?: { format?: string } | null;
}

interface Layer {
  mark?: string;
  enc: Record<string, Enc>;
}

const SERIES_MARKS = ['bar', 'line', 'area'];

/** Flattens a spec into its layers; each inherits the top-level encoding. */
function layersOf(spec: Record<string, unknown>): Layer[] {
  const top = (spec.encoding ?? {}) as Record<string, Enc>;
  const raw = Array.isArray(spec.layer) ? (spec.layer as Record<string, unknown>[]) : [spec];
  return raw.map((l) => {
    const m = l.mark as string | { type?: string } | undefined;
    return { mark: typeof m === 'string' ? m : m?.type, enc: { ...top, ...((l.encoding ?? {}) as Record<string, Enc>) } };
  });
}

const pctTick = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Renders the common shapes of a Vega-Lite spec from data_to_chart (bar, line, area, point, and
 * bar+line layers on one or two y axes) with the app's Recharts styling. Anything else falls back to
 * its data table.
 */
export function AgentChart({ spec }: { spec: Record<string, unknown> }) {
  const values = ((spec.data as { values?: Record<string, unknown>[] } | undefined)?.values ?? []).slice(0, 500);
  const title = typeof spec.title === 'string' ? spec.title : (spec.title as { text?: string } | undefined)?.text;
  const layers = layersOf(spec);
  const fallback = () => {
    const cols = values.length ? Object.keys(values[0]) : [];
    return cols.length ? <DataTable block={{ title, columns: cols, rows: values.map((v) => cols.map((c) => v[c])) }} /> : null;
  };
  const x = layers[0]?.enc.x?.field;
  if (!values.length || !x || layers.some((l) => !l.enc.y?.field)) return fallback();

  const frame = (chart: React.ReactElement) => (
    <figure className="min-w-0 rounded-xl border bg-background p-3">
      {title && <figcaption className="mb-2 text-xs font-semibold">{title}</figcaption>}
      <div className="h-56 w-full">
        <ResponsiveContainer>{chart}</ResponsiveContainer>
      </div>
    </figure>
  );
  const margin = { top: 8, right: 12, bottom: 4, left: 0 };
  const grid = (horizontal = false) => <CartesianGrid stroke={CHART_THEME.grid} vertical={horizontal} horizontal={!horizontal} />;
  const tip = <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--muted)' }} />;
  const axisStyle = { tick: CHART_THEME.tick, axisLine: false, tickLine: false };
  const label = (e?: Enc) => e?.title ?? e?.field?.replaceAll('_', ' ').toLowerCase() ?? '';

  // Single layer, horizontal bars or points.
  if (layers.length === 1) {
    const { mark, enc } = layers[0];
    const y = enc.y!.field!;
    if (mark === 'bar' && enc.x?.type === 'quantitative' && enc.y?.type !== 'quantitative') {
      const rows = values.map((v) => ({ ...v, [x]: Number(v[x]) }));
      return frame(
        <BarChart data={rows} layout="vertical" margin={margin}>
          {grid(true)}
          <XAxis type="number" {...axisStyle} tickFormatter={formatTick} />
          <YAxis type="category" dataKey={y} {...axisStyle} width={110} />
          {tip}
          <Bar dataKey={x} name={label(enc.x)} fill={CHART_COLORS[0]} radius={[0, 4, 4, 0]} />
        </BarChart>,
      );
    }
    if (mark === 'point' || mark === 'circle') {
      const rows = values.map((v) => ({ ...v, [y]: Number(v[y]) }));
      return frame(
        <ScatterChart data={rows} margin={margin}>
          {grid()}
          <XAxis dataKey={x} {...axisStyle} />
          <YAxis dataKey={y} {...axisStyle} tickFormatter={formatTick} width={getYAxisWidth(rows, y)} />
          {tip}
          <Scatter data={rows} fill={CHART_COLORS[0]} name={label(enc.y)} />
        </ScatterChart>,
      );
    }
  }
  if (!layers.every((l) => SERIES_MARKS.includes(l.mark ?? '') && l.enc.x?.field === x)) return fallback();

  // Series: one per layer, or one per color value for a single colored layer.
  type Series = { key: string; name: string; mark: string; axis: 'left' | 'right'; pct: boolean };
  const independent = (spec.resolve as { scale?: { y?: string } } | undefined)?.scale?.y === 'independent';
  let rows: Record<string, unknown>[];
  let series: Series[];
  const color = layers.length === 1 ? layers[0].enc.color?.field : undefined;
  if (color && color !== x) {
    const y = layers[0].enc.y!.field!;
    const keys = [...new Set(values.map((v) => String(v[color])))].slice(0, 5);
    const byX = new Map<string, Record<string, unknown>>();
    for (const v of values) {
      const row = byX.get(String(v[x])) ?? { [x]: v[x] };
      row[String(v[color])] = Number(v[y]);
      byX.set(String(v[x]), row);
    }
    rows = [...byX.values()];
    series = keys.map((k) => ({ key: k, name: k, mark: layers[0].mark!, axis: 'left', pct: false }));
  } else {
    const ys = layers.map((l) => l.enc.y!.field!);
    rows = values.map((v) => ({ ...v, ...Object.fromEntries(ys.map((f) => [f, Number(v[f])])) }));
    series = layers.map((l, i) => ({
      key: l.enc.y!.field!,
      name: label(l.enc.y),
      mark: l.mark!,
      axis: independent && i > 0 ? 'right' : 'left',
      pct: Boolean(l.enc.y?.axis?.format?.includes('%')),
    }));
  }
  const left = series.filter((s) => s.axis === 'left');
  const right = series.filter((s) => s.axis === 'right');
  const leftPct = left.length > 0 && left.every((s) => s.pct);

  return frame(
    <ComposedChart data={rows} margin={{ ...margin, right: right.length ? 0 : 12 }}>
      {grid()}
      <XAxis dataKey={x} {...axisStyle} minTickGap={12} />
      <YAxis yAxisId="left" {...axisStyle} tickFormatter={leftPct ? pctTick : formatTick}
        width={Math.max(...left.map((s) => getYAxisWidth(rows, s.key)))} />
      {right.length > 0 && (
        <YAxis yAxisId="right" orientation="right" {...axisStyle} width={48}
          tickFormatter={right.every((s) => s.pct) ? pctTick : formatTick} />
      )}
      {tip}
      {series.map((s, i) => {
        const c = CHART_COLORS[i % CHART_COLORS.length];
        if (s.mark === 'bar') return <Bar key={s.key} yAxisId={s.axis} dataKey={s.key} name={s.name} fill={c} radius={[4, 4, 0, 0]} />;
        if (s.mark === 'area') {
          return <Area key={s.key} yAxisId={s.axis} dataKey={s.key} name={s.name} stroke={c} fill={c} fillOpacity={0.15} type="monotone" />;
        }
        return <Line key={s.key} yAxisId={s.axis} dataKey={s.key} name={s.name} stroke={c} strokeWidth={2} dot={{ r: 2.5 }} type="monotone" />;
      })}
    </ComposedChart>,
  );
}

export function StagedCard({ count, onNavigate }: { count: number | null; onNavigate: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/[0.06] p-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
        <AgentIcon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">
          {count == null ? 'Proposals staged' : `${count.toLocaleString('en-US')} proposal${count === 1 ? '' : 's'} staged`}
        </p>
        <p className="text-xs text-muted-foreground">Nothing is flagged until someone approves them.</p>
      </div>
      <Link
        href="/actions?tab=suggested"
        onClick={onNavigate}
        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[13px] font-semibold text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring"
      >
        Review <ArrowRight className="size-3.5" aria-hidden />
      </Link>
    </div>
  );
}

export function BlockView({ block, onNavigate }: { block: Block; onNavigate: () => void }) {
  if (block.kind === 'text') return <Markdown text={block.text} />;
  if (block.kind === 'table') return <DataTable block={block} />;
  if (block.kind === 'chart') return <AgentChart spec={block.spec} />;
  return <StagedCard count={block.count} onNavigate={onNavigate} />;
}
