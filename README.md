# BankGuard AI

BankGuard AI is a local assessment project for reviewing fictional retail and small-business onboarding cases. Four specialized agents produce an evidence-linked recommendation. A supervisor routes the result according to the selected autonomy mode and records each attempt, workflow transition, and reviewer decision.

**Scope:** Synthetic cases, deterministic mock AI, and simulated outcomes. Use fictional data in every field.

## Implemented features

- React dashboard with API-derived counts, case search and filtering, fictional case creation, and document metadata inspection.
- Review workspace with two autonomy modes, four agent traces, evidence references, risk and recommendation summaries, and a human review form.
- Persisted review history and audit trail, plus clipboard summaries and JSON export.
- SQLite schema and repeatable seed command, request and agent validation, bounded retries, startup recovery, and automated tests.

## Technology stack and architecture

| Layer | Implementation |
| --- | --- |
| Frontend | React 19, Vite 8, strict TypeScript, Lucide React, CSS, native Fetch API |
| Backend | Node.js 24, Express 5, strict TypeScript, Zod, Helmet |
| Persistence | Built-in `node:sqlite`, prepared statements, transactions, foreign keys, partial unique indexes |
| Agent runtime | TypeScript supervisor and a deterministic mock behind an injectable `AIProvider` |
| Verification | Vitest, Supertest, TypeScript checks, Vite production build |

```mermaid
flowchart LR
    Reviewer[Demo reviewer] --> UI[React dashboard and review workspace]
    UI -->|Same-origin API| API[Express API]
    API --> Supervisor[TypeScript supervisor]
    Supervisor --> Documents[Document Completeness]
    Documents -->|Validated checklist findings| Identity[Identity Consistency]
    Identity -->|Validated comparison findings| Risk[Risk Indicator]
    Risk -->|All validated specialist reports| Recommendation[Recommendation]
    Documents -.-> Mock[Deterministic AI provider]
    Identity -.-> Mock
    Risk -.-> Mock
    Recommendation -.-> Mock
    Recommendation -->|Advisory result| Supervisor
    API --> Repos[Repositories]
    Supervisor --> Repos
    Repos --> DB[(SQLite)]
```

The supervisor invokes all agents and controls their hand-offs. The arrows between agents describe data dependencies.

## Agents and typed contracts

| Agent | Typed input | Validated output |
| --- | --- | --- |
| Document Completeness | `OnboardingCase` with customer type and structured document records | Required, present, missing and invalid documents, completeness percentage, findings and evidence |
| Identity Consistency | Case and validated completeness report | Matched, mismatched and inconclusive fields with supporting references |
| Risk Indicator | Case, completeness report and identity report | `LOW`, `MEDIUM`, or `HIGH`, risk factors, policy references and evidence |
| Recommendation | All three validated specialist reports | `APPROVE`, `REJECT`, or `MANUAL_REVIEW`, explanation, cited findings, unresolved issues and next steps |

`Agent<N>` maps the agent ID to its own input and output types and declares its goal, capabilities, and execution method. `AgentOutput` is a discriminated union keyed by `agentName`. Outputs carry result status, summary, severity, timestamp, findings and evidence references. Evidence points to a case field or a named field on a specific document. Results such as `ISSUES_FOUND` describe the check, while `SUCCEEDED` describes execution. The frontend imports shared TypeScript types. The backend validates requests and agent hand-offs with Zod and checks evidence attribution and recommendation consistency. [Contracts](backend/src/schemas/contracts.ts) · [Agent interface](backend/src/agents/agent.interface.ts)

The mock evaluates structured input. Its capabilities are limited to reading that input and invoking the provider interface. It has no credentials, external tools, or banking action adapter.

## Workflow orchestration

1. The API validates the case and creates a run in a transaction.
2. The supervisor executes the four agents in order. It validates and persists each successful report before handing its relevant fields to the next agent.
3. The supervisor checks the recommendation against the specialist reports and source evidence, then persists the recommendation, routing outcome, and audit events.
4. In a pending human state, a reviewer can approve, reject, or return the case for review. Approval or rejection records the final outcome independently of the original recommendation.

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> RUNNING
    PENDING --> FAILED: Interruption recovery
    RUNNING --> AWAITING_HUMAN_APPROVAL: Mandatory mode
    RUNNING --> AWAITING_EXCEPTION_REVIEW: Exception or agent fallback
    RUNNING --> COMPLETED: Clean simulated approval in exception mode
    RUNNING --> FAILED: Infrastructure failure or interruption
    AWAITING_HUMAN_APPROVAL --> AWAITING_HUMAN_APPROVAL: Return for review
    AWAITING_EXCEPTION_REVIEW --> AWAITING_EXCEPTION_REVIEW: Return for review
    AWAITING_HUMAN_APPROVAL --> COMPLETED: Human approve or reject
    AWAITING_EXCEPTION_REVIEW --> COMPLETED: Human approve or reject
    FAILED --> [*]
    COMPLETED --> [*]
