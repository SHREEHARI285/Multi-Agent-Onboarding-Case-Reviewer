# Technical screening demo

## Preparation

Install Node.js 24, then run `npm ci`, `npm run seed`, and `npm run dev` at the repository root. Open the [dashboard](http://127.0.0.1:5173). Use an unused database if you need the same starting state on every demo. If a sample has an active review, open and resolve that review, or use another suitable case.

## Suggested sequence

1. Show the dashboard and case directory. Point out the Mock AI and synthetic environment indicators. Open CASE-001 and show the applicant claims and structured document records.
2. Start CASE-001 in **Human approval required** mode. Show the `APPROVE` recommendation, evidence references, and `AWAITING_HUMAN_APPROVAL` state. Expand an agent input and output. Explain that a successful execution can still report an issue.
3. Submit a fictional reviewer name and justification with **Approve**. Show the separate original recommendation, final outcome, and reviewer decision. To demonstrate the pending state, choose **Return for review** first.
4. Run CASE-005 in **Human review only on exception** mode. Show why the complete SME case auto-completes within the simulation. Then run CASE-002 to show manual review when evidence is missing, or CASE-004 to show that a rejection recommendation awaits a human.
5. Open Review History and Audit Trail for a recorded run. Expand event details and point out workflow transitions, agent attempts, the recommendation, and the human decision. Copy the summary and download the JSON report.
6. If asked, create a new case from the fictional example and show how it enters the same review flow.

## Architecture explanation

The React dashboard calls Express through Vite's same-origin API proxy. A TypeScript supervisor controls agent execution and validates each hand-off. SQLite stores cases, reports, outcomes, and audit history. The provider executes deterministic simulation rules.

| Agent | What to show |
| --- | --- |
| Document Completeness | Required documents, missing or invalid items, and document references. |
| Identity Consistency | Comparisons between applicant or SME claims and structured document fields. |
| Risk Indicator | Explicit fictional flags and unresolved findings from upstream agents. |
| Recommendation | Evidence-linked consolidation of the validated specialist reports. |

## Retries and failures

Use `npm run test:backend` to demonstrate injected transient, permanent and validation failures. The normal demo UI uses a deterministic provider and does not inject faults. A transient failure allows one retry within the configured limits. Permanent errors or invalid output stop dependent calls, retain earlier reports, and create a manual-review fallback. Infrastructure failures produce a failed run where persistence permits.

## Likely follow-up questions

- **Why separate recommendations from decisions?** They represent different authorities and may disagree. Persisting both preserves the original rationale and the final disposition.
- **How do you know agents collaborated?** The persisted inputs show prior validated outputs. The test suite checks the exact hand-offs to downstream agents.
- **What stops duplicate decisions?** A transactional state check and a partial unique index enforce one final decision per run.
- **What happens if the app restarts?** Data persists, human review stays pending, and interrupted automation is marked failed. Production needs durable checkpoints.
- **How would you add a real LLM safely?** Use the provider interface, validate outputs and evidence, treat document content as untrusted and keep action tools restricted. Evaluate the model before expanding autonomy.
- **When would you move to PostgreSQL?** When concurrent writers, operational recovery, access segregation or reporting require it. Preserve the state and uniqueness invariants in migrations.
- **What must be true before increasing autonomy?** Eligible policies and risk thresholds must be approved, quality must be measured, and independent validation, oversight, audit monitoring and rollback must be in place.

[Architecture and API](../README.md) · [Architectural trade-offs](TECHNICAL_DECISIONS.md) · [Verification](TEST_REPORT.md)
