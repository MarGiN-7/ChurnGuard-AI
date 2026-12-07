# ChurnGuard — AI-Powered Customer Retention Platform

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
![Snowflake App Runtime](https://img.shields.io/badge/Snowflake-App_Runtime-29B5E8)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black)
![Tests](https://img.shields.io/badge/unit_tests-100_passing-brightgreen)

ChurnGuard is a full-stack retention platform that runs entirely inside Snowflake. It shows a retention team how much revenue is at risk and which customers hold it, lets them assign and track retention actions, and adds a Cortex AI agent that answers questions about the data and proposes playbook-based actions. The agent can only propose; a person approves every action before anything is created. The same workflow is available to external AI agents through an MCP server.

> Built on the Snowflake Labs quickstart [Build Full-Stack Apps with Snowflake App Runtime](https://www.snowflake.com/en/developers/guides/build-full-stack-apps-with-snowflake-app-runtime/) and extended with a fourth, agent-assisted iteration. See [Attribution](#attribution).

**Live application:** https://abvcxzl6oebzb-apps.nnifcmp-hx20603.ap-northeast-1.aws.snowflake.app
The app is served by Snowflake App Runtime behind Snowflake authentication. Only users signed in to the hosting Snowflake account who have been granted `USAGE` on the application service can open it; everyone else is redirected to Snowflake sign-in. Screenshots are in [`docs/screenshots/`](docs/screenshots/).

---

## Contents

- [The business problem](#the-business-problem)
- [Features](#features)
- [Screenshots](#screenshots)
- [Technology stack](#technology-stack)
- [System architecture](#system-architecture)
- [Database architecture and workflow](#database-architecture-and-workflow)
- [Cortex AI agent](#cortex-ai-agent)
- [Semantic view and verified queries](#semantic-view-and-verified-queries)
- [Human-in-the-loop approval](#human-in-the-loop-approval)
- [MCP server](#mcp-server)
- [Reproduce it (Windows PowerShell)](#reproduce-it-windows-powershell)
- [Testing](#testing)
- [Known limitations](#known-limitations)
- [Future improvements](#future-improvements)
- [Repository layout](#repository-layout)
- [Attribution](#attribution)
- [License](#license)

## The business problem

Retention teams usually work from exported spreadsheets: risk scores in one place, outreach tracked in another, and no shared view of who has already been contacted. Customers fall through the gaps, two people call the same customer, and nobody can say how much revenue the at-risk list represents.

ChurnGuard keeps the analysis, the work queue and the AI assistance in one governed place:

- **See the risk:** revenue at risk, churn rate, risk by demographic segment and the monthly trend, computed in Snowflake from 30,000 customers (TPC-DS sample data).
- **Act on it:** flag a customer, assign an owner and action type, and move it through New → In Progress → Resolved. Only one open action is allowed per customer.
- **Get help without losing control:** a Cortex Agent explains the numbers and stages retention proposals grounded in a retention playbook. A person approves or dismisses each one.

## Features

**Risk dashboard**
- Revenue-at-risk hero with risk-mix bar, total customers, churn rate and average return rate
- Segment chart (credit rating, marital status, education, gender) with click-to-filter drill-down
- Monthly active vs. churning customers trend
- Customer table ranked by lifetime spend, with risk tabs and pagination; all filters live in the URL

**Retention workflow**
- Flag a high-risk customer (assignee, Call / Email / Offer / Escalate, notes)
- One open action per customer, enforced with a single `MERGE`; duplicates return `409 already flagged: <id>`
- Action Board with KPI cards, status filters, 25-per-page list and forward-only status changes guarded against stale clicks
- Escalation pipeline: dynamic table → Snowflake alert → notifications shown as global toasts

**AI assistant (Cortex Agent)**
- Chat drawer opened from the header or **Cmd+K / Ctrl+K**, one agent thread per conversation, kept across page navigation and reloads, with "New conversation"
- Streaming answers in phases: thinking → live status steps → shimmer → streamed text
- Agent tables and Vega-Lite charts rendered inline in the app's own chart style
- Contextual entry points that pre-fill the question: *Ask about this customer*, *Explain this segment*, *Why?* on the churn-rate KPI, *Suggest next step* on actions, and *Ask ChurnGuard* on escalation toasts
- Page-aware suggested prompts

**Human-in-the-loop approvals**
- Agent Suggested tab listing pending proposals (customer, risk, spend, action, rule and reason) with a pending-count badge
- Approve, Dismiss and Approve All; duplicates are dismissed with the reason recorded
- Toast on page load when proposals are waiting

**Integration**
- MCP server at `/api/mcp` with four tools, authenticated by the Snowflake ingress

## Screenshots

| Risk dashboard | Agent Suggested approvals |
| --- | --- |
| ![Risk dashboard](docs/screenshots/01-dashboard-light.png) | ![Agent Suggested tab](docs/screenshots/07-agent-suggested.png) |
| **Chat drawer with inline chart** | **Staged proposals card** |
| ![Agent answer with chart](docs/screenshots/10-chat-chart.png) | ![Proposals staged](docs/screenshots/11-chat-staged.png) |
| **Action Board** | **Escalation toast** |
| ![Action Board](docs/screenshots/06-action-board.png) | ![Escalation toast](docs/screenshots/12-escalation-toast.png) |

The full set (dark mode, segments, customer table, flag form, streaming phases, mobile) is listed in [`docs/screenshots/README.md`](docs/screenshots/README.md).

## Technology stack

| Layer | Technology |
| --- | --- |
| Hosting | Snowflake App Runtime (serverless compute, `app.yml` v2 manifest) |
| Web app | Next.js 16 (App Router, route handlers), React 19, TypeScript |
| UI | Tailwind CSS v4, Radix UI primitives, lucide-react icons, Recharts, TanStack Query |
| Data access | `@snowflake/sar-sdk` (SQL with bind parameters, REST `fetch` for the agent) |
| Data | Snowflake tables, a view, a dynamic table, an alert, a task and a stored procedure |
| AI | Snowflake Cortex Agents, Cortex Analyst over a semantic view, `data_to_chart` |
| Agent integration | Model Context Protocol (`@modelcontextprotocol/sdk`, Streamable HTTP) with `zod` schemas |
| Testing | Vitest (unit and route tests), live API and workflow scripts |
| Tooling | Snowflake CLI (`snow app deploy`), Cortex Code (agent authoring and development) |

## System architecture

```mermaid
flowchart LR
  user["Retention team<br/>(browser)"]
  ext["External AI agent<br/>(e.g. Cortex Code CLI)"]

  subgraph sar["Snowflake App Runtime: CHURNGUARD service"]
    ingress["Snowflake ingress<br/>(authentication)"]
    ui["Next.js UI<br/>dashboard · Action Board · chat drawer"]
    api["API routes<br/>/api/summary · segments · trends · customers<br/>/api/actions · proposals · notifications"]
    agentApi["/api/agent<br/>SSE proxy"]
    mcp["/api/mcp<br/>MCP server"]
  end

  subgraph sf["Snowflake: SFQUICKSTART_CHURNGUARD.PUBLIC"]
    data[("CHURN_METRICS<br/>CHURN_TRENDS")]
    work[("ACTIONS<br/>NOTIFICATIONS<br/>PROPOSED_ACTIONS")]
    agent["CHURNGUARD_AGENT<br/>(Cortex Agent)"]
    sv["CHURNGUARD_SV<br/>(semantic view)"]
    proc["STAGE_RETENTION_PROPOSALS<br/>(procedure)"]
  end

  user --> ingress
  ext --> ingress
  ingress --> ui
  ingress --> mcp
  ui --> api
  ui --> agentApi
  api -- "SQL, bound parameters" --> data
  api --> work
  mcp -- "same SQL helpers" --> data
  mcp --> work
  agentApi -- "agent:run REST, streaming" --> agent
  agent -- "Cortex Analyst" --> sv
  sv --> data
  agent -- "stage_retention_actions" --> proc
  proc -- "pending rows only" --> work
```

Every query runs with owner's rights as `SFQUICKSTART_CHURNGUARD_ROLE`, the service's owner role. That role owns the agent, semantic view, procedure and tables and holds `SNOWFLAKE.CORTEX_USER`, so the app runs the agent without ACCOUNTADMIN or secondary roles. The code contains no credentials: App Runtime supplies the service identity and token.

## Database architecture and workflow

| Object | Type | Purpose |
| --- | --- | --- |
| `CHURN_METRICS` | Table | One row per customer: demographics, orders, spend, returns, `CHURN_RISK` (High/Medium/Low) |
| `CHURN_TRENDS` | Table | Monthly active and churning customers (2002) |
| `ACTIONS` | Table | Retention actions: owner, type, status, notes, created by |
| `ACTION_SUMMARY` | Dynamic table (1 min lag) | Action counts by status and open escalations |
| `ESCALATION_ALERT` | Alert (every minute) | Writes a notification when open escalations exist |
| `NOTIFICATIONS` | Table | Alerts shown as toasts in the app |
| `RETENTION_PLAYBOOK` | Table | Rules mapping risk profiles to recommended actions |
| `CUSTOMER_RECOMMENDATIONS` | View | Each customer's recommended action, rule, reason and whether an action is already open |
| `PROPOSED_ACTIONS` | Table | Agent proposals: `pending` → `approved` / `dismissed`, with `STATUS_REASON` |
| `STAGE_RETENTION_PROPOSALS` | Procedure | Inserts playbook-based `pending` proposals for customers without an open action |
| `AGENT_SUGGESTION_TASK` | Task | Scheduled staging of proposals |

```mermaid
flowchart LR
  metrics[("CHURN_METRICS")] --> rec["CUSTOMER_RECOMMENDATIONS (view)"]
  playbook[("RETENTION_PLAYBOOK")] --> rec
  actions[("ACTIONS")] --> rec
  rec --> proc["STAGE_RETENTION_PROPOSALS"]
  task["AGENT_SUGGESTION_TASK"] --> proc
  agentTool["Agent tool: stage_retention_actions"] --> proc
  proc --> proposed[("PROPOSED_ACTIONS<br/>pending")]
  proposed -- "person approves<br/>POST /api/actions" --> actions
  flag["Manual flag / MCP flag_customer"] --> actions
  actions --> summary["ACTION_SUMMARY (dynamic table)"]
  summary --> alert["ESCALATION_ALERT"]
  alert --> notif[("NOTIFICATIONS")]
  notif --> toast["App toast"]
```

Design rules applied throughout:
- Every user-supplied value is a `?` bind parameter, and pivot dimensions come from a fixed allow-list, so no request value is ever concatenated into SQL.
- Snowflake does not enforce `CHECK` constraints, so action types and statuses are validated in the API.
- Status updates use compare-and-set (`... WHERE ACTION_ID = ? AND STATUS = ?`), so a stale click returns 409 instead of overwriting.
- Timestamps are returned as ISO 8601 with offset; `NUMBER` values arrive as strings and are formatted in one place.

## Cortex AI agent

`CHURNGUARD_AGENT` (display name "ChurnGuard", model `auto`) has three tools:

| Tool | Type | Purpose |
| --- | --- | --- |
| `churn_analytics` | Cortex Analyst | Natural-language questions over `CHURNGUARD_SV` |
| `data_to_chart` | Built-in | Vega-Lite charts from query results |
| `stage_retention_actions` | Custom (procedure) | Calls `STAGE_RETENTION_PROPOSALS(max_proposals)`; writes `pending` proposals only |

The agent is instructed to recommend only the playbook's action for a customer, cite the rule and reason, skip customers with an open action, and stage at most five proposals per turn. Its definition is versioned in [`churnguard/snowflake-objects/agents/CHURNGUARD_AGENT.yaml`](churnguard/snowflake-objects/agents/CHURNGUARD_AGENT.yaml).

```mermaid
sequenceDiagram
  participant B as Browser (chat drawer)
  participant R as /api/agent
  participant A as CHURNGUARD_AGENT
  B->>R: POST {message, threadId?, parentMessageId?}
  alt first message
    R->>A: POST /api/v2/cortex/threads
    A-->>R: thread_id
  end
  R->>A: POST .../agents/CHURNGUARD_AGENT:run (stream: true)
  loop server-sent events
    A-->>R: status, tool_use, text.delta, table, chart, metadata
    R-->>B: filtered events (no thinking, tool inputs or raw errors)
  end
  Note over B: last assistant message_id becomes the next parent_message_id
```

The proxy forwards only what the UI needs. Thinking tokens, tool inputs and raw Snowflake error text are dropped, a `stage_retention_actions` result becomes a `staged` count card, and errors reach the browser as a code and a plain message.

## Semantic view and verified queries

`CHURNGUARD_SV` ([YAML](churnguard/snowflake-objects/semantic-views/CHURNGUARD_SV.yaml)) models five tables: `CHURN_METRICS`, `CHURN_TRENDS`, `CUSTOMER_RECOMMENDATIONS`, `ACTION_SUMMARY` and `NOTIFICATIONS`. It defines a relationship from recommendations to customers, plus synonyms and descriptions so business language ("at-risk", "spend", "open action") maps to the right columns.

Verified queries, also used as onboarding questions:

| Name | Question |
| --- | --- |
| `top_high_risk_customers_by_spend` | Who are the top high-risk customers by spend? |
| `churn_risk_by_credit_rating` | What is the churn risk breakdown by credit rating? |
| `monthly_churn_trend` | Show the monthly churn trend |
| `high_risk_customers_without_open_action` | Which high-risk customers have no open retention action? |

## Human-in-the-loop approval

The agent never creates retention actions. It can only add `pending` rows to `PROPOSED_ACTIONS`, and a person turns a proposal into an action.

```mermaid
stateDiagram-v2
  [*] --> pending: agent or scheduled task stages
  pending --> approved: Approve → POST /api/actions returns 201
  pending --> dismissed: Approve → 409 "already flagged" (reason recorded)
  pending --> dismissed: Dismiss
  approved --> [*]
  dismissed --> [*]
```

- **Approve** calls `POST /api/actions`, the same endpoint and one-open-action rule as a manual flag, assigned to "Retention team". It then sets the proposal to `approved`.
- If the customer already has an open action, the API answers `409 already flagged: <action_id>`. The proposal is then set to `dismissed` with that message as `STATUS_REASON`, instead of failing.
- **Approve All** processes proposals one at a time and reports how many were approved, skipped as duplicates, or failed.
- Decisions apply only while a proposal is still `pending` (`WHERE PROPOSAL_ID = ? AND STATUS = 'pending'`), so a second decision returns 409.
- The Action Board, KPI cards and tab badge refresh after each decision.

## MCP server

`/api/mcp` exposes ChurnGuard to MCP clients. It uses Streamable HTTP in stateless mode with JSON responses; `GET` and `DELETE` return 405. Authentication is the Snowflake ingress, the same as every other route, so there are no API keys. An unauthenticated request is redirected to Snowflake sign-in.

| Tool | Description |
| --- | --- |
| `flag_customer` | Creates a retention action through the same rule as `POST /api/actions`. If the customer already has an open action, returns the tool error `already flagged: <action_id>` instead of creating a duplicate. |
| `list_actions` | Lists actions, optionally by status, open first, up to 200 rows, with a `truncated` flag |
| `get_customer_risk` | One customer's risk, spend, returns and playbook recommendation, and whether an action is open |
| `get_churn_summary` | Portfolio KPIs, action counts by status, open escalations and pending proposals |

Tool arguments are validated with `zod` and passed as bind parameters. Failures come back as tool errors (`isError: true`) rather than HTTP 500s, and each request logs one line (`[mcp] method= tool= status= ms=`).

Connect the Cortex Code CLI (your Snowflake connection supplies the token):

```powershell
cortex mcp add churnguard https://<your-app-host>/api/mcp --type http --snowflake-connection quickstart
```

## Reproduce it (Windows PowerShell)

### Prerequisites

- A Snowflake account with Snowflake App Runtime and Cortex AI enabled, and ACCOUNTADMIN for the one-time setup scripts
- [Snowflake CLI](https://docs.snowflake.com/developer-guide/snowflake-cli/installation/installation) 3.26 or later
- [Node.js](https://nodejs.org/) 20 or later, npm, and Git
- Optional: [Cortex Code](https://docs.snowflake.com/en/user-guide/cortex-code/cortex-code) for agent authoring

### 1. Clone and configure the connection

```powershell
git clone https://github.com/<your-github-user>/<this-repo>.git
Set-Location <this-repo>

# Create a Snowflake CLI connection named "quickstart" (prompts for account, user and auth method)
snow connection add --connection-name quickstart
snow connection test --connection quickstart
```

Credentials live only in your local Snowflake CLI configuration (`%USERPROFILE%\.snowflake\`), never in this repository.

### 2. Create the Snowflake objects

Run as ACCOUNTADMIN, in order:

```powershell
snow sql -f scripts/setup.sql --connection quickstart               # database, warehouse, sample data
snow sql -f scripts/grants.sql --connection quickstart              # SFQUICKSTART_CHURNGUARD_ROLE
snow sql -f scripts/setup-data.sql --connection quickstart          # CHURN_METRICS, CHURN_TRENDS
snow sql -f scripts/iteration-2-setup.sql --connection quickstart   # ACTIONS, ACTION_SUMMARY, NOTIFICATIONS, alert
snow sql -f scripts/iteration-3-setup.sql --connection quickstart   # playbook, recommendations, proposals, procedure, task
```

Then make the app role the connection's default. `snow app deploy` uses the connection's default role and warehouse:

```powershell
snow connection set-default quickstart
# In %USERPROFILE%\.snowflake\config.toml (or connections.toml), under [connections.quickstart]:
#   role = "SFQUICKSTART_CHURNGUARD_ROLE"
#   warehouse = "SFQUICKSTART_CHURNGUARD_WH"
```

### 3. Create the semantic view and agent

Follow [`churnguard/snowflake-objects/README.md`](churnguard/snowflake-objects/README.md): run `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_YAML` with `CHURNGUARD_SV.yaml`, then `CREATE AGENT ... FROM SPECIFICATION` with `CHURNGUARD_AGENT.yaml`, as `SFQUICKSTART_CHURNGUARD_ROLE`.

### 4. Run locally

```powershell
Set-Location churnguard
npm ci
npm run dev
```

In development, `lib/snowflake.ts` loads the `quickstart` connection by name, which also works on Windows where the default-connection lookup can fail. A browser-SSO connection can't call Snowflake REST APIs, so locally the agent runs through `SNOWFLAKE.CORTEX.DATA_AGENT_RUN` (complete answers, no streaming). The deployed app streams.

### 5. Test and build

```powershell
npm test          # 100 unit tests
npm run build     # type-check and production build
```

Stop `npm run dev` before `npm run build`; both write to `.next`.

### 6. Deploy

```powershell
snow app deploy --connection quickstart --verbose
```

`app.yml` deploys the `CHURNGUARD` application service to `SFQUICKSTART_CHURNGUARD.PUBLIC` on serverless compute (`auto_suspend_secs: 3600`, `health_check: /status`). Development-only folders (`snowflake-objects`, `__tests__`, `scripts`) are excluded from the bundle. The command prints the app URL; grant other users access with `GRANT USAGE ON APPLICATION SERVICE ... TO ROLE ...`.

### Cleanup

`scripts/cleanup.sql` drops **every** object above, including the app and any recorded actions. Run it only when you are finished:

```powershell
snow sql -f scripts/cleanup.sql --connection quickstart
```

## Testing

Results from the final verification run:

| Suite | Result |
| --- | --- |
| Unit and route tests (Vitest) | **100 passed** across 12 files: SSE parsing and filtering, the chat stream reducer, agent route, proposals API, the approval rule, MCP tools, actions API, formatting, and Snowflake connection setup |
| Type check (`tsc --noEmit`) | Passed |
| Production build (`next build`) | Passed, 13 API routes |
| Agent without ACCOUNTADMIN | Passed: with secondary roles disabled, `SFQUICKSTART_CHURNGUARD_ROLE` ran the agent and answered correctly (17,629 high-risk customers) |
| Deployed agent streaming | Passed: live status steps, streamed answer, inline chart, follow-up on the same thread, staged-proposal card |
| Approval workflow (live data) | Passed: approve → action created and proposal approved; duplicate → 409 → proposal dismissed with reason; dismiss; second decision → 409; invalid status → 400; board and badge refreshed |
| Escalation pipeline | Passed: approved Escalate → `ESCALATION_ALERT` → notification toast → "Ask ChurnGuard" pre-filled the question |
| Deployed MCP | Passed: all four tools returned live data; duplicate `flag_customer` returned `already flagged: <id>`; `GET` returned 405; unauthenticated request redirected to sign-in |

Unit tests mock the Snowflake SDK, so they run offline:

```powershell
Set-Location churnguard; npm test
```

## Known limitations

- **Access requires Snowflake sign-in.** The live app is private to the hosting account by design, so reviewers without access need the screenshots.
- **No streaming in local development** when the CLI connection uses browser SSO; the local fallback returns complete answers and does not share a thread between turns.
- **Concurrent duplicate flags.** Two flags for the same customer at the same instant can both succeed, because Snowflake `MERGE` does not lock against a concurrent `MERGE` and standard tables don't enforce unique keys.
- **Approval is two requests.** If the browser closes between creating the action and marking the proposal, the proposal stays pending. Approving it again dismisses it as a duplicate.
- **Chart coverage.** Bar, line, area, point and bar+line on two axes render as charts; other Vega-Lite forms fall back to a data table.
- **Status steps are the agent's own messages**, and some are technical (for example a query ID).
- **Sample data.** Figures come from the TPC-DS sample dataset (2002), not real customers.

## Future improvements

- Enforce one open action per customer with a hybrid table unique key or a serialized task, removing the concurrent-flag race
- Make approval atomic in a stored procedure (create the action and decide the proposal in one transaction)
- Caller's rights and row access policies so each user sees only their assigned customers
- Feedback on agent answers, plus evaluation of the semantic view's verified queries in CI
- A full Vega-Lite renderer for less common chart types
- End-to-end browser tests (Playwright) for the chat drawer and approval flow
- Outcome tracking: measure whether resolved actions reduced churn

## Repository layout

```
.
├── README.md                      # this file
├── LICENSE                        # Apache 2.0 (from the original quickstart)
├── AGENTS.md                      # Cortex Code conventions for this workspace
├── churnguard/                    # the application
│   ├── app/                       # Next.js pages and API routes (actions, agent, mcp, proposals, ...)
│   ├── components/                # dashboard, Action Board, chat drawer, Agent Suggested tab
│   ├── lib/                       # SQL, validation, agent stream handling, approval rule
│   ├── __tests__/                 # Vitest unit and route tests
│   ├── snowflake-objects/         # semantic view and agent definitions (not deployed)
│   ├── app.yml                    # Snowflake App Runtime manifest
│   └── README.md                  # app-level developer notes
├── scripts/                       # Snowflake setup, grants, data, per-iteration setup, cleanup
├── prompts/                       # the quickstart's Cortex Code prompts
├── tests/e2e/                     # upstream maintainers' end-to-end harness
└── docs/
    ├── screenshots/               # application screenshots (see its README)
    └── ORIGINAL_QUICKSTART_README.md
```

## Attribution

- **Snowflake Labs quickstart:** this project started from [sfguide-build-full-stack-apps-with-snowflake-app-runtime](https://github.com/Snowflake-Labs/sfguide-build-full-stack-apps-with-snowflake-app-runtime) and its guide [Build Full-Stack Apps with Snowflake App Runtime](https://www.snowflake.com/en/developers/guides/build-full-stack-apps-with-snowflake-app-runtime/), © Snowflake Inc., Apache License 2.0. The setup scripts (`scripts/`), prompts (`prompts/`), `AGENTS.md`, the end-to-end harness (`tests/e2e/`) and the app scaffold come from that repository. The original README is preserved in [`docs/ORIGINAL_QUICKSTART_README.md`](docs/ORIGINAL_QUICKSTART_README.md).
- **Cortex Code:** the application was built with [Snowflake Cortex Code](https://docs.snowflake.com/en/user-guide/cortex-code/cortex-code), following the quickstart's prompt-driven iterations. The fourth iteration adds the streaming chat drawer, contextual prompts, the Agent Suggested approval flow and the MCP server.
- **Data:** TPC-DS sample data from `SNOWFLAKE_SAMPLE_DATA`.
- The `APP_ORIGIN` variable in `app.yml` is the quickstart's anonymous usage marker; delete it to opt out.

## License

Licensed under the [Apache License 2.0](LICENSE). Original quickstart material is © Snowflake Inc.; modifications and additions are by the repository owner under the same license.
