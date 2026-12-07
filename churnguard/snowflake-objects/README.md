# Snowflake objects for ChurnGuard

Source definitions for the Cortex objects ChurnGuard depends on, kept here so the project can be
recreated from version control. They are **not** part of the app bundle (`snowflake-objects` is in
`app.yml` → `ignore`).

| File | Object | Created with |
| --- | --- | --- |
| `semantic-views/CHURNGUARD_SV.yaml` | `SFQUICKSTART_CHURNGUARD.PUBLIC.CHURNGUARD_SV` | `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_YAML` |
| `agents/CHURNGUARD_AGENT.yaml` | `SFQUICKSTART_CHURNGUARD.PUBLIC.CHURNGUARD_AGENT` | `CREATE AGENT ... FROM SPECIFICATION` (or `cortex agent-studio agent-deploy`) |

The tables, `CUSTOMER_RECOMMENDATIONS` view, `RETENTION_PLAYBOOK`, `PROPOSED_ACTIONS`, the
`STAGE_RETENTION_PROPOSALS` procedure, the `ACTION_SUMMARY` dynamic table and `ESCALATION_ALERT`
come from the quickstart's setup scripts in `../../scripts/`.

## Recreate

Run as `SFQUICKSTART_CHURNGUARD_ROLE` (it needs `SNOWFLAKE.CORTEX_USER`):

```sql
USE ROLE SFQUICKSTART_CHURNGUARD_ROLE;

-- 1. Semantic view: paste the YAML between the $$ markers. Pass TRUE as a third argument first to validate only.
CALL SYSTEM$CREATE_SEMANTIC_VIEW_FROM_YAML('SFQUICKSTART_CHURNGUARD.PUBLIC', $$ <contents of CHURNGUARD_SV.yaml> $$);

-- 2. Agent
CREATE OR REPLACE AGENT SFQUICKSTART_CHURNGUARD.PUBLIC.CHURNGUARD_AGENT
  PROFILE = '{"display_name": "ChurnGuard"}'
  FROM SPECIFICATION $$ <contents of CHURNGUARD_AGENT.yaml> $$;
```

## Behavior worth knowing

- The agent never writes retention actions. Its only write tool, `stage_retention_actions`, calls
  `STAGE_RETENTION_PROPOSALS(max_proposals)`, which inserts `pending` rows into `PROPOSED_ACTIONS`.
  People approve them on the app's **Agent Suggested** tab, which creates the action through
  `POST /api/actions`.
- The app calls the agent with owner's rights as `SFQUICKSTART_CHURNGUARD_ROLE`; no secondary roles
  are needed.
