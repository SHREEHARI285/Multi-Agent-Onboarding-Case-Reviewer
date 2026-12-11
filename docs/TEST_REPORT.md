# BankGuard AI assessment audit

**Result: PASS** for the local synthetic assessment. The final automated run passed 32 tests across three files. Type checks and the Vite production build passed.

## Commands executed

| Command or check | Observed result |
| --- | --- |
| `npm.cmd install --fetch-retries=0` | Completed successfully from the repository root. |
| `npm.cmd run test` | Final run passed 32 tests across three suites. |
| `npm.cmd run typecheck` | Backend and frontend TypeScript checks passed. |
| `npm.cmd run build` | Backend type check passed and Vite emitted production assets in `frontend/dist`. |
| `npm.cmd run dev` | Started Vite on 5173 and Express on 5000. Verified health through the Vite proxy. Used an isolated `BANKGUARD_DB` file for the audit and restarted the app against that file for the persistence check. |
| `npm.cmd run seed` (twice against the isolated audit database) | Clean startup returned zero cases. Each seed run yielded the same six cases and 12 documents. Compared case payloads across the two runs. |
| PowerShell `Invoke-RestMethod` against the local API | Verified clean startup, seed counts, fixture details, exception routing, and post-restart review details. |
| Node.js read-only SQLite inspection and PowerShell JSON parsing | Checked the demonstration database for known fictional case names and synthetic document identifiers. Parsed the browser-downloaded report and verified four executions and one human decision. |
| `git diff --check`, `git ls-files -- .env '*.sqlite' '*.db'`, and `git check-ignore .env backend/data/bankguard.sqlite` | No whitespace errors. The Env file and generated DB are ignored, with no matching tracked runtime files. |

## Workflow and persistence

| Scenario | Status | Evidence |
| --- | --- | --- |
| Complete retail case | PASS | CASE-001 recommended `APPROVE`. Chrome showed it wait in mandatory mode until a fictional reviewer approved. |
| Missing document | PASS | CASE-002 recommended `MANUAL_REVIEW` and awaited exception review in Chrome. |
| Identity mismatch | PASS | CASE-003 recommended `MANUAL_REVIEW` through the live API. Automated checks verify the mismatch finding and its hand-off. |
| Confirmed synthetic policy violation | PASS | CASE-004 recommended `REJECT` and awaited exception review through the live API. |
| Complete SME case | PASS | CASE-005 recommended `APPROVE` and completed automatically in Chrome. Supporting document and case evidence was visible. |
| Unresolved SME flags | PASS | CASE-006 recommended `MANUAL_REVIEW` and awaited exception review through the live API. |
| Transient failure | PASS | Isolated tests captured the first failure, one scheduled retry, and a successful second attempt. Timeout tests exercised exhaustion. |
| Permanent error or invalid output | PASS | Isolated tests verified partial findings, skipped dependencies, manual review, and no automatic outcome. Covered malformed output, an unknown evidence reference, and a recommendation that omitted validated evidence. |
| Invalid transitions and duplicate decisions | PASS | Isolated tests rejected illegal transitions and final decisions on completed runs. Overlapping submissions returned 200 and 409 with exactly one stored decision. |
| Agent collaboration | PASS | Inspected agent goals, capability declarations, typed schemas, and deterministic rules. Tests verified exact persisted specialist outputs reaching the identity, risk, and recommendation agents. The recommendation derives from validated reports and the supervisor controls state and outcome. |
| Persistence | PASS | A full application restart preserved seven isolated cases, six reviews, a four-agent execution trace, a human decision, and its 15 audit events. A separate temporary-file test verified that a retry, recommendation, and differing human outcome survived closing and reopening SQLite. Automated tests use in-memory or unique temporary databases. |

## Browser verification

- **PASS** — Chrome rendered API-derived dashboard counts, case selection, both autonomy modes, recommendation details, execution timeline, and a submitted human decision. Review history survived reload and the audit page showed persisted events.
- **PASS** — Created a fictional case with two documents. The customer name included literal `<b>` tags and React displayed them as text.
- **PASS** — The UI confirmed copying the summary. Chrome completed the JSON download, and the exported file parsed successfully.
- **PASS** — At the narrow CSS breakpoint, the responsive menu opened and scrolled far enough to reach Audit Trail. An unknown case displayed the backend error, request ID, and retry control.

## Security checks

- Zod rejects malformed or oversized identifiers, invalid enums, missing reviewer justification, and invalid structured inputs. Express rejects malformed JSON and requests over 32 KB. Tests verified safe error responses and Helmet headers.
- Reviewed repositories for prepared statements and bound values. SQLite foreign keys and integrity checks passed. Workflows and decisions use transactional state guards. The API exposes fixed operations rather than arbitrary SQL.
- Inspected the runtime and Git paths for credentials and integration points. The health route identifies a deterministic mock, the configured API listens on loopback, and the implementation has no provider credentials or banking action adapter.
- The audited database was seeded from the fictional fixture file. The only additional audit case was created in Chrome with fictional data. A separate read-only check found seven known fictional case records and 14 documents with synthetic identifier prefixes in the demonstration database.

## Defects fixed during the audit

- Startup recovery now runs only after acquiring the listening socket. A regression test proved a second process that cannot bind leaves the active run intact.
- Clean approvals now show evidence for successful document, identity, and risk checks. The supervisor persists canonical validated outputs and rejects recommendation evidence that differs from the expected validated references. Existing run histories retain their original evidence.
- The browser client now bounds API waits, handles malformed error envelopes, and waits for backend readiness before loading the dashboard. The responsive sidebar can scroll in short viewports.
- A custom case occupying a reserved seed reference now produces an explicit conflict rather than being silently counted as the built-in fixture.

## Not tested and remaining limitations

- **NOT TESTED** — Firefox, Safari, physical mobile devices, assistive technology, sustained load, and a forced browser network timeout. Chrome breakpoint checks used browser zoom.
- **NOT TESTED** — Production deployment and multiple server processes using one SQLite file across different ports. The assessed configuration uses a single local server per database.
- This assessment uses synthetic fixtures, self-reported reviewer names, and an application-managed audit log. The API validates identifier formats, but it cannot establish that all arbitrary free-text submissions are fictional.
