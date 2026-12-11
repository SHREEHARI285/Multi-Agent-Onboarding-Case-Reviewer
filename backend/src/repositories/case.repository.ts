import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { decodeJson, transaction } from '../database/connection.ts'
import { ApiError, now } from '../errors.ts'
import { createCase, onboardingCase } from '../schemas/contracts.ts'
import type { CreateCase, OnboardingCase } from '../schemas/contracts.ts'

type CaseRow = {
  id: string; caseReference: string; customerName: string; customerType: string
  identityDetails: string; addressDetails: string; employmentDetails: string; riskIndicators: string
  createdAt: string; updatedAt: string
}
type DocumentRow = { id: string; caseId: string; documentType: string; documentReference: string
  documentData: string; verificationStatus: string; createdAt: string }

export function caseRepository(db: DatabaseSync) {
  const select = `SELECT id, case_reference caseReference, customer_name customerName, customer_type customerType,
    identity_details identityDetails, address_details addressDetails, employment_details employmentDetails,
    risk_indicators riskIndicators, created_at createdAt, updated_at updatedAt FROM onboarding_cases`
  const documents = db.prepare(`SELECT id, case_id caseId, document_type documentType, document_reference documentReference,
    document_data documentData, verification_status verificationStatus, created_at createdAt
    FROM case_documents WHERE case_id = ? ORDER BY rowid`)
  function read(row: CaseRow): OnboardingCase {
    return onboardingCase.parse({
      ...row,
      identityDetails: decodeJson(row.identityDetails), addressDetails: decodeJson(row.addressDetails),
      employmentDetails: decodeJson(row.employmentDetails), riskIndicators: decodeJson(row.riskIndicators),
      documents: (documents.all(row.id) as DocumentRow[]).map(doc => ({ ...doc, documentData: decodeJson(doc.documentData) }))
    })
  }
  const byId = db.prepare(select + ' WHERE id = ? OR case_reference = ?')
  const insertCase = db.prepare(`INSERT INTO onboarding_cases
    (id, case_reference, customer_name, customer_type, identity_details, address_details, employment_details,
     risk_indicators, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const insertDocument = db.prepare(`INSERT INTO case_documents
    (id, case_id, document_type, document_reference, document_data, verification_status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
  function get(id: string) {
    const row = byId.get(id, id) as CaseRow | undefined
    if (!row) throw new ApiError(404, 'CASE_NOT_FOUND', 'The case was not found.')
    return read(row)
  }
  function insert(candidate: CreateCase, id = randomUUID() as string, seed = false) {
    const input = createCase.parse(candidate)
    return transaction(db, () => {
      const existing = byId.get(input.caseReference, input.caseReference) as CaseRow | undefined
      if (existing) {
        if (seed && existing.id === id) return read(existing)
        throw new ApiError(409, 'CASE_REFERENCE_EXISTS', 'The case reference already exists.')
      }
      const date = now()
      insertCase.run(id, input.caseReference, input.customerName, input.customerType, JSON.stringify(input.identityDetails),
        JSON.stringify(input.addressDetails), JSON.stringify(input.employmentDetails), JSON.stringify(input.riskIndicators), date, date)
      for (const [index, doc] of input.documents.entries()) {
        insertDocument.run(seed ? id + '-DOC-' + (index + 1) : randomUUID(), id, doc.documentType, doc.documentReference,
          JSON.stringify(doc.documentData), doc.verificationStatus, date)
      }
      return get(id)
    })
  }
  return { get, insert, list: () => (db.prepare(select + ' ORDER BY case_reference').all() as CaseRow[]).map(read) }
}

export type CaseRepository = ReturnType<typeof caseRepository>
