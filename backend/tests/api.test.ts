import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { AgentError } from '../src/agents/agent.interface.ts'
import { createAgents } from '../src/agents/agents.ts'
import { MockAIProvider } from '../src/ai/mock-ai.provider.ts'
import { createApp } from '../src/app.ts'
import { openDatabase } from '../src/database/connection.ts'
import { seedDatabase } from '../src/database/seed.ts'
import { assertTransition } from '../src/orchestration/workflow-state.ts'
import { reviewRepository } from '../src/repositories/review.repository.ts'

const mandatory = { autonomyMode: 'HUMAN_APPROVAL_REQUIRED' } as const
const exception = { autonomyMode: 'HUMAN_REVIEW_ON_EXCEPTION' } as const
const decision = { decision: 'APPROVE', reviewerName: 'Demo Reviewer', comments: 'Reviewed the evidence.' }
let db: ReturnType<typeof openDatabase>
beforeEach(() => {
  db = openDatabase(':memory:')
  seedDatabase(db)
})
afterEach(() => db.close())

describe('review API', () => {
  it('reports health, provides request IDs and security headers, and rejects invalid requests', async () => {
    const api = request(createApp(db))
    const health = await api.get('/api/health').expect(200)
    expect(health.body.data).toEqual({ status: 'ok', provider: 'deterministic-mock', syntheticOnly: true })
    expect(health.headers['x-request-id']).toBe(health.body.requestId)
    expect(health.headers['x-content-type-options']).toBe('nosniff')
    await api.get('/api/cases/UNKNOWN').expect(404)
    await api.get('/api/cases/invalid%20identifier').expect(400)
    await api.get('/api/reviews/' + 'a'.repeat(81)).expect(400)
    await api.get('/api/missing').expect(404)
    const error = await api.post('/api/cases/CASE-001/reviews').send({ autonomyMode: 'ALWAYS' }).expect(400)
    expect(error.body).toMatchObject({ success: false, error: { code: 'VALIDATION_ERROR' }, requestId: expect.any(String) })
    await api.post('/api/cases').set('Content-Type', 'application/json').send('{').expect(400)
    await api.post('/api/cases').send({ value: 'x'.repeat(33000) }).expect(413)
  })

  it('seeds idempotently and creates a validated case with relational documents', async () => {
    const api = request(createApp(db))
    seedDatabase(db)
    const cases = await api.get('/api/cases').expect(200)
    expect(cases.body.data).toHaveLength(6)
    expect(cases.body.data[0]).toMatchObject({ caseReference: 'CASE-001', documentCount: 2 })
    const original = (await api.get('/api/cases/CASE-001').expect(200)).body.data
    const { caseReference, customerName, customerType, identityDetails, addressDetails, employmentDetails, riskIndicators } = original
    const docs = original.documents.map(({ documentType, documentReference, documentData, verificationStatus }:
      { documentType: string; documentReference: string; documentData: object; verificationStatus: string }) =>
      ({ documentType, documentReference, documentData, verificationStatus }))
    const input = { caseReference: caseReference + '-NEW', customerName, customerType, identityDetails, addressDetails,
      employmentDetails, riskIndicators, documents: docs }
    const created = await api.post('/api/cases').send(input).expect(201)
    expect(created.body.data.documents).toHaveLength(2)
    await api.post('/api/cases').send(input).expect(409)
    await api.post('/api/cases').send({ ...input, identityDetails: { name: customerName, identifier: '123456789000' } }).expect(400)
  })

  it('requires a human in mandatory mode and keeps returned reviews open until one final decision', async () => {
    const api = request(createApp(db))
    const created = await api.post('/api/cases/CASE-001/reviews').send(mandatory).expect(201)
    const { id } = created.body.data
    expect(created.body.data).toMatchObject({ workflowStatus: 'AWAITING_HUMAN_APPROVAL', recommendation: 'APPROVE',
      finalOutcome: null, requiresHumanReview: true })
    await api.post('/api/cases/CASE-001/reviews').send(mandatory).expect(409)
    await api.post('/api/reviews/' + id + '/decision').send({ ...decision, comments: ' ' }).expect(400)
    await api.post('/api/reviews/' + id + '/decision').send({ ...decision, decision: 'UNKNOWN' }).expect(400)
    const returned = await api.post('/api/reviews/' + id + '/decision').send({ ...decision, decision: 'RETURN_FOR_REVIEW' }).expect(200)
    expect(returned.body.data).toMatchObject({ workflowStatus: 'AWAITING_HUMAN_APPROVAL', finalOutcome: null })
    const finished = await api.post('/api/reviews/' + id + '/decision').send({ ...decision, decision: 'REJECT' }).expect(200)
    expect(finished.body.data).toMatchObject({ workflowStatus: 'COMPLETED', recommendation: 'APPROVE', finalOutcome: 'REJECT' })
    await api.post('/api/reviews/' + id + '/decision').send(decision).expect(409)
    const persisted = await api.get('/api/reviews/' + id).expect(200)
    expect(persisted.body.data.decisions.map((item: { decision: string }) => item.decision)).toEqual(['RETURN_FOR_REVIEW', 'REJECT'])
    const audit = await api.get('/api/reviews/' + id + '/audit').expect(200)
    expect(audit.body.data.filter((item: { eventType: string }) => item.eventType === 'HUMAN_DECISION_RECORDED')).toHaveLength(2)
    const list = await api.get('/api/reviews').expect(200)
    expect(list.body.data[0].id).toBe(id)
  })

  it.each([
    ['CASE-001', 'APPROVE', 'COMPLETED'], ['CASE-002', 'MANUAL_REVIEW', 'AWAITING_EXCEPTION_REVIEW'],
    ['CASE-003', 'MANUAL_REVIEW', 'AWAITING_EXCEPTION_REVIEW'], ['CASE-004', 'REJECT', 'AWAITING_EXCEPTION_REVIEW'],
    ['CASE-005', 'APPROVE', 'COMPLETED'], ['CASE-006', 'MANUAL_REVIEW', 'AWAITING_EXCEPTION_REVIEW']
  ])('routes %s to %s / %s in exception mode', async (caseId, recommendation, workflowStatus) => {
    const api = request(createApp(db))
    const res = await api.post('/api/cases/' + caseId + '/reviews').send(exception).expect(201)
    expect(res.body.data).toMatchObject({ recommendation, workflowStatus, finalOutcome: workflowStatus === 'COMPLETED' ? 'APPROVE' : null })
    expect(res.body.data.executions.map((execution: { executionStatus: string }) => execution.executionStatus)).toEqual(Array(4).fill('SUCCEEDED'))
    if (workflowStatus === 'COMPLETED') await api.post('/api/reviews/' + res.body.data.id + '/decision').send(decision).expect(409)
  })

  it('passes each validated dependency to the appropriate agent', async () => {
    const agents = createAgents(new MockAIProvider())
    const identity = vi.spyOn(agents.IDENTITY_CONSISTENCY, 'execute')
    const risk = vi.spyOn(agents.RISK_INDICATOR, 'execute')
    const recommendation = vi.spyOn(agents.RECOMMENDATION, 'execute')
    const api = request(createApp(db, { agents }))
    const response = await api.post('/api/cases/CASE-002/reviews').send(exception).expect(201)
    const [completeness, identityExecution, riskExecution] = response.body.data.executions
    expect(identity.mock.calls[0][0].completeness).toEqual(completeness.output)
    expect(risk.mock.calls[0][0]).toMatchObject({ completeness: completeness.output, identity: identityExecution.output })
    expect(recommendation.mock.calls[0][0]).toEqual({ completeness: completeness.output, identity: identityExecution.output, risk: riskExecution.output })
  })

  it('retries exactly once for an explicitly transient failure', async () => {
    const agents = createAgents(new MockAIProvider())
    const spy = vi.spyOn(agents.DOCUMENT_COMPLETENESS, 'execute').mockRejectedValueOnce(new AgentError('TRANSIENT_PROVIDER'))
    const response = await request(createApp(db, { agents })).post('/api/cases/CASE-001/reviews').send(exception).expect(201)
    expect(spy).toHaveBeenCalledTimes(2)
    expect(response.body.data.workflowStatus).toBe('COMPLETED')
    expect(response.body.data.executions.slice(0, 2)).toMatchObject([
      { executionStatus: 'FAILED', attemptNumber: 1, errorMessage: 'TRANSIENT_PROVIDER' },
      { executionStatus: 'SUCCEEDED', attemptNumber: 2 }
    ])
    expect(response.body.data.audit).toContainEqual(expect.objectContaining({ eventType: 'AGENT_RETRY_SCHEDULED' }))
  })

  it('preserves partial findings and skips dependencies after permanent invalid output', async () => {
    const agents = createAgents(new MockAIProvider())
    const execute = agents.IDENTITY_CONSISTENCY.execute
    const spy = vi.spyOn(agents.IDENTITY_CONSISTENCY, 'execute').mockImplementation(async (input, context) => ({
      ...await execute(input, context), evidence: [{ source: 'DOCUMENT', documentId: 'NOT-A-CASE-DOCUMENT', field: 'verificationStatus' }]
    }))
    const response = await request(createApp(db, { agents })).post('/api/cases/CASE-002/reviews').send(exception).expect(201)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(response.body.data).toMatchObject({ recommendation: 'MANUAL_REVIEW', workflowStatus: 'AWAITING_EXCEPTION_REVIEW',
      finalOutcome: null, executions: [
        { executionStatus: 'SUCCEEDED', output: { missingDocuments: ['ADDRESS_PROOF'] } },
        { executionStatus: 'FAILED', errorMessage: 'INVALID_OUTPUT' },
        { executionStatus: 'SKIPPED' }, { executionStatus: 'SKIPPED' }
      ] })
  })

  it('routes a thrown permanent agent error to human review without retrying', async () => {
    const agents = createAgents(new MockAIProvider())
    const failing = vi.spyOn(agents.RISK_INDICATOR, 'execute').mockRejectedValue(new Error('private provider failure'))
    const response = await request(createApp(db, { agents })).post('/api/cases/CASE-003/reviews').send(exception).expect(201)
    expect(failing).toHaveBeenCalledOnce()
    expect(response.text).not.toContain('private provider failure')
    expect(response.body.data).toMatchObject({
      recommendation: 'MANUAL_REVIEW', workflowStatus: 'AWAITING_EXCEPTION_REVIEW', finalOutcome: null,
      executions: [
        { executionStatus: 'SUCCEEDED' },
        { executionStatus: 'SUCCEEDED', output: { mismatchedFields: ['NAME'] } },
        { executionStatus: 'FAILED', errorMessage: 'AGENT_FAILURE' },
        { executionStatus: 'SKIPPED' }
      ]
    })
  })

  it('persists only one final decision for overlapping requests', async () => {
    const api = request(createApp(db))
    const run = (await api.post('/api/cases/CASE-001/reviews').send(mandatory).expect(201)).body.data
    const path = '/api/reviews/' + run.id + '/decision'
    const results = await Promise.all([api.post(path).send(decision), api.post(path).send({ ...decision, decision: 'REJECT' })])
    expect(results.map(result => result.status).sort()).toEqual([200, 409])
    const detail = await api.get('/api/reviews/' + run.id).expect(200)
    expect(detail.body.data.decisions).toHaveLength(1)
  })

  it('bounds unresponsive agents and aborts both timed-out attempts', async () => {
    const agents = createAgents(new MockAIProvider())
    const aborts = vi.fn()
    const spy = vi.spyOn(agents.DOCUMENT_COMPLETENESS, 'execute').mockImplementation((_input, { signal }) => {
      signal.addEventListener('abort', aborts, { once: true })
      return new Promise(() => {})
    })
    const response = await request(createApp(db, { agents, timing: { attemptMs: 10, workflowMs: 200 } }))
      .post('/api/cases/CASE-001/reviews').send(mandatory).expect(201)
    expect(spy).toHaveBeenCalledTimes(2)
    expect(aborts).toHaveBeenCalledTimes(2)
    expect(response.body.data).toMatchObject({ recommendation: 'MANUAL_REVIEW', workflowStatus: 'AWAITING_HUMAN_APPROVAL', finalOutcome: null })
  })

  it('rejects structurally invalid agent output without retrying', async () => {
    const agents = createAgents(new MockAIProvider())
    const execute = agents.DOCUMENT_COMPLETENESS.execute
    const spy = vi.spyOn(agents.DOCUMENT_COMPLETENESS, 'execute').mockImplementation(async (input, context) => ({
      ...await execute(input, context), completenessPercentage: 101
    }))
    const response = await request(createApp(db, { agents })).post('/api/cases/CASE-001/reviews').send(exception).expect(201)
    expect(spy).toHaveBeenCalledOnce()
    expect(response.body.data).toMatchObject({
      recommendation: 'MANUAL_REVIEW', workflowStatus: 'AWAITING_EXCEPTION_REVIEW', finalOutcome: null,
      executions: [{ executionStatus: 'FAILED', errorMessage: 'INVALID_OUTPUT' },
        { executionStatus: 'SKIPPED' }, { executionStatus: 'SKIPPED' }, { executionStatus: 'SKIPPED' }]
    })
  })

  it('does not auto-approve a recommendation that omits validated evidence', async () => {
    const agents = createAgents(new MockAIProvider())
    const execute = agents.RECOMMENDATION.execute
    vi.spyOn(agents.RECOMMENDATION, 'execute').mockImplementation(async (input, context) => ({
      ...await execute(input, context), evidence: []
    }))
    const response = await request(createApp(db, { agents })).post('/api/cases/CASE-001/reviews').send(exception).expect(201)
    expect(response.body.data).toMatchObject({
      recommendation: 'MANUAL_REVIEW', workflowStatus: 'AWAITING_EXCEPTION_REVIEW', finalOutcome: null,
      executions: [{ executionStatus: 'SUCCEEDED' }, { executionStatus: 'SUCCEEDED' },
        { executionStatus: 'SUCCEEDED' }, { executionStatus: 'FAILED', errorMessage: 'INVALID_OUTPUT' }]
    })
  })

  it('records a workflow failure and returns a safe error when persisting an agent output fails', async () => {
    db.exec(`CREATE TRIGGER break_success BEFORE UPDATE ON agent_executions
      WHEN NEW.execution_status = 'SUCCEEDED' BEGIN SELECT RAISE(ABORT, 'internal test detail'); END;`)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const api = request(createApp(db))
      const result = await api.post('/api/cases/CASE-001/reviews').send(exception).expect(500)
      expect(result.body.error.code).toBe('WORKFLOW_FAILURE')
      expect(result.text).not.toContain('internal test detail')
      const recorded = await api.get('/api/reviews/' + result.body.error.details.reviewId).expect(200)
      expect(recorded.body.data).toMatchObject({ workflowStatus: 'FAILED', finalOutcome: null,
        executions: [{ executionStatus: 'FAILED', errorMessage: 'WORKFLOW_FAILURE' }] })
      expect(recorded.body.data.audit).toContainEqual(expect.objectContaining({ eventType: 'WORKFLOW_FAILED' }))
      expect(log).toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  })

  it('handles interrupted workflow recovery while preserving human review state', async () => {
    const api = request(createApp(db))
    const waiting = (await api.post('/api/cases/CASE-002/reviews').send(mandatory).expect(201)).body.data
    const reviews = reviewRepository(db)
    const interrupted = reviews.start('CASE-001', exception.autonomyMode)
    reviews.executeStart(interrupted.id, 'DOCUMENT_COMPLETENESS', 1, null)
    reviews.recoverInterrupted()
    expect(reviews.detail(interrupted.id)).toMatchObject({ workflowStatus: 'FAILED',
      executions: [{ executionStatus: 'FAILED', errorMessage: 'WORKFLOW_INTERRUPTED' }] })
    expect(reviews.get(waiting.id).workflowStatus).toBe('AWAITING_HUMAN_APPROVAL')
    await api.post('/api/cases/CASE-001/reviews').send(exception).expect(201)
    expect(() => assertTransition('COMPLETED', 'RUNNING')).toThrow()
    expect(() => assertTransition('PENDING', 'COMPLETED')).toThrow()
  })
})
