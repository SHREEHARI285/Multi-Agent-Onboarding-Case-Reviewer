import { z } from 'zod'

const text = z.string().trim().min(1).max(300)
const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)
export const customerType = z.enum(['RETAIL', 'SME'])
export const autonomyMode = z.enum(['HUMAN_APPROVAL_REQUIRED', 'HUMAN_REVIEW_ON_EXCEPTION'])
export const agentName = z.enum(['DOCUMENT_COMPLETENESS', 'IDENTITY_CONSISTENCY', 'RISK_INDICATOR', 'RECOMMENDATION'])
export const riskLevel = z.enum(['LOW', 'MEDIUM', 'HIGH'])
export const recommendation = z.enum(['APPROVE', 'REJECT', 'MANUAL_REVIEW'])
export const workflowStatus = z.enum(['PENDING', 'RUNNING', 'AWAITING_HUMAN_APPROVAL', 'AWAITING_EXCEPTION_REVIEW', 'COMPLETED', 'FAILED'])
export const executionStatus = z.enum(['PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED'])
export const documentType = z.enum(['IDENTITY', 'ADDRESS_PROOF', 'BUSINESS_REGISTRATION', 'REPRESENTATIVE_IDENTITY'])
export const documentData = z.strictObject({
  name: text.optional(), identifier: text.optional(), address: text.optional(), registrationNumber: text.optional()
})
const documentFields = {
  documentType,
  documentReference: z.string().regex(/^SYN-DOC-[A-Z0-9-]{1,60}$/),
  documentData,
  verificationStatus: z.enum(['VERIFIED', 'UNVERIFIED', 'INVALID'])
}
export const caseDocument = z.strictObject({ id, caseId: id, ...documentFields, createdAt: z.iso.datetime() })
const caseFields = {
  caseReference: z.string().regex(/^CASE-[A-Z0-9-]{1,50}$/),
  customerName: text,
  customerType,
  identityDetails: z.strictObject({
    name: text,
    identifier: z.string().regex(/^SYN-ID-[A-Z0-9-]{1,60}$/).optional(),
    registrationNumber: z.string().regex(/^SYN-REG-[A-Z0-9-]{1,60}$/).optional()
  }),
  addressDetails: z.strictObject({ address: text }),
  employmentDetails: z.strictObject({ occupation: text.optional(), employer: text.optional() }),
  riskIndicators: z.strictObject({ confirmedProhibitedActivity: z.boolean(), unresolvedScreeningFlag: z.boolean() })
}
const syntheticDocument = z.strictObject(documentFields).refine(
  ({ documentData: data }) =>
    (!data.identifier || /^SYN-ID-[A-Z0-9-]{1,60}$/.test(data.identifier)) &&
    (!data.registrationNumber || /^SYN-REG-[A-Z0-9-]{1,60}$/.test(data.registrationNumber)),
  'Use synthetic document identifiers'
)
export const createCase = z.strictObject({
  ...caseFields, documents: z.array(syntheticDocument).max(20)
}).refine(({ documents }) => new Set(documents.map(doc => doc.documentReference)).size === documents.length,
  'Document references must be unique within the case')
