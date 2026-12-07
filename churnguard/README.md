# ChurnGuard

A customer churn risk dashboard for retention teams, running on Snowflake App Runtime. It shows how much revenue sits with at-risk customers, where that risk concentrates by demographic segment, how churn has trended month over month, and a prioritized list of the customers to contact first. Teams flag high-risk customers for a retention action and work those actions through an Action Board, with escalation alerts surfaced as toasts on every page. A Cortex Agent (ChurnGuard) answers questions in a chat drawer and stages playbook-based retention proposals that people approve on the Action Board; the same workflow is exposed to external agents over MCP.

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
| `SFQUICKSTART_CHURNGUARD.PUBLIC.ACTIONS` | one row per retention action | Action Board list, KPI cards, create (MERGE) and status updates |
| `SFQUICKSTART_CHURNGUARD.PUBLIC.NOTIFICATIONS` | one row per alert | Global toasts (read only) |
| `SFQUICKSTART_CHURNGUARD.PUBLIC.PROPOSED_ACTIONS` | one row per agent proposal | Agent Suggested tab (status `pending` → `approved` / `dismissed`) |
| `SFQUICKSTART_CHURNGUARD.PUBLIC.CUSTOMER_RECOMMENDATIONS` | one row per customer | MCP `get_customer_risk` (playbook recommendation) |
| `SFQUICKSTART_CHURNGUARD.PUBLIC.CHURNGUARD_AGENT` | Cortex Agent | Chat drawer, via the `agent:run` REST API |

## Retention workflow

- **Flag:** high-risk rows in the customer table have a flag icon that opens a slide-over form (assignee, action type Call / Email / Offer / Escalate, notes). `POST /api/actions` runs one `MERGE ... WHEN NOT MATCHED THEN INSERT` keyed on the customer's actions that aren't Resolved, with an `ACTION_ID` from `crypto.randomUUID()`. If nothing is inserted it returns `409 already flagged: <action_id>`, shown as a toast.
- **Work:** `/actions` lists every action, 25 per page, with color-coded status pills (blue New, amber In Progress, teal Resolved). Clicking a pill or the row's icon button advances it one step (`PATCH /api/actions/<id>` with `{from, to}`), which runs `UPDATE ... SET STATUS = ?, UPDATED_AT = CURRENT_TIMESTAMP() WHERE ACTION_ID = ? AND STATUS = ?`, so a stale click returns 409 instead of overwriting. Resolved is terminal; a resolved customer can be flagged again.
- **KPIs:** `/api/actions/summary` computes the same measures as the `ACTION_SUMMARY` dynamic table directly from `ACTIONS`, so cards never lag the list.
- **Alerts (Snowflake-only):** `ACTIONS` → `ACTION_SUMMARY` (dynamic table, 1 minute lag) → `ESCALATION_ALERT` (every minute, on open escalations) → `NOTIFICATIONS`. The app polls `/api/notifications` every 30 s and shows unacknowledged rows from the last 24 h as toasts. Dismissing a toast hides it for that browser session only; it does not set `ACKNOWLEDGED`, because the alert uses unacknowledged rows to avoid re-notifying the whole team.
- Action types and statuses are validated in the API (Snowflake doesn't enforce CHECK constraints), every value is a `?` bind through `querySnowflake` (`lib/query.ts`), timestamps are returned as ISO 8601 with offset, and all queries use owner's rights. `CREATED_BY` is the signed-in viewer from the `sf-context-current-user` ingress header, falling back to `CURRENT_USER()`.
- Known limit: two simultaneous flags for the same customer can both insert, because Snowflake MERGE doesn't lock against a concurrent MERGE and standard tables don't enforce unique keys.
- Known limit: if a browser closes between the `POST /api/actions` and the proposal `PATCH` of an approval, the action exists and the proposal stays pending; approving it again is then dismissed as a duplicate.

The app never queries `SNOWFLAKE_SAMPLE_DATA` directly. All queries run with owner's rights (the data is shared reference data), aggregate in SQL, and bind every user-supplied value. Dimension names come from a fixed allow-list in `lib/churn.ts`.

## Agent assistant

- **Chat drawer:** "Ask ChurnGuard" in the header, or Cmd+K / Ctrl+K anywhere. `POST /api/agent` creates one Cortex thread per conversation (`/api/v2/cortex/threads`), then calls `CHURNGUARD_AGENT:run` with `stream: true` through the SDK's `snowflake.fetch` (owner's rights, the service role; no tokens in code) and re-streams a filtered SSE feed: status steps, text deltas, tables, charts, tool names and a `staged` count. Thinking tokens, tool inputs and raw error text are dropped. The thread id and last assistant message id (`parent_message_id`) live in `sessionStorage`, so the conversation survives navigation and reloads until "New conversation".
- **Phases:** thinking dots → live status steps → shimmer → streamed Markdown (rendered as React elements, never HTML). Agent tables render inline; Vega-Lite charts from `data_to_chart` (including bar + line layers on two axes) render with the app's Recharts styling and fall back to a table. When `stage_retention_actions` runs, a card shows the staged count and links to the Agent Suggested tab.
- **Entry points (one sparkle icon everywhere):** customer row "Ask about this customer", segment row "Explain this segment", Churn rate KPI "Why?", Action Board row "Suggest next step", escalation toast "Ask ChurnGuard". Each pre-fills the composer for review; the empty drawer shows page-specific suggested prompts.
- **The agent never writes actions.** Its only write tool inserts `pending` rows into `PROPOSED_ACTIONS`.

