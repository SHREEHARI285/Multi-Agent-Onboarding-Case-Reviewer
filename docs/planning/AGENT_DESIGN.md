# Agent design

**Status:** Proposal pending user review. Interfaces below specify intended contracts.

| Agent | Goal and input | Output and responsibility |
| --- | --- | --- |
| Document Completeness | Compare available fixture documents and their structured facts to the demo checklist. | Report missing documents or required fields. The checklist requires an identity document with name and date of birth and proof of address with an address. |
| Identity Consistency | Compare applicant name and date of birth to the identity fixture and applicant address to the proof fixture. | Report mismatches or incomplete comparisons. Normalize text by trimming, collapsing whitespace, and lowercasing. Compare dates as fixture ISO strings. |
| Risk Indicator | Evaluate declared synthetic risk signals. | Report each present seeded signal, such as a simulated screening match or duplicate identity marker, with its fixture reference. |
| Recommendation | Summarize the three validated specialist reports. | Propose a disposition and explain it using cited finding IDs. It has no decision or persistence authority. |

## Proposed shared contracts

```ts
type Mode = 'human_approval' | 'exception_only'
type RunStatus = 'running' | 'awaiting_review' | 'completed' | 'failed'
type Outcome = 'approve' | 'request_information' | 'escalate'
type Specialist = 'completeness' | 'identity' | 'risk'
type AgentId = Specialist | 'recommendation'

type Document = {
  id: string
  kind: 'identity' | 'address'
  fields: { name?: string; dateOfBirth?: string; address?: string }
}

type SyntheticCase = {
  id: string
  applicant: { name: string; dateOfBirth: string; address: string }
  documents: Document[]
  signals: { simulatedScreeningMatch: boolean; duplicateIdentity: boolean }
}

type EvidenceRef =
  | { source: 'case'; path: string }
  | { source: 'document'; documentId: string; field: keyof Document['fields'] }

type Finding = {
  id: string
  code: 'missing_document' | 'missing_field' | 'comparison_incomplete'
    | 'identity_mismatch' | 'synthetic_risk_flag'
  summary: string
  evidence: EvidenceRef[]
}

type SpecialistReport = { agent: Specialist; findings: Finding[] }
type Recommendation = { outcome: Outcome; rationale: string; findingIds: string[] }
type ReviewDecision = { outcome: Outcome; rationale: string }
type Disposition = ReviewDecision & { actor: 'reviewer' | 'supervisor' }

type AgentContext = { runId: string; signal: AbortSignal }
interface MockProvider {
  inspect(agent: Specialist, input: SyntheticCase, context: AgentContext):
    Promise<SpecialistReport>
  recommend(reports: readonly SpecialistReport[], context: AgentContext):
    Promise<Recommendation>
}
```

Use one seeded document per kind when present. A missing document points to the case document collection, and a missing field points to the corresponding document field. Validate that evidence references resolve to allowable fixture locations, that report identities match the invoked agents, that finding IDs are unique per run, and that recommendation citations refer to known findings. Empty validated reports represent completed checks with no findings. Use stable fixture evaluations and finding identifiers so seeded case results are reproducible.

The recommendation mock proposes escalation if a mismatch or risk signal exists, requests information for missing data or incomplete comparisons, and otherwise proposes approval. It cites all contributing findings and gives a plain-language reason, including which checks cleared when there are no findings. The mode affects routing only, so identical evidence yields the same recommendation in both modes.
