# BankGuard AI

BankGuard AI reviews fictional onboarding cases using four specialized agents and a deterministic AI mock. The policies are for demonstration. The local API records recommendations, synthetic outcomes, and reviewer decisions. Use fictional data in every field.

## Run locally

Requires Node.js 24 and npm.

```sh
npm install
npm run seed
npm run dev:backend
npm run typecheck:backend
npm run test:backend
```

The API listens on `127.0.0.1:5000` by default. Copy `.env.example` to `.env` to change the port or database path. The default database is `backend/data/bankguard.sqlite`. Seeding adds missing fixture references and preserves existing cases and reviews. Tests use in-memory databases.

## API

Success responses include `success`, `requestId`, and `data`. Errors include `success: false`, `requestId`, and an `error` with a code and message. The request ID also appears in `X-Request-Id`. Browser clients should use a same-origin proxy for `/api`.

| Method and path | Behavior |
| --- | --- |
| GET /api/health | Check database connectivity and identify the mock provider. |
| GET /api/cases | List cases and their latest review summaries. |
| GET /api/cases/:id | Read the case, documents, and review history by ID or case reference. |
| POST /api/cases | Create a synthetic case and document records. Returns 201. |
| GET /api/reviews | List review summaries. |
| GET /api/reviews/:id | Read a run with execution inputs, outputs, decisions, and audit events. |
| POST /api/cases/:id/reviews | Run the workflow inline. Returns 201 with the recorded run. |
| POST /api/reviews/:id/decision | Record a human decision on a pending review. |
| GET /api/reviews/:id/audit | Read the ordered audit timeline. |

For case creation, use the input shape in [the synthetic fixtures](backend/src/database/synthetic-cases.json). The server assigns IDs and timestamps. Requests for cases and reviews use JSON. An active review or duplicate final decision returns 409. Missing resources return 404, body validation errors return 400, and oversized bodies return 413. Workflow infrastructure errors return 500 and include the review ID when a run was created.

Start a review with `{"autonomyMode":"HUMAN_REVIEW_ON_EXCEPTION"}` or `{"autonomyMode":"HUMAN_APPROVAL_REQUIRED"}`. The decision endpoint accepts `{"decision":"APPROVE","reviewerName":"Demo Reviewer","comments":"Reviewed the findings."}`. Decision choices are `APPROVE`, `REJECT`, and `RETURN_FOR_REVIEW`. A return event preserves the pending state. A final decision retains the original recommendation and records the outcome separately.

## Workflow and demonstration policy

The supervisor persists and validates each hand-off in sequence. A required-agent failure produces `MANUAL_REVIEW`, preserves earlier results, and skips dependent agents. The supervisor allows one retry for a transient failure or timeout, with a one-second attempt deadline and a ten-second automation budget. Infrastructure failures enter `FAILED` where storage permits. Startup recovery marks interrupted runs as failed and preserves reviews waiting for a human.

Human approval mode always waits for a decision. Exception-only mode auto-completes only clean simulated approvals. The supervisor checks approval eligibility against the source fixture and the validated specialist reports. `DEMO-01` is a confirmed synthetic prohibited-activity flag and yields a rejection recommendation with human review. `DEMO-02` marks unresolved synthetic screening and `DEMO-03` captures unresolved document or identity checks. They yield manual review unless `DEMO-01` also applies. Clean cases have low risk, unresolved cases have medium risk, and confirmed violations have high risk.

| Seed reference | Recommendation |
| --- | --- |
| CASE-001, CASE-005 | APPROVE |
| CASE-002, CASE-003, CASE-006 | MANUAL_REVIEW |
| CASE-004 | REJECT |

The backend is a single-process assessment implementation. Reviewer names are self-reported, the local audit store is application-managed, and the API has no production authentication or banking integration. The frontend workspace is reserved for the next phase.
