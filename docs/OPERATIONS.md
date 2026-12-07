# ChurnGuard - Operations Guide
## Resume automation before a demonstration
```powershell
snow sql --connection quickstart -q "ALTER DYNAMIC TABLE SFQUICKSTART_CHURNGUARD.PUBLIC.ACTION_SUMMARY RESUME;"
snow sql --connection quickstart -q "ALTER ALERT SFQUICKSTART_CHURNGUARD.PUBLIC.ESCALATION_ALERT RESUME;"
snow sql --connection quickstart -q "ALTER TASK SFQUICKSTART_CHURNGUARD.PUBLIC.AGENT_SUGGESTION_TASK RESUME;"
```
## Suspend automation after a demonstration
```powershell
snow sql --connection quickstart -q "ALTER ALERT SFQUICKSTART_CHURNGUARD.PUBLIC.ESCALATION_ALERT SUSPEND;"
snow sql --connection quickstart -q "ALTER DYNAMIC TABLE SFQUICKSTART_CHURNGUARD.PUBLIC.ACTION_SUMMARY SUSPEND;"
snow sql --connection quickstart -q "ALTER TASK SFQUICKSTART_CHURNGUARD.PUBLIC.AGENT_SUGGESTION_TASK SUSPEND;"
```
## Verify resource status
```powershell
snow sql --connection quickstart -q "SHOW ALERTS IN SCHEMA SFQUICKSTART_CHURNGUARD.PUBLIC;"
snow sql --connection quickstart -q "SHOW DYNAMIC TABLES IN SCHEMA SFQUICKSTART_CHURNGUARD.PUBLIC;"
snow sql --connection quickstart -q "SHOW TASKS IN SCHEMA SFQUICKSTART_CHURNGUARD.PUBLIC;"
```
## Trigger fresh recommendations on demand
```powershell
snow sql --connection quickstart -q "EXECUTE TASK SFQUICKSTART_CHURNGUARD.PUBLIC.AGENT_SUGGESTION_TASK;"
```
## Important precautions
- Verify the quickstart connection before executing commands.
- Resume automation before demonstrating escalation alerts.
- Suspend automation after demonstrations to reduce costs.
- Suspended dynamic tables may provide stale information.
- Suspension reduces costs but does not guarantee zero charges.
- Never run scripts/cleanup.sql if preserving the live application.
- Never store passwords, OAuth tokens or credentials in GitHub.
- The deployed app does not require the laptop or Cortex Code to remain running.
