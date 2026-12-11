import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import express from 'express'
import type { ErrorRequestHandler, Request, Response } from 'express'
import helmet from 'helmet'
import type { z } from 'zod'
import { createAgents } from './agents/agents.ts'
import type { Agents } from './agents/agent.interface.ts'
import { MockAIProvider } from './ai/mock-ai.provider.ts'
import { ApiError } from './errors.ts'
import { createSupervisor } from './orchestration/supervisor.ts'
import type { WorkflowTiming } from './orchestration/retry-policy.ts'
import { caseRepository } from './repositories/case.repository.ts'
import { reviewRepository } from './repositories/review.repository.ts'
import { createCase, decisionRequest, reviewRequest, routeId } from './schemas/contracts.ts'

function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const validated = schema.safeParse(input)
  if (!validated.success) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed.',
      validated.error.issues.map(issue => ({ path: issue.path, message: issue.message })))
  }
  return validated.data
}
const idOf = (req: Request) => validate(routeId, req.params).id
function success(res: Response, data: unknown, status = 200) {
  res.status(status).json({ success: true, requestId: res.locals.requestId, data })
}

const errors: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) return next(error)
  const type = typeof error === 'object' && error !== null && 'type' in error ? error.type : undefined
  const safe = error instanceof ApiError ? error :
    type === 'entity.too.large' ? new ApiError(413, 'BODY_TOO_LARGE', 'The request body exceeds the size limit.') :
    type === 'entity.parse.failed' || error instanceof URIError ? new ApiError(400, 'INVALID_REQUEST', 'The request is malformed.') :
    type === 'encoding.unsupported' || type === 'charset.unsupported' ?
      new ApiError(415, 'UNSUPPORTED_ENCODING', 'The request uses an unsupported encoding.') :
      new ApiError(500, 'INTERNAL_ERROR', 'An unexpected server error occurred.')
  if (safe.status >= 500) console.error('BankGuard request failure', { requestId: res.locals.requestId, error })
  res.status(safe.status).json({
    success: false, requestId: res.locals.requestId,
    error: { code: safe.code, message: safe.message, ...(safe.details === undefined ? {} : { details: safe.details }) }
  })
}

export function createApp(db: DatabaseSync, options: { agents?: Agents; timing?: WorkflowTiming } = {}) {
  const app = express()
  const cases = caseRepository(db)
  const reviews = reviewRepository(db)
  const supervisor = createSupervisor(cases, reviews, options.agents ?? createAgents(new MockAIProvider()), options.timing)

  app.disable('x-powered-by')
  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID()
    res.setHeader('X-Request-Id', res.locals.requestId)
    res.setHeader('Cache-Control', 'no-store')
    next()
  })
  app.use(helmet())
  // Serve API calls same-origin through the frontend development proxy.
  app.use(express.json({ limit: '32kb' }))
  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get()
    success(res, { status: 'ok', provider: 'deterministic-mock', syntheticOnly: true })
  })
  app.get('/api/cases', (_req, res) => success(res, cases.list().map(item => {
    const { id, caseReference, customerName, customerType, createdAt, updatedAt } = item
    return { id, caseReference, customerName, customerType, createdAt, updatedAt,
      documentCount: item.documents.length, latestReview: reviews.list(id)[0] ?? null }
  })))
  app.get('/api/cases/:id', (req, res) => {
    const item = cases.get(idOf(req))
    success(res, { ...item, reviews: reviews.list(item.id) })
  })
  app.post('/api/cases', (req, res) => success(res, cases.insert(validate(createCase, req.body)), 201))
  app.get('/api/reviews', (_req, res) => success(res, reviews.list()))
  app.get('/api/reviews/:id', (req, res) => success(res, reviews.detail(idOf(req))))
  app.post('/api/cases/:id/reviews', async (req, res) => {
    const input = validate(reviewRequest, req.body)
    const run = await supervisor.start(idOf(req), input.autonomyMode)
    success(res, reviews.detail(run.id), 201)
  })
  app.post('/api/reviews/:id/decision', (req, res) => {
    const run = supervisor.decide(idOf(req), validate(decisionRequest, req.body))
    success(res, reviews.detail(run.id))
  })
  app.get('/api/reviews/:id/audit', (req, res) => {
    const run = reviews.get(idOf(req))
    success(res, reviews.audit.list(run.id))
  })
  app.use((_req, _res, next) => next(new ApiError(404, 'ROUTE_NOT_FOUND', 'The requested endpoint was not found.')))
  app.use(errors)
  return app
}
