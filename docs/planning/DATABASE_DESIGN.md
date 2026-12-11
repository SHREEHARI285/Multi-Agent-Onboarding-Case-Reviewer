# Database design

**Status:** Proposal pending user review.

Use a local SQLite file with foreign keys enabled for each connection. Seed stable case IDs and keep fixture data immutable after seeding. Use UTC timestamps and event IDs for stable timeline ordering. Tests can use a separate temporary database.

## Proposed schema

| Table | Columns and constraints |
| --- | --- |
| `cases` | `id TEXT PRIMARY KEY`, `fixture_json TEXT NOT NULL` holding the validated synthetic case contract. |
| `review_runs` | `id TEXT PRIMARY KEY`, `case_id TEXT NOT NULL REFERENCES cases(id)`, `mode TEXT NOT NULL`, `status TEXT NOT NULL`, `recommendation_json TEXT`, `failure_code TEXT`, `created_at TEXT NOT NULL`, `finished_at TEXT`. |
| `agent_attempts` | `run_id TEXT NOT NULL REFERENCES review_runs(id)`, `agent TEXT NOT NULL`, `attempt_no INTEGER NOT NULL`, `status TEXT NOT NULL`, `output_json TEXT`, `error_code TEXT`, `started_at TEXT NOT NULL`, `finished_at TEXT`. Composite primary key on run, agent, and attempt number. |
| `dispositions` | `run_id TEXT PRIMARY KEY REFERENCES review_runs(id)`, `outcome TEXT NOT NULL`, `actor_type TEXT NOT NULL`, `actor_id TEXT NOT NULL`, `rationale TEXT NOT NULL`, `created_at TEXT NOT NULL`. |
| `audit_events` | `id INTEGER PRIMARY KEY`, `run_id TEXT NOT NULL REFERENCES review_runs(id)`, `event_type TEXT NOT NULL`, `actor_id TEXT NOT NULL`, `details_json TEXT NOT NULL`, `created_at TEXT NOT NULL`. |

Use checks for the contract enums, attempts 1–2, and attempt statuses `running`, `succeeded`, and `failed`. Validate structured JSON with the shared schemas. Add an index on case ID and run creation time and one on run ID and audit event ID. The partial unique index below guards active runs.

```sql
CREATE UNIQUE INDEX one_active_run_per_case
  ON review_runs(case_id)
  WHERE status IN ('running', 'awaiting_review');
```

Allow starts for cases with no run or whose latest run failed. Check the latest status and insert the run and its audit event in one write transaction. Resolve ordering ties by reading runs in insertion order when creation timestamps match. Keep attempt updates and their audit events in short transactions, with no transaction held across a provider call.

Persist a recommendation and routing outcome together. Persist a final status, disposition, and decision event in one transaction. A human decision updates only a run in `awaiting_review`, and the disposition primary key enforces at most one recorded decision per run. Set `finished_at` only for terminal runs. Query successful attempts for specialist reports, preserving failed attempt rows and audit entries for inspection.

The database keeps core relationships and concurrency rules in relational tables while storing variable report payloads as validated JSON. This avoids report-specific migrations in the assessment. The local audit history is application-managed and carries no tamper-evidence guarantee.