```

### Retry and failure handling

Each agent gets up to two attempts with a one-second attempt timeout and a ten-second automation budget. Only a classified transient provider error or timeout is retried. Permanent errors, invalid outputs, and exhausted attempts preserve completed reports, mark dependent agents skipped, and route a `MANUAL_REVIEW` fallback to a human. Infrastructure errors produce `FAILED` where storage permits. On startup, the process that acquires the listening socket marks interrupted runs and active attempts as failed. Existing human review states remain pending. A new run can be started after a terminal run when no active run remains.

### Autonomy modes

| Mode | Implemented behavior |
| --- | --- |
| `HUMAN_APPROVAL_REQUIRED` | Every recommendation or agent fallback enters `AWAITING_HUMAN_APPROVAL`. A final human decision is required. |
| `HUMAN_REVIEW_ON_EXCEPTION` | A clean, validated `APPROVE` can auto-complete the simulation. Rejection, uncertainty, missing evidence, or agent failure enters `AWAITING_EXCEPTION_REVIEW`. |

## Database schema

| Table | Role and key constraints |
| --- | --- |
| `onboarding_cases` | Case ID and unique reference, customer type, structured profile and synthetic risk flags |
| `case_documents` | Foreign key to case, document type, reference unique within the case, data and verification status |
| `review_runs` | Foreign key to case, mode, workflow status, recommendation, risk, final outcome and timestamps. One active run per case. |
| `agent_executions` | Foreign key to run, agent, attempt, status, input/output JSON and error. Unique run, agent and attempt. |
| `audit_events` | Foreign key to run, ordered event ID, event type, structured details and timestamp |
| `human_decisions` | Foreign key to run, reviewer name, decision, justification and timestamp. One final decision per run. |

[SQLite schema](backend/src/database/schema.sql) · [Seed entry point](backend/src/database/seed.ts)

## Repository layout

```text
frontend/src/          Dashboard, cases, reviews, API client and styles
backend/src/agents/    Agent metadata, interfaces and demo policy
backend/src/ai/        Provider interface and deterministic mock
backend/src/orchestration/
                      Supervisor, workflow states and retry policy
backend/src/database/ SQLite connection, schema, seed and fixtures
backend/src/repositories/
                      Case, review and audit persistence
