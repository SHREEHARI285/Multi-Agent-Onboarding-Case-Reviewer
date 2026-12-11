import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAgents } from '../src/agents/agents.ts'
import { MockAIProvider } from '../src/ai/mock-ai.provider.ts'
import { openDatabase } from '../src/database/connection.ts'
import { seedDatabase } from '../src/database/seed.ts'
import { caseRepository } from '../src/repositories/case.repository.ts'
import { agentOutput } from '../src/schemas/contracts.ts'

const db = openDatabase(':memory:')
const cases = caseRepository(db)
const agents = createAgents(new MockAIProvider())
const context = { signal: new AbortController().signal, timestamp: '2026-01-01T00:00:00.000Z' }
beforeAll(() => seedDatabase(db))
afterAll(() => db.close())

async function evaluate(id: string) {
  const onboardingCase = cases.get(id)
  const completeness = await agents.DOCUMENT_COMPLETENESS.execute({ onboardingCase }, context)
  const identity = await agents.IDENTITY_CONSISTENCY.execute({ onboardingCase, completeness }, context)
  const risk = await agents.RISK_INDICATOR.execute({ onboardingCase, completeness, identity }, context)
  const recommendation = await agents.RECOMMENDATION.execute({ completeness, identity, risk }, context)
  return { completeness, identity, risk, recommendation }
}

describe('synthetic policy', () => {
  it.each([
    ['CASE-001', 'APPROVE', 'LOW'], ['CASE-002', 'MANUAL_REVIEW', 'MEDIUM'],
    ['CASE-003', 'MANUAL_REVIEW', 'MEDIUM'], ['CASE-004', 'REJECT', 'HIGH'],
    ['CASE-005', 'APPROVE', 'LOW'], ['CASE-006', 'MANUAL_REVIEW', 'MEDIUM']
  ])('%s yields %s at %s risk', async (id, recommendation, riskLevel) => {
    const outputs = await evaluate(id)
    expect(outputs.recommendation.recommendation).toBe(recommendation)
    expect(outputs.risk.riskLevel).toBe(riskLevel)
    expect(outputs.recommendation.supportingFindingIds).toEqual(
      [outputs.completeness, outputs.identity, outputs.risk].flatMap(output => output.findings.map(finding => finding.id)))
    for (const output of Object.values(outputs)) expect(agentOutput.safeParse(output).success).toBe(true)
  })

  it('distinguishes missing and unverified documents from a successful execution', async () => {
    const onboardingCase = cases.get('CASE-002')
    onboardingCase.documents[0].verificationStatus = 'UNVERIFIED'
    const output = await agents.DOCUMENT_COMPLETENESS.execute({ onboardingCase }, context)
    expect(output).toMatchObject({ status: 'ISSUES_FOUND', missingDocuments: ['ADDRESS_PROOF'],
      invalidDocuments: [onboardingCase.documents[0].id], completenessPercentage: 0, requiresReview: true })
  })

  it('normalizes document text and separates unavailable evidence from mismatches', async () => {
    const onboardingCase = cases.get('CASE-002')
    onboardingCase.documents[0].documentData.name = '  FICTIONAL  applicant 002 '
    const completeness = await agents.DOCUMENT_COMPLETENESS.execute({ onboardingCase }, context)
    const identity = await agents.IDENTITY_CONSISTENCY.execute({ onboardingCase, completeness }, context)
    expect(identity).toMatchObject({ status: 'INCONCLUSIVE', matchedFields: ['NAME', 'IDENTIFIER'],
      mismatchedFields: [], unverifiedFields: ['ADDRESS'] })
  })

  it('requires the explicit confirmed policy flag for a rejection', async () => {
    const violation = await evaluate('CASE-004')
    const uncertainty = await evaluate('CASE-006')
    expect(violation.risk).toMatchObject({ confirmedViolation: true, policyReferences: ['DEMO-01'] })
    expect(uncertainty.risk).toMatchObject({ confirmedViolation: false, policyReferences: ['DEMO-02', 'DEMO-03'] })
    expect(violation.risk.findings[0].evidence).toContainEqual({ source: 'CASE', field: 'riskIndicators.confirmedProhibitedActivity' })
  })

  it('keeps supporting evidence for a clean approval without manufacturing findings', async () => {
    const reports = await evaluate('CASE-001')
    expect(reports.recommendation.findings).toEqual([])
    expect(reports.recommendation.evidence).toEqual(expect.arrayContaining([
      { source: 'CASE', field: 'addressDetails.address' },
      { source: 'CASE', field: 'riskIndicators.confirmedProhibitedActivity' },
      { source: 'DOCUMENT', documentId: 'CASE-001-DOC-1', field: 'verificationStatus' }
    ]))
  })
})
