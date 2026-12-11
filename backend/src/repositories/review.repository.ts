import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { decodeJson, transaction } from '../database/connection.ts'
import { ApiError, now } from '../errors.ts'
import { assertTransition, awaitingHuman } from '../orchestration/workflow-state.ts'
import { agentOutput, inputByAgent } from '../schemas/contracts.ts'
import type {
  AgentExecution, AgentInput, AgentName, AgentOutput, AutonomyMode, DecisionRequest, HumanDecision, ReviewRun, WorkflowStatus
} from '../schemas/contracts.ts'
import { auditRepository } from './audit.repository.ts'

type ReviewRow = Omit<ReviewRun, 'requiresHumanReview'> & { requiresHumanReview: number }
type ExecutionRow = Omit<AgentExecution, 'input' | 'output'> & { input: string | null; output: string | null }
type RunPatch = Pick<ReviewRun, 'recommendation' | 'finalReason' | 'riskLevel' | 'finalOutcome'>

export function reviewRepository(db: DatabaseSync) {
  const audit = auditRepository(db)
  const select = `SELECT id, case_id caseId, autonomy_mode autonomyMode, workflow_status workflowStatus,
    recommendation, final_reason finalReason, risk_level riskLevel, requires_human_review requiresHumanReview,
    final_outcome finalOutcome, started_at startedAt, completed_at completedAt FROM review_runs`
  const getRow = db.prepare(select + ' WHERE id = ?')
  const hydrate = (row: ReviewRow): ReviewRun => ({ ...row, requiresHumanReview: row.requiresHumanReview === 1 })
  function get(id: string) {
    const row = getRow.get(id) as ReviewRow | undefined
    if (!row) throw new ApiError(404, 'REVIEW_NOT_FOUND', 'The review was not found.')
    return hydrate(row)
  }
  function list(caseId?: string) {
    const rows = caseId ? db.prepare(select + ' WHERE case_id = ? ORDER BY rowid DESC').all(caseId) :
      db.prepare(select + ' ORDER BY rowid DESC').all()
    return (rows as ReviewRow[]).map(hydrate)
  }
  function transition(run: ReviewRun, to: WorkflowStatus, patch: Partial<RunPatch> = {}) {
    assertTransition(run.workflowStatus, to)
    const next = { ...run, ...patch }
    const terminal = to === 'COMPLETED' || to === 'FAILED'
    const result = db.prepare(`UPDATE review_runs SET workflow_status = ?, recommendation = ?, final_reason = ?,
      risk_level = ?, requires_human_review = ?, final_outcome = ?, completed_at = ?
      WHERE id = ? AND workflow_status = ?`).run(to, next.recommendation, next.finalReason, next.riskLevel,
        Number(awaitingHuman(to)), next.finalOutcome, terminal ? now() : null, run.id, run.workflowStatus)
    if (result.changes !== 1) throw new ApiError(409, 'STATE_CONFLICT', 'The review state changed.')
    audit.append(run.id, 'WORKFLOW_TRANSITION', { from: run.workflowStatus, to, actor: 'SUPERVISOR' })
    return get(run.id)
  }
  function start(caseId: string, autonomyMode: AutonomyMode) {
    return transaction(db, () => {
      const active = db.prepare(`SELECT 1 FROM review_runs WHERE case_id = ?
        AND workflow_status IN ('PENDING','RUNNING','AWAITING_HUMAN_APPROVAL','AWAITING_EXCEPTION_REVIEW')`).get(caseId)
      if (active) throw new ApiError(409, 'ACTIVE_REVIEW_EXISTS', 'The case already has an active review.')
      const id = randomUUID()
      db.prepare(`INSERT INTO review_runs (id, case_id, autonomy_mode, workflow_status, started_at)
        VALUES (?, ?, ?, 'PENDING', ?)`).run(id, caseId, autonomyMode, now())
      audit.append(id, 'REVIEW_CREATED', { actor: 'SUPERVISOR', caseId, autonomyMode })
      return transition(get(id), 'RUNNING')
    })
  }
  function executeStart(runId: string, agent: AgentName, attempt: number, input: AgentInput | null, skipReason?: string) {
    return transaction(db, () => {
      const id = randomUUID()
      const date = now()
      const status = skipReason ? 'SKIPPED' : 'RUNNING'
      db.prepare(`INSERT INTO agent_executions
        (id, review_run_id, agent_name, execution_status, attempt_number, input_json, error_message, started_at, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, runId, agent, status, attempt,
          input ? JSON.stringify(input) : null, skipReason ?? null, date, skipReason ? date : null)
      audit.append(runId, skipReason ? 'AGENT_SKIPPED' : 'AGENT_STARTED',
        { actor: 'SUPERVISOR', agent, attempt, ...(skipReason ? { reason: skipReason } : {}) })
      return id
    })
  }
  function executeEnd(runId: string, id: string, agent: AgentName, attempt: number, result: AgentOutput | string) {
    transaction(db, () => {
      const failed = typeof result === 'string'
      const update = db.prepare(`UPDATE agent_executions SET execution_status = ?, output_json = ?, error_message = ?,
        completed_at = ? WHERE id = ? AND review_run_id = ? AND execution_status = 'RUNNING'`)
        .run(failed ? 'FAILED' : 'SUCCEEDED', failed ? null : JSON.stringify(result), failed ? result : null, now(), id, runId)
      if (update.changes !== 1) throw new Error('Agent execution is no longer running')
      audit.append(runId, failed ? 'AGENT_FAILED' : 'AGENT_SUCCEEDED',
        { actor: 'SUPERVISOR', agent, attempt, ...(failed ? { errorCode: result } : { findingIds: result.findings.map(item => item.id) }) })
    })
  }
  function route(runId: string, status: WorkflowStatus, patch: RunPatch, fallback: boolean) {
    return transaction(db, () => {
      const run = transition(get(runId), status, patch)
      audit.append(runId, 'RECOMMENDATION_RECORDED', {
        actor: 'SUPERVISOR', recommendation: patch.recommendation, explanation: patch.finalReason, fallback
      })
      audit.append(runId, 'AUTONOMY_ROUTED', {
        actor: 'SUPERVISOR', mode: run.autonomyMode, status, ...(patch.finalOutcome ? { simulatedOutcome: patch.finalOutcome } : {})
      })
      return run
    })
  }
  function fail(runId: string, reason: string) {
    transaction(db, () => {
      const run = get(runId)
      db.prepare(`UPDATE agent_executions SET execution_status = 'FAILED', error_message = ?, completed_at = ?
        WHERE review_run_id = ? AND execution_status IN ('PENDING','RUNNING')`).run(reason, now(), runId)
      transition(run, 'FAILED', { finalReason: reason })
      audit.append(runId, 'WORKFLOW_FAILED', { actor: 'SUPERVISOR', errorCode: reason })
    })
  }
  function recoverInterrupted() {
    const rows = db.prepare("SELECT id FROM review_runs WHERE workflow_status IN ('PENDING','RUNNING')").all() as { id: string }[]
    for (const row of rows) fail(row.id, 'WORKFLOW_INTERRUPTED')
  }
  function decide(runId: string, input: DecisionRequest) {
    return transaction(db, () => {
      const run = get(runId)
      if (!awaitingHuman(run.workflowStatus)) throw new ApiError(409, 'REVIEW_NOT_AWAITING_HUMAN', 'This review is not awaiting a human decision.')
      const id = randomUUID()
      db.prepare(`INSERT INTO human_decisions (id, review_run_id, decision, reviewer_name, comments, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`).run(id, runId, input.decision, input.reviewerName, input.comments, now())
      const next = input.decision === 'RETURN_FOR_REVIEW'
        ? transition(run, run.workflowStatus, { finalReason: input.comments })
        : transition(run, 'COMPLETED', { finalOutcome: input.decision, finalReason: input.comments })
      audit.append(runId, 'HUMAN_DECISION_RECORDED', { actor: 'REVIEWER', decisionId: id, decision: input.decision })
      return next
    })
  }
  function detail(id: string) {
    const run = get(id)
    const rows = db.prepare(`SELECT id, review_run_id reviewRunId, agent_name agentName,
      execution_status executionStatus, attempt_number attemptNumber, input_json input, output_json output,
      error_message errorMessage, started_at startedAt, completed_at completedAt
      FROM agent_executions WHERE review_run_id = ? ORDER BY rowid`).all(id) as ExecutionRow[]
    const executions: AgentExecution[] = rows.map(row => ({
      ...row, input: row.input ? inputByAgent[row.agentName].parse(decodeJson(row.input)) : null,
      output: row.output ? agentOutput.parse(decodeJson(row.output)) : null
    }))
    const decisions = db.prepare(`SELECT id, review_run_id reviewRunId, decision, reviewer_name reviewerName,
      comments, created_at createdAt FROM human_decisions WHERE review_run_id = ? ORDER BY rowid`).all(id) as HumanDecision[]
    return { ...run, executions, decisions, audit: audit.list(id) }
  }
  return { get, list, start, executeStart, executeEnd, route, fail, recoverInterrupted, decide, detail, audit }
}

export type ReviewRepository = ReturnType<typeof reviewRepository>
