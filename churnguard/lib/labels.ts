/** Client-safe labels and colors shared by the dashboard components. */

export type DimensionKey = 'credit' | 'marital' | 'education' | 'gender';
export type RiskLevel = 'High' | 'Medium' | 'Low';

export const DIMENSION_OPTIONS: { key: DimensionKey; label: string }[] = [
  { key: 'credit', label: 'Credit rating' },
  { key: 'marital', label: 'Marital status' },
  { key: 'education', label: 'Education level' },
  { key: 'gender', label: 'Gender' },
];

export const RISK_LEVELS: RiskLevel[] = ['High', 'Medium', 'Low'];

export const RISK_COLOR: Record<RiskLevel, string> = {
  High: 'var(--risk-high)',
  Medium: 'var(--risk-medium)',
  Low: 'var(--risk-low)',
};

const MARITAL: Record<string, string> = {
  D: 'Divorced',
  M: 'Married',
  S: 'Single',
  U: 'Unknown',
  W: 'Widowed',
};
const GENDER: Record<string, string> = { F: 'Female', M: 'Male' };

/** Human label for a raw segment value of a given dimension. */
export function segmentLabel(dim: DimensionKey, value: string | null | undefined): string {
  if (value == null || value === '') return 'Unknown';
  if (dim === 'marital') return MARITAL[value] ?? value;
  if (dim === 'gender') return GENDER[value] ?? value;
  return value;
}

export function dimensionLabel(dim: DimensionKey): string {
  return DIMENSION_OPTIONS.find((d) => d.key === dim)?.label ?? dim;
}

export async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const body = await r.json();
  if (!r.ok) throw new Error(body?.error ?? 'Request failed');
  return body as T;
}
