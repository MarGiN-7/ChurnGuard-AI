# ChurnGuard

A customer churn risk dashboard for retention teams, running on Snowflake App Runtime. It shows how much revenue sits with at-risk customers, where that risk concentrates by demographic segment, how churn has trended month over month, and a prioritized list of the customers to contact first.

## Design brief

- **Who and when:** A retention lead starting the week's outreach plan, deciding which segment and which customers get attention first.
- **The one question:** How much revenue is at risk right now, and which customers hold it?
- **Focal element:** The revenue-at-risk figure, set very large in a deep navy hero panel, with a three-part share bar beneath it showing the High / Medium / Low customer mix.
- **Direction:** "Underwriting desk": cool slate-paper background, deep ink navy, a single steel-blue accent, with risk colors (crimson, amber, teal) reserved strictly for risk meaning. Bricolage Grotesque for display numbers and headings, Manrope for text. Light by default with a matching dark mode. Deliberately not: purple gradients, glow blobs, a row of identical white stat boxes, or default Recharts styling.
- **Signature detail:** The segment chart is a set of hand-built 100%-stacked share bars, one per segment, that grow from the left on load; clicking one drills the customer table into it.
- **Next step:** Click a segment to filter the customer table, switch risk tabs, and page through customers sorted by spend (highest first). Every filter lives in the URL, so a view can be shared.
- **Trust:** All figures come from `SFQUICKSTART_CHURNGUARD.PUBLIC.CHURN_METRICS` (customer level, pre-computed from TPC-DS) and `CHURN_TRENDS` (monthly, 2002). "Churn rate" is the share of customers whose `CHURN_RISK` is High; "revenue at risk" is total lifetime spend of High-risk customers. Headline numbers were checked against direct SQL.

## Data sources

| Table | Grain | Used for |
| --- | --- | --- |
| `SFQUICKSTART_CHURNGUARD.PUBLIC.CHURN_METRICS` | one row per customer | KPIs, segment chart, customer table |
| `SFQUICKSTART_CHURNGUARD.PUBLIC.CHURN_TRENDS` | one row per month | Trend chart |

The app never queries `SNOWFLAKE_SAMPLE_DATA` directly. All queries run with owner's rights (the data is shared reference data), aggregate in SQL, and bind every user-supplied value. Dimension names come from a fixed allow-list in `lib/churn.ts`.

## Project layout

| Path | Purpose |
| --- | --- |
| `app/page.tsx` | Page shell (server component) |
| `components/dashboard.tsx` | Client dashboard: URL state, KPIs, charts, table |
| `components/segment-chart.tsx` | Pivotable, clickable segment share bars |
| `components/trend-chart.tsx` | Active vs churning customers over time |
| `components/customer-table.tsx` | Risk tabs, drill-down filter, 10-per-page pagination |
| `lib/churn.ts` | SQL, dimension allow-list, label mapping |
| `app/api/summary`, `segments`, `trends`, `customers` | JSON routes backing each section |
| `app/status/route.ts` | Health check (`health_check: /status`) — keep it fast |

## Run locally

```bash
npm install
npm run dev
```

Uses the default Snowflake CLI connection (`quickstart`). Open the port printed by `next dev`.

```bash
npm test          # unit tests
npm run build     # type-check and production build
```

## Deploy

`app.yml` (`version: 2`) is the deployment manifest. It deploys `CHURNGUARD` to `SFQUICKSTART_CHURNGUARD.PUBLIC` on serverless compute.

```bash
snow app deploy --connection quickstart --verbose
```

The deploy is declarative: `ALTER APPLICATION SERVICE ... SET` changes revert on the next deploy unless they are also in `app.yml`. Keep `health_check: /status` and the `APP_ORIGIN` environment variable (the anonymous quickstart usage marker; delete it to opt out).

## Pitfalls

- Route files may export only handlers and route config; keep SQL in `lib/`.
- NUMBER columns arrive as decimal strings; `lib/format.ts` handles them.
- `next.config.mjs` pins the workspace root; don't remove it.
- Never run `node .next/standalone/server.js` for local preview.
