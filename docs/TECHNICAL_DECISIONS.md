# Technical decisions

This document describes the implemented assessment choices and the conditions that would warrant revisiting them.

| Decision | Why it fits the assessment | Cost and reconsideration point |
| --- | --- | --- |
| Explicit TypeScript supervisor with fixed agent order | Dependencies are visible and the trace explains why a downstream step ran or was skipped. Tests can inject agent failures. | Inline work occupies the request and lacks checkpoint resumption. Move to durable workers when timing or availability requirements exceed the local exercise. |
| Deterministic provider behind `AIProvider` | Synthetic rules make outcomes reproducible and remove credentials and network requirements. | Reproducibility here measures rule behavior. Real-provider quality and resilience require separate evaluation and a controlled adapter. |
| Zod at trust boundaries and TypeScript contracts | Runtime validation protects the hand-off. Typed per-agent objects expose dependencies to the compiler and support frontend reuse. | Shape checks alone cannot guarantee factual accuracy. The supervisor also verifies references and deterministic recommendation consistency. Production needs independent evidence checks. |
| SQLite with relational tables and validated JSON | Transactions and partial unique indexes enforce local state invariants. JSON preserves structured traces and evidence. | A single local database simplifies setup but limits concurrent writers, reporting and recovery. PostgreSQL with tested migrations is the production path. |
| Keep recommendation, final outcome and human decision separate | Audit consumers can distinguish the AI suggestion, supervisor routing, human judgment and simulated outcome. | Additional state and audit records are necessary. A production action executor would require a separately authorized, idempotent boundary. |
| Fail to human review on agent uncertainty | One bounded retry handles transient faults. Invalid or incomplete agent output cannot qualify for auto-completion. | This increases reviewer load during provider degradation. Monitor exception rates and staffing capacity before piloting exception-only routing. |
| Local React dashboard and same-origin development proxy | One setup command launches both workspaces. Browser operations exercise the actual API without cross-origin configuration. | Production needs authentication, a deployment proxy, and authorization on every case and report request. |
| Application-managed audit log | Persists agent attempts, routing, and decisions for local inspection and testing. | It is not independently tamper-evident. Production needs restricted access, redaction, retention and protected audit delivery. |

The [README](../README.md) covers proposed production controls and autonomy stages. The [planning proposals](planning/) record earlier options, and the [test report](TEST_REPORT.md) records observed verification.