backend/src/schemas/  Zod and TypeScript contracts
backend/tests/        Isolated agent, API and SQLite persistence tests
docs/planning/        Original design proposals
docs/                 Audit report, decisions, demo guide and AI disclosure
```

## Installation and development

Requires Node.js 24 and npm. Run these commands from the repository root.

```sh
npm ci
npm run seed
npm run dev
```

`npm ci` installs the committed lockfile. `npm install` is also supported. Open the [dashboard](http://127.0.0.1:5173). Vite proxies `/api` to the backend. The seed command is repeatable and preserves existing reviews. If an existing user-created case occupies a seeded reference, seeding reports a conflict.

Copy `.env.example` to root `.env` for overrides.

| Setting | Default and behavior |
| --- | --- |
| `PORT` | `5000` for Express. Vite reads the same value for its API proxy. |
| `BANKGUARD_DB` | `backend/data/bankguard.sqlite`. A configured relative path resolves from the backend workspace. |
| Vite development port | `5173` on loopback. |

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start both workspace development servers. |
| `npm run dev:backend` / `npm run dev:frontend` | Start either server individually. |
| `npm run seed` | Initialize SQLite and add missing fictional fixtures. |
| `npm run test` | Run Vitest backend suites with Supertest and isolated SQLite databases. |
| `npm run typecheck` | Check both TypeScript workspaces. |
| `npm run build` | Type-check the backend and produce the optimized frontend in `frontend/dist`. The backend runs TypeScript directly on Node.js 24. |

## REST API

Success envelopes contain `success`, `requestId`, and `data`. Error envelopes include a safe code and message. `X-Request-Id` correlates responses. Typical errors include 400 for invalid requests, 404 for missing resources, 409 for conflicts, 413 for oversized bodies, and 500 for infrastructure errors.

| Method | Path | Successful response |
| --- | --- | --- |
| GET | `/api/health` | 200 · Database readiness and mock provider |
| GET | `/api/cases` | 200 · Cases, document counts and latest review summaries |
| GET | `/api/cases/:id` | 200 · Case, documents and history. Accepts case ID or reference. |
| POST | `/api/cases` | 201 · Created fictional case and documents. Use the fixture input shape. |
| GET | `/api/reviews` | 200 · Review summaries |
| GET | `/api/reviews/:id` | 200 · Run, execution inputs and outputs, decisions and audit events |
| POST | `/api/cases/:id/reviews` | 201 · Run result after inline orchestration |
| POST | `/api/reviews/:id/decision` | 200 · Updated review after an accepted decision |
| GET | `/api/reviews/:id/audit` | 200 · Ordered persisted events |

Example review request

```json
{"autonomyMode":"HUMAN_APPROVAL_REQUIRED"}
```

Example human decision

```json
{"decision":"APPROVE","reviewerName":"Fictional Reviewer","comments":"Reviewed the synthetic documents and findings."}
```

### Synthetic examples

| Case | Scenario | Recommendation |
| --- | --- | --- |
| CASE-001 | Complete retail case with matching evidence | `APPROVE` |
| CASE-002 | Missing address proof | `MANUAL_REVIEW` |
| CASE-003 | Identity name mismatch | `MANUAL_REVIEW` |
| CASE-004 | Confirmed fictional prohibited-activity flag under DEMO-01 | `REJECT` with human review |
| CASE-005 | Complete SME registration and support | `APPROVE` |
| CASE-006 | Missing SME registration and unresolved screening flag | `MANUAL_REVIEW` |

DEMO-02 represents unresolved fictional screening. DEMO-03 covers unresolved document or identity checks. The rules use synthetic inputs and have no standing as real banking policy. [Fixtures](backend/src/database/synthetic-cases.json)

## Assumptions, limitations and security

The assessment assumes one local backend process per SQLite database, prestructured document records, and fictional users and reviewers. Verification flags are fixture data. The application does not ingest documents, perform OCR, authenticate reviewers, or connect to a banking system. The audit store is application-managed, and the inline workflow cannot resume at its last checkpoint after a process interruption.

The development servers bind to loopback. The API uses Helmet, a bounded JSON body, runtime validation, parameterized SQL, state guards, and safe error responses. SQLite constraints protect against overlapping active runs and duplicate final decisions. Reviewer names are self-reported and free-text fields can only be constrained by format and length. Keep actual customer information out of this demo. Files containing local configuration, database data, dependencies, and builds are ignored.

## Proposed productionisation strategy

The following work is outside the implemented assessment.

| Area | Proposed change |
| --- | --- |
| PostgreSQL | Add versioned migrations, move structured payloads to JSONB where useful, and retain foreign keys and partial indexes. Test transaction isolation, backup and restore, reconciliation, and cutover rollback. |
| Authentication and authorization | Integrate an identity provider, enforce reviewer and policy administrator roles and case-level access, and bind decisions to verified principal IDs. Apply approval separation where policy requires it. |
| Encryption and privacy | Require TLS, managed encryption at rest, secret management, data minimization, access logging, retention and deletion controls. Redact provider inputs and logs and govern exports. |
| Durable orchestration | Persist checkpoints and queue work with leases. Add idempotency keys, transactionally claim work, and use an outbox for separately authorized external actions. Test concurrent requests, retries, and recovery. |
| LLM integration | Implement a provider adapter using approved models and data-handling terms. Retain runtime schemas, evidence attribution and deterministic policy controls. Treat documents and prompts as untrusted, separate instructions from content, and limit agent capabilities and tool access by default. |
| Human oversight | Route uncertainty and high-impact exceptions to verified reviewers. Give reviewers evidence, override controls, and an escalation path. Provide suspension and rollback controls. |
| Monitoring and audit | Track state transitions, execution latency, failures, overrides and policy versions. Send redacted structured events to protected audit storage with monitored access and retention. |
| Evaluation and governance | Establish baselines with approved evaluation data. Monitor error rates, bias, drift, and override rates. Version policies, models, prompts and evaluation criteria. Require independent compliance validation and accountable sign-off before expanding scope. |
| CI/CD | Run type checks, tests, builds, dependency and secret scanning, and migration checks in CI. Deploy to staging via an automated pipeline with approvals, health checks and rollback. |

### Safe progression toward autonomy

1. **Stage 1 — Human approval for every recommendation.** Establish reviewer agreement, evidence quality and failure baselines.
2. **Stage 2 — Human review on exceptions in a controlled pilot.** Define eligible cases with policy owners, sample routine results, and stop the pilot when thresholds are breached.
3. **Stage 3 — Limited, reversible autonomous operations.** Restrict actions to approved policies and case types with measured performance, explicit limits, rollback and incident procedures.
4. **Stage 4 — Increased autonomy after independent validation.** Require documented governance approval and continuous monitoring, with a path to return to mandatory review.

The two implemented modes simulate only the first two routing patterns. The assessment performs no production operations.

## Submission resources

[Demo guide](docs/DEMO_GUIDE.md) · [Technical decisions](docs/TECHNICAL_DECISIONS.md) · [AI usage disclosure](docs/AI_USAGE.md) · [Test report](docs/TEST_REPORT.md) · [Original planning proposals](docs/planning/)
