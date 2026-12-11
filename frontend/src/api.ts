import type {
  AgentExecution, AuditEvent, CreateCase, DecisionRequest, AutonomyMode, HumanDecision, OnboardingCase, ReviewRun
} from '../../backend/src/schemas/contracts'
export type {
  AgentName, AgentOutput, AgentFinding, EvidenceReference, CaseDocument, CreateCase, DecisionRequest,
  AutonomyMode, OnboardingCase, ReviewRun, AuditEvent
} from '../../backend/src/schemas/contracts'

export type CaseSummary = Pick<OnboardingCase, 'id' | 'caseReference' | 'customerName' | 'customerType' | 'createdAt' | 'updatedAt'> & {
  documentCount: number
  latestReview: ReviewRun | null
}
export type CaseDetail = OnboardingCase & { reviews: ReviewRun[] }
export type ReviewDetail = ReviewRun & { executions: AgentExecution[]; decisions: HumanDecision[]; audit: AuditEvent[] }
type Health = { status: 'ok'; provider: string; syntheticOnly: boolean }
type Envelope<T> = { success: true; data: T; requestId: string } |
  { success: false; requestId: string; error: { code: string; message: string; details?: unknown } }

async function request<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const deadline = AbortSignal.timeout(15000)
  let response: Response
  let result: Envelope<T> | null
  try {
    response = await fetch('/api' + path, {
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      ...(body === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      })
    })
    result = await response.json().catch(error => {
      if (signal?.aborted || deadline.aborted) throw error
      return null
    })
  } catch (error) {
    if (signal?.aborted) throw error
    if (deadline.aborted) throw new Error('The backend took too long to respond. Check the review history before retrying a submission.')
    throw new Error('Could not connect to the backend. Check the connection and try again.')
  }
  if (result?.success === true && response.ok && 'data' in result) return result.data
  if (result?.success === false && typeof result.error?.message === 'string') {
    const fields = Array.isArray(result.error.details)
      ? (result.error.details as { path: (string | number)[]; message: string }[])
        .filter(detail => detail && Array.isArray(detail.path) && typeof detail.message === 'string')
        .map(detail => [detail.path.join('.'), detail.message].filter(Boolean).join(' — ')).join(' · ')
      : ''
    throw new Error([result.error.message, fields, `Request ID ${result.requestId}`].filter(Boolean).join(' '))
  }
  throw new Error(`The backend did not return a valid response (HTTP ${response.status}).`)
}

const segment = encodeURIComponent
export const api = {
  health: (signal?: AbortSignal) => request<Health>('/health', undefined, signal),
  cases: (signal?: AbortSignal) => request<CaseSummary[]>('/cases', undefined, signal),
  case: (id: string, signal?: AbortSignal) => request<CaseDetail>('/cases/' + segment(id), undefined, signal),
  reviews: (signal?: AbortSignal) => request<ReviewRun[]>('/reviews', undefined, signal),
  review: (id: string, signal?: AbortSignal) => request<ReviewDetail>('/reviews/' + segment(id), undefined, signal),
  create: (input: CreateCase) => request<OnboardingCase>('/cases', input),
  start: (id: string, autonomyMode: AutonomyMode) => request<ReviewDetail>('/cases/' + segment(id) + '/reviews', { autonomyMode }),
  decide: (id: string, input: DecisionRequest) => request<ReviewDetail>('/reviews/' + segment(id) + '/decision', input)
}
export function reviewSummary(detail: ReviewDetail): ReviewRun {
  const { executions: _executions, decisions: _decisions, audit: _audit, ...summary } = detail
  return summary
}
export function caseSummary(detail: CaseDetail): CaseSummary {
  const { id, caseReference, customerName, customerType, createdAt, updatedAt, documents, reviews } = detail
  return { id, caseReference, customerName, customerType, createdAt, updatedAt, documentCount: documents.length, latestReview: reviews[0] ?? null }
}
export const messageOf = (error: unknown) => error instanceof Error ? error.message : 'An unexpected error occurred.'
