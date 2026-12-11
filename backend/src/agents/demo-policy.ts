import type { AgentFinding, CaseDocument, EvidenceReference } from '../schemas/contracts.ts'
import type { InputFor, OutputFor, Rule } from './agent.interface.ts'

type DocumentType = CaseDocument['documentType']
const requiredFields = {
  IDENTITY: ['name', 'identifier'],
  ADDRESS_PROOF: ['address'],
  BUSINESS_REGISTRATION: ['name', 'registrationNumber'],
  REPRESENTATIVE_IDENTITY: ['name', 'identifier']
} as const
const caseRef = (field: Extract<EvidenceReference, { source: 'CASE' }>['field']): EvidenceReference =>
  ({ source: 'CASE', field })
const docRef = (doc: CaseDocument, field: Extract<EvidenceReference, { source: 'DOCUMENT' }>['field']): EvidenceReference =>
  ({ source: 'DOCUMENT', documentId: doc.id, field })
const uniqueEvidence = (evidence: EvidenceReference[]) =>
  [...new Map(evidence.map(entry => [JSON.stringify(entry), entry])).values()]
const usable = (doc: CaseDocument) =>
  doc.verificationStatus === 'VERIFIED' && requiredFields[doc.documentType].every(field => !!doc.documentData[field])

function common(findings: AgentFinding[], timestamp: string, summary: string, next: string) {
  return {
    findings, timestamp, summary,
    severity: findings.some(item => item.severity === 'HIGH') ? 'HIGH' as const :
      findings.length ? 'MEDIUM' as const : 'INFO' as const,
    evidence: findings.flatMap(item => item.evidence), recommendedNextAction: next,
    status: findings.length ? 'ISSUES_FOUND' as const : 'CLEAR' as const
  }
}

export const documentRule: Rule<InputFor['DOCUMENT_COMPLETENESS'], OutputFor<'DOCUMENT_COMPLETENESS'>> =
  ({ onboardingCase }, timestamp) => {
    const requiredDocuments: DocumentType[] = onboardingCase.customerType === 'RETAIL'
      ? ['IDENTITY', 'ADDRESS_PROOF']
      : ['BUSINESS_REGISTRATION', 'ADDRESS_PROOF', 'REPRESENTATIVE_IDENTITY']
    const presentDocuments = requiredDocuments.filter(type => onboardingCase.documents.some(doc => doc.documentType === type))
    const missingDocuments = requiredDocuments.filter(type => !presentDocuments.includes(type))
    const invalid = onboardingCase.documents.filter(doc => requiredDocuments.includes(doc.documentType) && !usable(doc))
    const findings: AgentFinding[] = [
      ...missingDocuments.map(type => ({
        id: 'missing-' + type, code: 'MISSING_DOCUMENT' as const, severity: 'MEDIUM' as const,
        summary: 'Missing required ' + type, evidence: [caseRef('documents')]
      })),
      ...invalid.map((doc, index) => ({
        id: 'invalid-document-' + index, code: 'INVALID_DOCUMENT' as const, severity: 'MEDIUM' as const,
        summary: 'Unverified, invalid, or incomplete ' + doc.documentType,
        evidence: [docRef(doc, 'verificationStatus'),
          ...requiredFields[doc.documentType].filter(field => !doc.documentData[field])
            .map(field => docRef(doc, `documentData.${field}`))]
      }))
    ]
    const covered = requiredDocuments.filter(type => onboardingCase.documents.some(doc => doc.documentType === type && usable(doc)))
    const details = common(findings, timestamp, findings.length ? 'Required documentation has gaps.' : 'Required documentation is complete.',
      findings.length ? 'Obtain usable synthetic documentation.' : 'Compare case details against the documents.')
    return {
      ...details,
      evidence: uniqueEvidence([...details.evidence, ...onboardingCase.documents
        .filter(doc => requiredDocuments.includes(doc.documentType) && usable(doc))
        .map(doc => docRef(doc, 'verificationStatus'))]),
      agentName: 'DOCUMENT_COMPLETENESS', requiredDocuments, presentDocuments, missingDocuments,
      invalidDocuments: invalid.map(doc => doc.id), completenessPercentage: Math.round(100 * covered.length / requiredDocuments.length),
      requiresReview: findings.length > 0
    }
  }

