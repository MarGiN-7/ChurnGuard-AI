# Screenshots

The live app requires Snowflake sign-in, so these screenshots are how most readers will see ChurnGuard. Capture them from the deployed app (or `npm run dev`) at a 1280×900 viewport. Light mode is the default; add the dark variants listed. Save them as PNG with the exact file names below. The root README's Screenshots section embeds 01, 06, 07, 10, 11 and 12, so those six must exist before publishing or the images will show as broken.

| # | File name | Page / state | What it should show |
| --- | --- | --- | --- |
| 1 | `01-dashboard-light.png` | `/` | Revenue-at-risk hero with the risk-mix bar and the three KPI cards, including the **Why?** button on Churn rate |
| 2 | `02-dashboard-dark.png` | `/` in dark mode | Same view in the dark theme |
| 3 | `03-segments-and-trend.png` | `/` scrolled to the segment chart | Segment share bars with the sparkle **Explain this segment** buttons, and the active vs. churning trend chart |
| 4 | `04-customer-table.png` | `/?risk=High` | Customers to prioritize, with the sparkle and flag icon buttons in the action column |
| 5 | `05-flag-sheet.png` | Flag icon on a high-risk row | The Flag for retention slide-over (assignee, action type, notes) |
| 6 | `06-action-board.png` | `/actions` | KPI cards, status filters and the action table with status pills |
| 7 | `07-agent-suggested.png` | `/actions?tab=suggested` | Proposal cards (customer, risk, action, rule reason), **Approve all** and the pending-count badge |
| 8 | `08-chat-empty.png` | Press Ctrl+K on `/` | Empty drawer with page-aware suggested prompts |
| 9 | `09-chat-streaming.png` | Ask "Chart the monthly churn trend." | Mid-answer: live status steps and the shimmer |
| 10 | `10-chat-chart.png` | Same question, finished | Streamed answer with the inline bar + line chart |
| 11 | `11-chat-staged.png` | Ask "Stage retention actions for the highest-value at-risk customers." | The **N proposals staged** card with its Review link |
| 12 | `12-escalation-toast.png` | Any page with an open Escalate action | The escalation toast with its **Ask ChurnGuard** button |
| 13 | `13-mobile.png` | `/` at 390×844 | Responsive layout |

Optional:
- `14-mcp-cortex-code.png`: the Cortex Code CLI calling `get_churn_summary` through `cortex mcp add churnguard ...`

## Before you save

- Crop or blur anything that identifies the Snowflake account beyond the app itself: the browser address bar, account locator, user name and menus, email addresses, and the Snowsight sidebar.
- Customer keys and figures are TPC-DS sample data and are safe to show.
- Keep each file under about 1 MB (PNG, or an optimized PNG export).

## Capturing them

From `churnguard/`, `scripts/screenshot.py` takes desktop and mobile shots in light and dark mode against any URL:

```powershell
uv run --with playwright python scripts/screenshot.py http://localhost:3000/
```

It saves to a temporary folder and prints each path; copy the ones you want here and rename them. Interactive states (drawer open, streaming, toasts) need to be captured manually.

`*.png` is git-ignored across the repository except in this folder (see the root `.gitignore`).
