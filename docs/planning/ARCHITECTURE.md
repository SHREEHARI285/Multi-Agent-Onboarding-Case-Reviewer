# System architecture

**Status:** Proposal pending user review.

Use one npm project with a React and Vite client, an Express server, and shared TypeScript contracts validated with Zod at API and agent boundaries. The server owns the local relational database through Node.js built-in SQLite. Use responsive CSS and Lucide React where icons help users interpret status. Vite proxies API calls to Express during development.

```mermaid
flowchart LR
    Reviewer[Reviewer] --> UI[React case queue and review UI]
    UI --> API[Express API]
    API --> Supervisor[Workflow supervisor]
    Supervisor --> Doc[Document Completeness Agent]
    Supervisor --> ID[Identity Consistency Agent]
    Supervisor --> Risk[Risk Indicator Agent]
    Supervisor --> Rec[Recommendation Agent]
    Doc --> Mock[Deterministic mock provider]
    ID --> Mock
    Risk --> Mock
    Rec --> Mock
    API --> Store[SQLite repository]
    Supervisor --> Store
    Store --> DB[(Local SQLite database)]
```

The supervisor runs the three specialist agents in a fixed order, then passes their validated reports to the Recommendation Agent. Sequential execution makes the audit easy to follow and keeps retry and deadline handling small. The supervisor alone applies routing policy. The API accepts simulated human decisions through the supervisor. The assessment has no downstream action executor.

## Proposed API

All routes use JSON. Case and run identifiers are opaque strings. Invalid input returns 400, unknown resources return 404, and a state conflict returns 409. Return a stable error code and a safe message.

| Method and path | Request | Successful response |
| --- | --- | --- |
| `GET /api/cases` | None | 200 with fixture case summaries and latest run status, or no status for unreviewed cases |
| `GET /api/cases/:caseId` | None | 200 with structured synthetic evidence and a list of run summaries |
| `POST /api/cases/:caseId/runs` | `{ mode }` | 201 with the persisted run summary after orchestration reaches a stopping point, including a failed status if execution failed |
| `GET /api/runs/:runId` | None | 200 with state, agent reports, recommendation, disposition, and ordered audit events |
| `POST /api/runs/:runId/decision` | `{ outcome, rationale }` | 200 with the finalized run and simulated human decision |

The start request runs inline for this small deterministic workload. A refresh can retrieve the persisted run via the case detail. The UI disables duplicate submission while waiting. Database guards protect against concurrent requests and stale UI state.

## Security boundaries

- Bind the demo to localhost. Use seeded fictional values and accept no file uploads, free-form documents, or external credentials.
- Validate request bodies and agent outputs, limit body and rationale lengths, use parameterized SQL, and render text with normal React escaping.
- Treat evidence and generated output as data. The mock has no access to external tools, networking, or the filesystem. Only the server writes to SQLite.
- Attribute human decisions to a fixed demo reviewer on the server. Store structured audit summaries and evidence pointers. Return safe failures and avoid logging raw request bodies or stack traces to the UI.
