import { execFile } from 'node:child_process'
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import request from 'supertest'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AgentError } from '../src/agents/agent.interface.ts'
import { createAgents } from '../src/agents/agents.ts'
import { MockAIProvider } from '../src/ai/mock-ai.provider.ts'
import { createApp } from '../src/app.ts'
import { openDatabase } from '../src/database/connection.ts'
import { seedDatabase } from '../src/database/seed.ts'
import { caseRepository } from '../src/repositories/case.repository.ts'
import { reviewRepository } from '../src/repositories/review.repository.ts'

let directory: string
let databaseFile: string
let db: ReturnType<typeof openDatabase>
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'bankguard-test-'))
  databaseFile = join(directory, 'test.sqlite')
  db = openDatabase(databaseFile)
})
afterEach(() => {
  db.close()
  unlinkSync(databaseFile)
  rmdirSync(directory)
})

it('preserves reviews, retries, evidence, decisions, and audit events after SQLite is reopened', async () => {
  seedDatabase(db)
  const agents = createAgents(new MockAIProvider())
  vi.spyOn(agents.DOCUMENT_COMPLETENESS, 'execute').mockRejectedValueOnce(new AgentError('TRANSIENT_PROVIDER'))
  const api = request(createApp(db, { agents }))
  const response = await api.post('/api/cases/CASE-003/reviews')
    .send({ autonomyMode: 'HUMAN_APPROVAL_REQUIRED' }).expect(201)
  const id = response.body.data.id
  const before = await api.post('/api/reviews/' + id + '/decision')
    .send({ decision: 'REJECT', reviewerName: 'Fictional QA Reviewer', comments: 'Reviewed fictional mismatch.' }).expect(200)

  db.close()
  db = openDatabase(databaseFile)
  seedDatabase(db)
  expect(caseRepository(db).list()).toHaveLength(6)
  expect(db.prepare('PRAGMA foreign_keys').get()).toMatchObject({ foreign_keys: 1 })
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  const reopened = await request(createApp(db)).get('/api/reviews/' + id).expect(200)
  expect(reopened.body.data).toEqual(before.body.data)
  expect(reopened.body.data).toMatchObject({ recommendation: 'MANUAL_REVIEW', finalOutcome: 'REJECT' })
  expect(reopened.body.data.audit).toContainEqual(expect.objectContaining({ eventType: 'AGENT_RETRY_SCHEDULED' }))
})

it('keeps a seeded reference from being silently replaced by a user-created case', () => {
  caseRepository(db).insert({
    caseReference: 'CASE-001', customerName: 'Fictional QA Collision', customerType: 'RETAIL',
    identityDetails: { name: 'Fictional QA Collision' }, addressDetails: { address: '1 Example Lane' },
    employmentDetails: {}, riskIndicators: { confirmedProhibitedActivity: false, unresolvedScreeningFlag: false },
    documents: []
  })
  expect(() => seedDatabase(db)).toThrow('The case reference already exists.')
  expect(caseRepository(db).get('CASE-001').customerName).toBe('Fictional QA Collision')
})

it('leaves active reviews intact when a second server cannot bind the port', async () => {
  seedDatabase(db)
  const repo = reviewRepository(db)
  const run = repo.start('CASE-001', 'HUMAN_APPROVAL_REQUIRED')
  const listener = createServer()
  try {
    await new Promise<void>((resolve, reject) => {
      listener.once('error', reject)
      listener.listen(0, '127.0.0.1', resolve)
    })
    const address = listener.address()
    if (!address || typeof address === 'string') throw new Error('Failed to open test listener')
    await expect(promisify(execFile)(process.execPath, [fileURLToPath(new URL('../src/server.ts', import.meta.url))], {
      env: { ...process.env, PORT: String(address.port), BANKGUARD_DB: databaseFile },
      timeout: 4000
    })).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('EADDRINUSE') })
    expect(repo.get(run.id).workflowStatus).toBe('RUNNING')
  } finally {
    listener.close()
  }
})
