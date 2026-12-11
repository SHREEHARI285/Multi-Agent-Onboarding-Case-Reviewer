import { AlertCircle, Inbox, LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import type { AutonomyMode, ReviewRun } from './api'

export const modes: Record<AutonomyMode, { label: string; description: string }> = {
  HUMAN_APPROVAL_REQUIRED: { label: 'Human approval required', description: 'Every recommendation waits for a reviewer decision.' },
  HUMAN_REVIEW_ON_EXCEPTION: { label: 'Human review only on exception', description: 'Clean simulated approvals complete automatically. Exceptions go to a reviewer.' }
}

const labels: Record<string, string> = {
  SME: 'SME', AWAITING_HUMAN_APPROVAL: 'Awaiting human approval', AWAITING_EXCEPTION_REVIEW: 'Awaiting exception review',
  APPROVE: 'Approve', REJECT: 'Reject', MANUAL_REVIEW: 'Manual review', UNREVIEWED: 'Unreviewed'
}
export const label = (value: string) => labels[value] ?? value.toLowerCase().replaceAll('_', ' ').replace(/^./, char => char.toUpperCase())
export const date = (value: string | null) => value
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'
export const awaiting = (run: ReviewRun) => run.workflowStatus === 'AWAITING_HUMAN_APPROVAL' || run.workflowStatus === 'AWAITING_EXCEPTION_REVIEW'
export const active = (run: ReviewRun) => awaiting(run) || run.workflowStatus === 'PENDING' || run.workflowStatus === 'RUNNING'

export function Badge({ value }: { value: string | null }) {
  const tone = !value ? 'neutral' : ({
    APPROVE: 'green', COMPLETED: 'green', SUCCEEDED: 'green', LOW: 'green', CLEAR: 'green', VERIFIED: 'green',
    REJECT: 'red', FAILED: 'red', HIGH: 'red', INVALID: 'red',
    MANUAL_REVIEW: 'amber', AWAITING_HUMAN_APPROVAL: 'amber', AWAITING_EXCEPTION_REVIEW: 'amber', MEDIUM: 'amber',
    ISSUES_FOUND: 'amber', INCONCLUSIVE: 'amber', UNVERIFIED: 'amber', RUNNING: 'blue', SME: 'blue'
  } as Record<string, string>)[value] ?? 'neutral'
  return <span className={'badge ' + tone}><span className="badge-dot" />{value ? label(value) : '—'}</span>
}
export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{actions && <div className="actions">{actions}</div>}</div>
}
export function Panel({ title, description, actions, children, className = '' }: {
  title: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string
}) {
  return <section className={'panel ' + className}><div className="panel-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{actions}</div>{children}</section>
}
export function Loading({ text = 'Loading…' }: { text?: string }) {
  return <div className="feedback" role="status"><LoaderCircle className="spin" size={18} />{text}</div>
}
export function ErrorNotice({ error, retry }: { error: string; retry?: () => void }) {
  return <div className="feedback error" role="alert"><AlertCircle size={18} /><span>{error}</span>{retry && <button className="button secondary small" onClick={retry}>Try again</button>}</div>
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="feedback empty"><Inbox size={22} />{children}</div>
}
export function JsonDetails({ title, value }: { title: string; value: unknown }) {
  return <details className="json-details"><summary>{title}</summary><pre>{JSON.stringify(value, null, 2)}</pre></details>
}
export function navigate(page: string, id?: string) {
  window.location.hash = '/' + page + (id ? '/' + encodeURIComponent(id) : '')
}
export const path = (page: string, id?: string) => '#/' + page + (id ? '/' + encodeURIComponent(id) : '')
