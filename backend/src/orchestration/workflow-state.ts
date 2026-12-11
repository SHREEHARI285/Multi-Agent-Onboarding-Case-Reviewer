import { ApiError } from '../errors.ts'
import type { AutonomyMode, WorkflowStatus } from '../schemas/contracts.ts'

const transitions: Record<WorkflowStatus, readonly WorkflowStatus[]> = {
  PENDING: ['RUNNING', 'FAILED'],
  RUNNING: ['AWAITING_HUMAN_APPROVAL', 'AWAITING_EXCEPTION_REVIEW', 'COMPLETED', 'FAILED'],
  AWAITING_HUMAN_APPROVAL: ['AWAITING_HUMAN_APPROVAL', 'COMPLETED'],
  AWAITING_EXCEPTION_REVIEW: ['AWAITING_EXCEPTION_REVIEW', 'COMPLETED'],
  COMPLETED: [],
  FAILED: []
}

export function assertTransition(from: WorkflowStatus, to: WorkflowStatus) {
  if (!transitions[from].includes(to)) throw new ApiError(409, 'INVALID_WORKFLOW_TRANSITION', 'This workflow state does not allow the requested transition.')
}

export function awaitingHuman(status: WorkflowStatus) {
  return status === 'AWAITING_HUMAN_APPROVAL' || status === 'AWAITING_EXCEPTION_REVIEW'
}

export function applyAutonomy(mode: AutonomyMode, cleanApproval: boolean): WorkflowStatus {
  if (mode === 'HUMAN_APPROVAL_REQUIRED') return 'AWAITING_HUMAN_APPROVAL'
  return cleanApproval ? 'COMPLETED' : 'AWAITING_EXCEPTION_REVIEW'
}