## Agent Suggested (human approval)

- `/actions?tab=suggested` lists pending proposals (customer, risk, spend, action type, rule and reason) with a pending-count badge on the tab, and a toast announces pending proposals once per browser session on page load.
- **Approve** calls `POST /api/actions` (the same one-open-action MERGE as a manual flag), assigned to "Retention team", then `PATCH /api/proposals/<id>` with `approved`. If the customer is already flagged (409 `already flagged: <id>`), the proposal is set to `dismissed` with that message as `STATUS_REASON` instead of failing. **Dismiss** sets `dismissed`. **Approve All** runs the same steps one at a time and reports approved / skipped-as-duplicate / failed counts. Decisions only apply to rows still `pending` (`... WHERE PROPOSAL_ID = ? AND STATUS = 'pending'`), so a second click returns 409. The board, KPIs and badge refresh after every decision.

## MCP server

`/api/mcp` serves the Model Context Protocol (Streamable HTTP, stateless, JSON responses; `GET`/`DELETE` return 405). Authentication is the App Runtime ingress, the same as every other route, so there is no API key. Tools reuse the app's SQL:

| Tool | Does |
| --- | --- |
| `flag_customer` | Creates an action through the same rule as `POST /api/actions`; returns `already flagged: <action_id>` as a tool error instead of a duplicate. `CREATED_BY` records the caller with `(MCP)`. |
| `list_actions` | Actions by status, open first, max 200 rows, with `truncated` |
| `get_customer_risk` | One customer's risk, spend, returns and playbook recommendation |
| `get_churn_summary` | Portfolio KPIs, action counts and pending proposals |

Connect the Cortex Code CLI with your Snowflake connection (it supplies the token):

```bash
cortex mcp add churnguard https://<app-host>/api/mcp --type http --snowflake-connection quickstart
```

Every request logs one line: `[mcp] method= tool= status= ms=`.

## Project layout

| Path | Purpose |
| --- | --- |
| `app/page.tsx` | Risk dashboard page shell (server component) |
| `app/actions/page.tsx`, `components/action-board.tsx` | Action Board: KPI cards, status tabs, paginated action table |
| `components/flag-sheet.tsx` | Flag-for-retention slide-over form |
| `components/toast.tsx`, `components/notification-watcher.tsx` | Global toasts and the NOTIFICATIONS poller (mounted in `app/layout.tsx`) |
| `components/app-header.tsx` | Shared header with Dashboard / Action Board navigation |
| `lib/actions.ts`, `lib/workflow.ts`, `lib/query.ts` | Workflow SQL, shared types and validation, `querySnowflake` helper |
| `app/api/actions`, `actions/[id]`, `actions/summary`, `notifications` | Workflow routes |
| `components/dashboard.tsx` | Client dashboard: URL state, KPIs, charts, table |
| `components/segment-chart.tsx` | Pivotable, clickable segment share bars |
| `components/trend-chart.tsx` | Active vs churning customers over time |
| `components/customer-table.tsx` | Risk tabs, drill-down filter, 10-per-page pagination |
| `lib/churn.ts` | SQL, dimension allow-list, label mapping |
| `app/api/summary`, `segments`, `trends`, `customers` | JSON routes backing each section |
| `app/status/route.ts` | Health check (`health_check: /status`) — keep it fast |
| `app/api/agent`, `lib/agent.ts`, `lib/agent-chat.ts` | Agent SSE proxy, event filter, client stream reducer |
| `components/agent/` | Chat drawer provider, Markdown/table/chart renderers, shared agent icon |
| `components/suggested-actions.tsx`, `lib/approve.ts`, `lib/proposals.ts`, `app/api/proposals` | Agent Suggested tab and approval rule |
| `lib/create-action.ts` | One-open-action create rule shared by `POST /api/actions` and MCP |
| `app/api/mcp/route.ts` | MCP server |
| `snowflake-objects/` | Semantic view and agent definitions (not deployed; see its README) |

## Run locally

```bash
npm install
npm run dev
```

Uses the Snowflake CLI connection `quickstart` (`lib/snowflake.ts` loads it by name in development). Open the port printed by `next dev`.

Locally, the developer's browser-SSO connection can't call Snowflake REST APIs, so `/api/agent` falls back to `SNOWFLAKE.CORTEX.DATA_AGENT_RUN` over SQL in development only: answers arrive at once (no streaming) and follow-ups don't share a thread. The deployed app streams through `agent:run`.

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