const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()

export const identityRule: Rule<InputFor['IDENTITY_CONSISTENCY'], OutputFor<'IDENTITY_CONSISTENCY'>> =
  ({ onboardingCase: c, completeness }, timestamp) => {
    type Field = OutputFor<'IDENTITY_CONSISTENCY'>['matchedFields'][number]
    type CaseField = Extract<EvidenceReference, { source: 'CASE' }>['field']
    const identityType = c.customerType === 'RETAIL' ? 'IDENTITY' : 'BUSINESS_REGISTRATION'
    const comparisons: [Field, DocumentType, keyof CaseDocument['documentData'], CaseField, string | undefined][] = [
      ['NAME', identityType, 'name', 'identityDetails.name', c.identityDetails.name],
      ['ADDRESS', 'ADDRESS_PROOF', 'address', 'addressDetails.address', c.addressDetails.address],
      c.customerType === 'RETAIL'
        ? ['IDENTIFIER', identityType, 'identifier', 'identityDetails.identifier', c.identityDetails.identifier]
        : ['REGISTRATION_NUMBER', identityType, 'registrationNumber', 'identityDetails.registrationNumber', c.identityDetails.registrationNumber]
    ]
    const matchedFields: Field[] = [], mismatchedFields: Field[] = [], unverifiedFields: Field[] = []
    const findings: AgentFinding[] = []
    const verifiedEvidence: EvidenceReference[] = []
    for (const [field, type, key, path, expected] of comparisons) {
      const docs = c.documents.filter(doc => doc.documentType === type && usable(doc) && !completeness.invalidDocuments.includes(doc.id))
      const claims = field === 'NAME' ? [expected, c.customerName] : [expected]
      if (!expected || !docs.length) {
        unverifiedFields.push(field)
        findings.push({ id: 'inconclusive-' + field, code: 'INCONCLUSIVE', severity: 'MEDIUM',
          summary: 'Insufficient comparable evidence for ' + field,
          evidence: [caseRef(path), caseRef('documents')] })
      } else if (docs.some(doc => claims.some(claim => !claim || normalize(claim) !== normalize(doc.documentData[key] ?? '')))) {
        mismatchedFields.push(field)
        findings.push({ id: 'mismatch-' + field, code: 'MISMATCH', severity: 'MEDIUM',
          summary: 'Inconsistent synthetic claims for ' + field,
          evidence: [caseRef(path), ...(field === 'NAME' ? [caseRef('customerName')] : []),
            ...docs.map(doc => docRef(doc, `documentData.${key}`))] })
      } else {
        matchedFields.push(field)
        verifiedEvidence.push(caseRef(path), ...docs.map(doc => docRef(doc, `documentData.${key}`)))
      }
    }
    const details = common(findings, timestamp, findings.length ? 'Some case fields could not be reconciled.' : 'Comparable synthetic fields match.',
      findings.length ? 'Resolve the listed discrepancies.' : 'Evaluate synthetic risk signals.')
    return {
      ...details,
      evidence: uniqueEvidence([...details.evidence, ...verifiedEvidence]),
      status: unverifiedFields.length && !mismatchedFields.length ? 'INCONCLUSIVE' : findings.length ? 'ISSUES_FOUND' : 'CLEAR',
      agentName: 'IDENTITY_CONSISTENCY', matchedFields, mismatchedFields, unverifiedFields, requiresReview: findings.length > 0
    }
  }