export const onboardingCase = z.strictObject({
  id, ...caseFields, documents: z.array(caseDocument), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime()
})
export const routeId = z.strictObject({ id })
export const reviewRequest = z.strictObject({ autonomyMode })
export const decisionRequest = z.strictObject({
  decision: z.enum(['APPROVE', 'REJECT', 'RETURN_FOR_REVIEW']),
  reviewerName: z.string().trim().min(1).max(100),
  comments: z.string().trim().min(1).max(2000)
})
export const evidenceReference = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('CASE'), field: z.enum([
    'customerName', 'identityDetails.name', 'identityDetails.identifier', 'identityDetails.registrationNumber',
    'addressDetails.address', 'documents', 'riskIndicators.confirmedProhibitedActivity',
    'riskIndicators.unresolvedScreeningFlag'
  ]) }),
  z.strictObject({ source: z.literal('DOCUMENT'), documentId: id, field: z.enum([
    'verificationStatus', 'documentData.name', 'documentData.identifier', 'documentData.address',
    'documentData.registrationNumber'
  ]) })
])
const severity = z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH'])
export const finding = z.strictObject({
  id, code: z.enum(['MISSING_DOCUMENT', 'INVALID_DOCUMENT', 'MISMATCH', 'INCONCLUSIVE',
    'CONFIRMED_POLICY_VIOLATION', 'UNRESOLVED_RISK', 'UNRESOLVED_CHECKS']),
  summary: text, severity, evidence: z.array(evidenceReference).min(1), policyReference: text.optional()
})
const base = {
  status: z.enum(['CLEAR', 'ISSUES_FOUND', 'INCONCLUSIVE']), summary: text,
  findings: z.array(finding), severity, evidence: z.array(evidenceReference),
  recommendedNextAction: text, timestamp: z.iso.datetime()
}
export const documentOutput = z.strictObject({
  ...base, agentName: z.literal('DOCUMENT_COMPLETENESS'),
  requiredDocuments: z.array(documentType), presentDocuments: z.array(documentType),
  missingDocuments: z.array(documentType), invalidDocuments: z.array(id),
  completenessPercentage: z.number().min(0).max(100), requiresReview: z.boolean()
})
const comparisonField = z.enum(['NAME', 'IDENTIFIER', 'ADDRESS', 'REGISTRATION_NUMBER'])
export const identityOutput = z.strictObject({
  ...base, agentName: z.literal('IDENTITY_CONSISTENCY'), matchedFields: z.array(comparisonField),
  mismatchedFields: z.array(comparisonField), unverifiedFields: z.array(comparisonField), requiresReview: z.boolean()
})
export const riskOutput = z.strictObject({
  ...base, agentName: z.literal('RISK_INDICATOR'), riskLevel, riskFactors: z.array(text),
  policyReferences: z.array(text), confirmedViolation: z.boolean(), requiresReview: z.boolean()
})
export const recommendationOutput = z.strictObject({
  ...base, agentName: z.literal('RECOMMENDATION'), recommendation, explanation: text,
  supportingFindingIds: z.array(id), unresolvedIssues: z.array(text), nextSteps: z.array(text).min(1)
})
export const agentOutput = z.discriminatedUnion('agentName', [documentOutput, identityOutput, riskOutput, recommendationOutput])
export const documentInput = z.strictObject({ onboardingCase })
export const identityInput = documentInput.extend({ completeness: documentOutput })
export const riskInput = identityInput.extend({ identity: identityOutput })
export const recommendationInput = z.strictObject({ completeness: documentOutput, identity: identityOutput, risk: riskOutput })
export const inputByAgent = {
  DOCUMENT_COMPLETENESS: documentInput,
  IDENTITY_CONSISTENCY: identityInput,
  RISK_INDICATOR: riskInput,
  RECOMMENDATION: recommendationInput
}

export type CustomerType = z.infer<typeof customerType>
export type CaseDocument = z.infer<typeof caseDocument>
export type OnboardingCase = z.infer<typeof onboardingCase>
export type CreateCase = z.infer<typeof createCase>
export type AutonomyMode = z.infer<typeof autonomyMode>
export type AgentName = z.infer<typeof agentName>
export type AgentInput = z.infer<(typeof inputByAgent)[AgentName]>
export type AgentOutput = z.infer<typeof agentOutput>
export type AgentFinding = z.infer<typeof finding>
export type EvidenceReference = z.infer<typeof evidenceReference>
export type RiskLevel = z.infer<typeof riskLevel>
export type Recommendation = z.infer<typeof recommendation>
export type WorkflowStatus = z.infer<typeof workflowStatus>
export type DecisionRequest = z.infer<typeof decisionRequest>
export type AgentExecution = {
  id: string; reviewRunId: string; agentName: AgentName; executionStatus: z.infer<typeof executionStatus>
  attemptNumber: number; input: AgentInput | null; output: AgentOutput | null; errorMessage: string | null
  startedAt: string; completedAt: string | null
}
export type ReviewRun = {
  id: string; caseId: string; autonomyMode: AutonomyMode; workflowStatus: WorkflowStatus
  recommendation: Recommendation | null; finalReason: string | null; riskLevel: RiskLevel | null
  requiresHumanReview: boolean; finalOutcome: 'APPROVE' | 'REJECT' | null
  startedAt: string; completedAt: string | null
}
export type AuditEvent = { id: number; reviewRunId: string; eventType: string; eventDetails: Record<string, unknown>; createdAt: string }
export type HumanDecision = DecisionRequest & { id: string; reviewRunId: string; createdAt: string }
