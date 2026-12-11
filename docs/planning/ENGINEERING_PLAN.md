# Engineering plan

**Status:** Proposal pending user review. The current deliverable is planning only.

## Workspace and environment

The workspace began on a clean `main` branch tracking `origin/main`, with a placeholder `readme.md` as its only project file. The Windows PowerShell environment has Node.js 24.19.0, npm 11.17.0, and Git 2.55.0.windows.3. A local import of `node:sqlite` succeeded. Dependency installation and registry access were outside this planning pass.

## Functional requirements

1. List seeded synthetic cases and show applicant claims, structured document facts, and review status.
2. Start a review in either required autonomy mode and show each agent's outcome, scope, and supporting evidence.
3. Produce an explainable recommendation to approve, request information, or escalate.
4. Route cases through the selected autonomy policy. Let a reviewer record a disposition and rationale when human review is required.
5. Show the timeline of attempts, policy routing, failures, and decisions. Allow an explicit restart after a technical failure while preserving prior runs.

## Proposed 60-minute implementation

| Minutes | Deliverable |
| --- | --- |
| 0–10 | Scaffold a single npm project with client and server directories. Create the schema and four fixtures covering clean, missing document, identity mismatch, and risk cases. |
| 10–28 | Build the typed contracts, deterministic agents, supervisor, and persistence. Exercise one clean and one exception run through the backend. |
| 28–40 | Wire the case, run, and decision routes. Add conditional state updates and audit queries. |
| 40–51 | Build a responsive case queue, case detail, findings timeline, and review form. |
| 51–60 | Run targeted Vitest and Supertest checks, type-check and build, then smoke-test both modes in the UI. |

The timebox assumes the proposed dependencies install successfully. Keep styling and fixtures minimal to protect the workflow and audit checks.

## Acceptance criteria and proposed verification

| Criterion | Verification |
| --- | --- |
| A clean case in human approval mode awaits a reviewer, with a recommendation and evidence visible. | API integration test and UI smoke test |
| A clean case in exception-only mode records an automatic simulated approval and an audit event identifying the supervisor. | API integration test |
| Missing documents, conflicting identity facts, and risk flags route to human review in exception-only mode. | Table-driven agent and supervisor tests |
| A reviewer can record a disposition with a rationale. A duplicate or out-of-state submission returns 409 and leaves one disposition. | Supertest with a temporary SQLite database |
| Retryable failures recover within two attempts or terminate with an audited failure. Invalid outputs and a run deadline terminate explicitly. | Supervisor tests with injected mock failures |
| A repeat start cannot create a second active run. A failed run can be restarted, with its audit trail intact. | API integration tests |
| All findings cite fixture fields, and evidence, results, and decisions can be traced to a run after refresh. | Agent contract tests and UI smoke test |
| The client and server type-check and build. The assessment runs locally with synthetic data and no provider keys. | Type-check, build, and local smoke test |

## Known limitations and proposed production path

The mock demonstrates rule execution and hand-offs using structured fixture facts. It cannot establish identity or financial risk. The local demo assumes a single process, immutable seed data, and a simulated reviewer. It does not exercise file ingestion, OCR, real model quality, multi-instance recovery, or live onboarding.

Before considering any deployment with real data, validate the rules and decision authority with the responsible banking and compliance teams. Add authenticated role-based access, data minimization and retention controls, protected audit storage, and a durable workflow runner with recovery and monitoring. Evaluate errors and disparate impact on approved datasets under controlled access. Begin with supervised shadow runs and require explicit governance approval before enabling automated decisions or connecting an onboarding action.