export const riskRule: Rule<InputFor['RISK_INDICATOR'], OutputFor<'RISK_INDICATOR'>> =
  ({ onboardingCase, completeness, identity }, timestamp) => {
    const findings: AgentFinding[] = []
    const { confirmedProhibitedActivity, unresolvedScreeningFlag } = onboardingCase.riskIndicators
    if (confirmedProhibitedActivity) findings.push({
      id: 'confirmed-policy', code: 'CONFIRMED_POLICY_VIOLATION', severity: 'HIGH',
      summary: 'The fixture explicitly confirms the prohibited-activity demonstration flag.',
      policyReference: 'DEMO-01', evidence: [caseRef('riskIndicators.confirmedProhibitedActivity')]
    })
    if (unresolvedScreeningFlag) findings.push({
      id: 'unresolved-screening', code: 'UNRESOLVED_RISK', severity: 'MEDIUM',
      summary: 'A simulated screening indicator is unresolved.',
      policyReference: 'DEMO-02', evidence: [caseRef('riskIndicators.unresolvedScreeningFlag')]
    })
    const upstream = [...completeness.findings, ...identity.findings]
    if (upstream.length) findings.push({
      id: 'unresolved-checks', code: 'UNRESOLVED_CHECKS', severity: 'MEDIUM',
      summary: 'Document or identity checks have unresolved findings.',
      policyReference: 'DEMO-03', evidence: upstream.flatMap(finding => finding.evidence)
    })
    const details = common(findings, timestamp, findings.length ? 'Synthetic risk factors require review.' : 'No synthetic risk factors were found.',
      findings.length ? 'Review the cited demonstration policy and evidence.' : 'Consolidate the completed checks.')
    return {
      ...details,
      evidence: uniqueEvidence([...details.evidence, caseRef('riskIndicators.confirmedProhibitedActivity'),
        caseRef('riskIndicators.unresolvedScreeningFlag')]),
      agentName: 'RISK_INDICATOR', riskLevel: confirmedProhibitedActivity ? 'HIGH' : findings.length ? 'MEDIUM' : 'LOW',
      policyReferences: findings.flatMap(finding => finding.policyReference ? [finding.policyReference] : []),
      riskFactors: findings.map(finding => finding.summary), confirmedViolation: confirmedProhibitedActivity, requiresReview: findings.length > 0
    }
  }

export function specialistsAreClear({ completeness, identity, risk }: InputFor['RECOMMENDATION']) {
  return [completeness, identity, risk].every(report => report.status === 'CLEAR' && !report.requiresReview &&
    report.findings.length === 0) && completeness.requiredDocuments.length > 0 &&
    completeness.completenessPercentage === 100 && !completeness.missingDocuments.length &&
    !completeness.invalidDocuments.length && !identity.unverifiedFields.length &&
    !identity.mismatchedFields.length && risk.riskLevel === 'LOW' && !risk.confirmedViolation
}

export const recommendationRule: Rule<InputFor['RECOMMENDATION'], OutputFor<'RECOMMENDATION'>> =
  (input, timestamp) => {
    const { completeness, identity, risk } = input
    const findings = [...completeness.findings, ...identity.findings, ...risk.findings]
    const confirmed = risk.confirmedViolation && risk.findings.some(item =>
      item.code === 'CONFIRMED_POLICY_VIOLATION' && item.policyReference === 'DEMO-01')
    const recommendation = confirmed ? 'REJECT' : specialistsAreClear(input) ? 'APPROVE' : 'MANUAL_REVIEW'
    const explanation = recommendation === 'REJECT' ? 'The synthetic fixture confirms demonstration policy DEMO-01.' :
      recommendation === 'APPROVE' ? 'Mandatory documents and comparable details passed; synthetic risk is low.' :
        'Missing, inconsistent, or uncertain evidence requires a reviewer.'
    const next = recommendation === 'APPROVE' ? 'Apply the configured simulation review policy.' : 'Review the cited findings.'
    return {
      ...common(findings, timestamp, explanation, next), agentName: 'RECOMMENDATION', recommendation,
      evidence: uniqueEvidence([...(findings.length ? findings.flatMap(item => item.evidence)
        : [completeness, identity, risk].flatMap(report => report.evidence))]),
      explanation, supportingFindingIds: findings.map(item => item.id), unresolvedIssues: findings.map(item => item.summary),
      nextSteps: [next]
    }
  }
