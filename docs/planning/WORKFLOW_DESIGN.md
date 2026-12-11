# Workflow design

**Status:** Proposal pending user review.

## Supervisor sequence

1. Validate the request and load the case. Create a running record and a start event in one transaction.
2. Call Document Completeness, Identity Consistency, and Risk Indicator in that order. Record each attempt. Validate each output before collecting it.
3. Pass the collected specialist reports to the Recommendation Agent. Validate the recommendation and its finding citations.
4. Apply the selected mode and persist the recommendation with the routing result. Human review resumes through the decision endpoint.

```mermaid
stateDiagram-v2
    [*] --> running: Start eligible case
    running --> awaiting_review: Human approval mode or exception
    running --> completed: Exception-only and clean approval
    running --> failed: Technical failure or deadline
    awaiting_review --> completed: Valid reviewer disposition
    completed --> [*]
    failed --> [*]
```

## Autonomy rules

| Mode | Routing with a valid recommendation |
| --- | --- |
| `human_approval` | Every recommendation enters `awaiting_review`. |
| `exception_only` | Only an approval with zero specialist findings records a simulated supervisor approval and completes. Any other result enters `awaiting_review` with the policy reason in the audit trail. |

On human review, the reviewer may accept or override the recommendation by submitting a disposition and a rationale. Preserve the original recommendation and record the two outcomes independently. Requesting information or escalating completes the review run with that disposition. The app does not contact anyone or alter an account.

## Retries, failure and termination

- Each agent gets one initial attempt and at most one retry for a classified transient provider error or attempt timeout. Limit an attempt to one second and the full automated run to ten seconds, measured from the start of orchestration. Retry immediately within the remaining run budget.
- Invalid output, other nonretryable errors, exhausted attempts, and the run deadline fail the run. Stop calling subsequent agents and save a safe failure code. Keep earlier reports visible. Technical failures produce no disposition and surface in the UI for inspection and explicit restart.
- Use cancellation signals and ignore late results. Agents produce data only, so the supervisor is the sole writer of attempt outcomes. Cap automated execution at eight attempts across the four agents.
- End automated work when the run enters `awaiting_review`, `completed`, or `failed`. Human wait has no automatic expiry in the demo. A completed or failed run is terminal. A restart creates a new run ID and retains all prior history.
- On startup in the proposed single-process deployment, mark any leftover running attempts and runs as interrupted failures in a transaction with audit events before accepting traffic. Preserve runs awaiting a human decision.

Record run start, agent attempt start and outcome, recommendation, routing reason, failure, and final disposition as applicable. Each event identifies the run, actor, timestamp, and stage details needed to explain the result.
