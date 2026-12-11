import { ArrowLeft, ArrowRight, ClipboardCopy, Clock3, Download, Play, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, messageOf } from './api'
import type { AgentName, AuditEvent, AutonomyMode, CaseDetail, CaseSummary, DecisionRequest, EvidenceReference, ReviewDetail, ReviewRun } from './api'
import { CaseEvidence } from './Cases'
import { useResource } from './data'
import { active, awaiting, Badge, date, Empty, ErrorNotice, JsonDetails, label, Loading, modes, navigate, PageHeader, Panel, path } from './ui'

const agents: Record<AgentName, { name: string; responsibility: string }> = {
  DOCUMENT_COMPLETENESS: { name: 'Document Completeness Agent', responsibility: 'Checks required synthetic documents and their recorded verification status.' },
  IDENTITY_CONSISTENCY: { name: 'Identity Consistency Agent', responsibility: 'Compares structured customer claims against the available document records.' },
  RISK_INDICATOR: { name: 'Risk Indicator Agent', responsibility: 'Evaluates declared demonstration flags and unresolved checks.' },
  RECOMMENDATION: { name: 'Recommendation Agent', responsibility: 'Consolidates validated findings into a simulated recommendation.' }
}

export function Workspace({ id, cases, cached, onReview }: {
  id?: string; cases: CaseSummary[]; cached?: CaseDetail; onReview: (run: ReviewDetail) => void
}) {
  const [mode, setMode] = useState<AutonomyMode>('HUMAN_APPROVAL_REQUIRED')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const resource = useResource(id, api.case, cached)
  const item = resource.value
  const latest = cases.find(entry => entry.id === id)?.latestReview ?? item?.reviews[0]
  async function run(event: FormEvent) {
    event.preventDefault()
    if (!item || busy || (latest && active(latest))) return
    setBusy(true)
    setError('')
    try {
      const review = await api.start(item.id, mode)
      onReview(review)
      navigate('history', review.id)
    } catch (failure) {
      setError(messageOf(failure))
    } finally {
      setBusy(false)
    }
  }
  return <>
    <PageHeader title="Review Workspace" description="Select a synthetic case, inspect its evidence, and run a multi-agent review." />
    <Panel title="Configure review">
      <form className="stack padded" onSubmit={run}>
        <label>Onboarding case<select value={id ?? ''} onChange={event => navigate('workspace', event.target.value || undefined)} disabled={busy}>
          <option value="">Select an onboarding case</option>
          {cases.map(entry => <option key={entry.id} value={entry.id}>{entry.caseReference} · {entry.customerName}</option>)}
        </select></label>
        <fieldset className="mode-fieldset" disabled={busy}><legend>Autonomy mode</legend>
          <div className="choice-grid">{(Object.entries(modes) as [AutonomyMode, (typeof modes)[AutonomyMode]][]).map(([value, modeInfo]) =>
            <label className={`choice ${mode === value ? 'selected' : ''}`} key={value}>
              <input type="radio" name="autonomy-mode" value={value} checked={mode === value} onChange={() => setMode(value)} />
              <span><strong>{modeInfo.label}</strong><small>{modeInfo.description}</small></span>
            </label>
          )}</div>
        </fieldset>
        {error && <ErrorNotice error={error} />}
        {busy && <Loading text="Review running. The recorded agent timeline will appear when the backend responds." />}
        {latest && active(latest) && <div className="feedback"><Clock3 size={17} />This case already has an active review.
          <a className="text-link" href={path('history', latest.id)}>Open review <ArrowRight size={14} /></a></div>}
        <div className="actions"><button type="submit" className="button primary" disabled={!item || busy || Boolean(latest && active(latest))}><Play size={16} />{busy ? 'Review running…' : 'Start multi-agent review'}</button></div>
      </form>
    </Panel>
    {resource.error ? <ErrorNotice error={resource.error} retry={resource.retry} /> : item ? <CaseEvidence item={item} /> :
      id ? <Loading text="Loading case evidence…" /> : <Empty>Choose a case to inspect its profile and documents.</Empty>}
  </>
}

function Evidence({ entries }: { entries: EvidenceReference[] }) {
  function description(entry: EvidenceReference) {
    return entry.source === 'CASE' ? 'Case · ' + entry.field : 'Document ' + entry.documentId + ' · ' + entry.field
  }
  const unique = [...new Set(entries.map(description))]
  if (!unique.length) return <p className="muted">No evidence references were recorded.</p>
  return <ul className="evidence-refs">{unique.map(entry => <li key={entry}><code>{entry}</code></li>)}</ul>
}

function Timeline({ run }: { run: ReviewDetail }) {
  return <Panel title="Agent execution timeline" description="Execution status shows whether the agent ran successfully. Findings show what it discovered.">
    <ol className="timeline padded">{(Object.entries(agents) as [AgentName, (typeof agents)[AgentName]][]).map(([agent, meta]) => {
      const attempts = run.executions.filter(execution => execution.agentName === agent)
      const latest = attempts.at(-1)
      const retries = run.audit.filter(event => event.eventType === 'AGENT_RETRY_SCHEDULED' && event.eventDetails.agent === agent)
      return <li key={agent} className="timeline-item">
        <span className="timeline-point" aria-hidden="true" />
        <div className="timeline-heading"><div><h3>{meta.name}</h3><p>{meta.responsibility}</p></div>
          {latest ? <Badge value={latest.executionStatus} /> : <span className="badge neutral">No recorded execution</span>}</div>
        <p className="muted">{attempts.filter(attempt => attempt.executionStatus !== 'SKIPPED').length} recorded attempts</p>
        {attempts.map(attempt => <div key={attempt.id} className="attempt">
          <div className="attempt-header"><strong>{attempt.executionStatus === 'SKIPPED' ? 'Dependency skipped' : 'Attempt ' + attempt.attemptNumber}</strong><Badge value={attempt.executionStatus} /></div>
          <dl className="property-grid execution-times">
            <div><dt>Started</dt><dd>{date(attempt.startedAt)}</dd></div><div><dt>Completed</dt><dd>{date(attempt.completedAt)}</dd></div>
            <div><dt>Duration</dt><dd>{attempt.completedAt ? Math.max(0, Date.parse(attempt.completedAt) - Date.parse(attempt.startedAt)) + ' ms' : '—'}</dd></div>
          </dl>
          {attempt.errorMessage && <p className="attempt-error">{label(attempt.errorMessage)}</p>}
          {attempt.output && <>
            <div className="inline"><Badge value={attempt.output.status} /><span className="muted">Severity</span><Badge value={attempt.output.severity} /></div>
            <p>{attempt.output.summary}</p>
            {attempt.output.findings.length > 0 && <ul className="finding-list">{attempt.output.findings.map(finding => <li key={finding.id}>
              <div className="inline"><Badge value={finding.severity} /><strong>{finding.summary}</strong></div>
              <small>{label(finding.code)}{finding.policyReference ? ' · ' + finding.policyReference : ''}</small>
              <Evidence entries={finding.evidence} />
            </li>)}</ul>}
            {!attempt.output.findings.length && <><p className="muted">No findings recorded.</p>
              {attempt.output.evidence.length > 0 && <Evidence entries={attempt.output.evidence} />}</>}
            <p><strong>Next action</strong> · {attempt.output.recommendedNextAction}</p>
          </>}
          {attempt.input && <JsonDetails title="Agent input" value={attempt.input} />}
          {attempt.output && <JsonDetails title="Agent output" value={attempt.output} />}
        </div>)}
        {retries.map(event => <p key={event.id} className="muted inline"><Clock3 size={15} /> Retry scheduled at {date(event.createdAt)}</p>)}
      </li>
    })}</ol>
  </Panel>
}

function DecisionForm({ run, onReview }: { run: ReviewDetail; onReview: (run: ReviewDetail) => void }) {
  const [reviewerName, setReviewerName] = useState('')
  const [decision, setDecision] = useState<DecisionRequest['decision'] | ''>('')
  const [comments, setComments] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const valid = Boolean(decision && reviewerName.trim() && comments.trim())
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !valid || !decision || !awaiting(run)) return
    setError('')
    setBusy(true)
    try {
      const updated = await api.decide(run.id, { decision, reviewerName: reviewerName.trim(), comments: comments.trim() })
      setDecision('')
      setComments('')
      setNotice('Decision recorded. The review remains open.')
      onReview(updated)
    } catch (failure) {
      setError(messageOf(failure))
    } finally {
      setBusy(false)
    }
  }
  return <Panel title="Human decision" description="Record your simulated disposition and its justification.">
    <form className="padded stack" onSubmit={submit}>
      {error && <ErrorNotice error={error} />}{notice && <p className="feedback" role="status">{notice}</p>}
      <fieldset className="form-grid no-border" disabled={busy}>
        <label>Reviewer name<input required maxLength={100} value={reviewerName} onChange={event => setReviewerName(event.target.value)} /></label>
        <label>Decision<select required value={decision} onChange={event => setDecision(event.target.value as DecisionRequest['decision'] | '')}>
          <option value="">Select a decision</option>
          {['APPROVE', 'REJECT', 'RETURN_FOR_REVIEW'].map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select></label>
        <label className="wide">Justification<textarea required maxLength={2000} rows={3} value={comments} onChange={event => setComments(event.target.value)} /></label>
      </fieldset>
      <div><button className="button primary" type="submit" disabled={!valid || busy}>{busy ? 'Submitting…' : 'Submit decision'}</button></div>
    </form>
  </Panel>
}

const eventNames: Record<string, string> = {
  REVIEW_CREATED: 'Review created', AGENT_STARTED: 'Agent execution started', AGENT_SUCCEEDED: 'Agent execution completed',
  AGENT_RETRY_SCHEDULED: 'Retry scheduled', AGENT_FAILED: 'Agent execution failed', AGENT_SKIPPED: 'Dependent agent skipped',
  RECOMMENDATION_RECORDED: 'Recommendation recorded', HUMAN_DECISION_RECORDED: 'Human decision submitted',
  WORKFLOW_FAILED: 'Workflow failed'
}
function eventName(event: AuditEvent) {
  if (event.eventType === 'WORKFLOW_TRANSITION') {
    const status = event.eventDetails.to
    return status === 'RUNNING' ? 'Review started' : status === 'COMPLETED' ? 'Workflow completed' :
      status === 'AWAITING_EXCEPTION_REVIEW' || status === 'AWAITING_HUMAN_APPROVAL' ?
        (status === event.eventDetails.from ? 'Review returned' : 'Human review required') : 'Workflow state changed'
  }
  return eventNames[event.eventType] ?? label(event.eventType)
}
export function AuditEvents({ events }: { events: AuditEvent[] }) {
  if (!events.length) return <Empty>No audit events have been recorded.</Empty>
  return <ol className="audit-list">{events.map(event => <li key={event.id}>
    <div className="audit-row"><span className="audit-icon"><Clock3 size={15} /></span>
      <div><strong>{eventName(event)}</strong>
        {typeof event.eventDetails.agent === 'string' && <small>{agents[event.eventDetails.agent as AgentName]?.name ?? event.eventDetails.agent}</small>}
      </div><time dateTime={event.createdAt}>{date(event.createdAt)}</time>
    </div>
    <JsonDetails title="Event details" value={event.eventDetails} />
  </li>)}</ol>
}

export function ReportActions({ run, item }: { run: ReviewDetail; item?: CaseSummary }) {
  const [notice, setNotice] = useState('')
  async function copy() {
    const summary = [
      'BankGuard AI — synthetic review', 'Case: ' + (item?.caseReference ?? run.caseId), 'Review: ' + run.id,
      'Recommendation: ' + (run.recommendation ? label(run.recommendation) : 'Unavailable'),
      'Workflow: ' + label(run.workflowStatus), 'Simulated final outcome: ' + (run.finalOutcome ? label(run.finalOutcome) : 'Pending')
    ].join('\n')
    try {
      await navigator.clipboard.writeText(summary)
      setNotice('Review summary copied.')
    } catch {
      setNotice('Clipboard access was unavailable. You can download the JSON report.')
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ synthetic: true, provider: 'deterministic-mock', case: item, review: run }, null, 2)], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'bankguard-review-' + run.id + '.json'
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice('JSON report download requested.')
  }
  return <div className="report-actions"><div className="actions">
    <button className="button secondary small" onClick={copy}><ClipboardCopy size={15} /> Copy summary</button>
    <button className="button secondary small" onClick={download}><Download size={15} /> Download JSON</button>
  </div>{notice && <span className="muted" role="status">{notice}</span>}</div>
}

export function ReviewView({ run, item, onReview }: { run: ReviewDetail; item?: CaseSummary; onReview: (run: ReviewDetail) => void }) {
  const result = run.executions.find(execution => execution.output?.agentName === 'RECOMMENDATION')?.output
  const recommendation = result?.agentName === 'RECOMMENDATION' ? result : undefined
  const decision = run.decisions.at(-1)
  const auto = run.workflowStatus === 'COMPLETED' && run.finalOutcome === 'APPROVE' && !run.decisions.length
  const partialEvidence = run.executions.flatMap(execution => execution.output?.evidence ?? [])
  return <>
    <a className="text-link back" href={path('history')}><ArrowLeft size={16} /> Review history</a>
    <PageHeader title={item ? `Review · ${item.caseReference}` : 'Review details'}
      description={`${item?.customerName ?? run.caseId} · ${modes[run.autonomyMode].label} · ${date(run.startedAt)}`}
      actions={<ReportActions run={run} item={item} />} />
    <Panel title="AI recommendation" description="Simulated recommendation and workflow outcome" actions={<ShieldCheck size={22} className="accent" />}>
      <div className="padded stack">
        <dl className="property-grid summary-grid">
          <div><dt>Original recommendation</dt><dd><Badge value={run.recommendation} /></dd></div>
          <div><dt>Workflow status</dt><dd><Badge value={run.workflowStatus} /></dd></div>
          <div><dt>Risk level</dt><dd><Badge value={run.riskLevel} /></dd></div>
          <div><dt>Human action required</dt><dd>{run.requiresHumanReview ? 'Yes' : 'No'}</dd></div>
          <div><dt>Simulated final outcome</dt><dd><Badge value={run.finalOutcome} /></dd></div>
        </dl>
        <div className="inline muted">Review ID <code>{run.id}</code></div>
        <p>{recommendation?.explanation ?? (decision && run.recommendation === 'MANUAL_REVIEW'
          ? 'Required agent output was unavailable. The supervisor routed this run to human review.'
          : run.finalReason ?? 'An explanation has not been recorded.')}</p>
        {auto && <div className="feedback success"><ShieldCheck size={18} />The simulation completed automatically because all required checks passed and exception-only mode was selected.</div>}
        <div className="recommendation-grid">
          <div><h3>Supporting evidence</h3><Evidence entries={recommendation?.evidence ?? partialEvidence} /></div>
          <div><h3>Unresolved issues</h3>{recommendation?.unresolvedIssues.length ? <ul>{recommendation.unresolvedIssues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
            : <p className="muted">{recommendation ? 'None recorded.' : 'See the persisted execution timeline.'}</p>}</div>
          <div><h3>Recommended next steps</h3>{recommendation ? <ul>{recommendation.nextSteps.map((step, index) => <li key={index}>{step}</li>)}</ul>
            : <p className="muted">{run.requiresHumanReview ? 'Review available findings and record a decision.' : 'Inspect the execution timeline and audit events.'}</p>}</div>
        </div>
      </div>
    </Panel>
    {run.decisions.length > 0 && <Panel title="Recorded human decisions">
      <ul className="decision-list padded">{[...run.decisions].reverse().map(entry => <li key={entry.id}>
        <div className="inline"><strong>{entry.reviewerName}</strong><Badge value={entry.decision} /><time dateTime={entry.createdAt}>{date(entry.createdAt)}</time></div>
        <p>{entry.comments}</p>
      </li>)}</ul>
    </Panel>}
    {awaiting(run) && <DecisionForm key={run.id} run={run} onReview={onReview} />}
    <Timeline run={run} />
    <Panel title="Audit events" actions={<a className="text-link" href={path('audit', run.id)}>Open audit trail <ArrowRight size={15} /></a>}><AuditEvents events={run.audit} /></Panel>
  </>
}

export function AuditPage({ run, reviews, cases, selected, pending, error, retry }: {
  run?: ReviewDetail; reviews: ReviewRun[]; cases: CaseSummary[]; selected?: string; pending: boolean; error?: string; retry: () => void
}) {
  const caseMap = new Map(cases.map(item => [item.id, item]))
  return <>
    <PageHeader title="Audit Trail" description="Inspect timestamped workflow, agent, and reviewer events from SQLite." />
    <Panel title="Persisted events" actions={run && <ReportActions run={run} item={caseMap.get(run.caseId)} />}>
      <div className="toolbar"><label>Review run<select value={selected ?? ''} onChange={event => navigate('audit', event.target.value || undefined)}>
        <option value="">Select a review run</option>
        {reviews.map(entry => <option key={entry.id} value={entry.id}>{caseMap.get(entry.caseId)?.caseReference ?? entry.caseId} · {date(entry.startedAt)} · {entry.id.slice(0, 8)}</option>)}
      </select></label></div>
      {error ? <ErrorNotice error={error} retry={retry} /> : run ? <AuditEvents events={run.audit} /> :
        pending ? <Loading text="Loading persisted events…" /> : <Empty>{reviews.length ? 'Select a review to see its audit trail.' : 'Run a review to create audit events.'}</Empty>}
    </Panel>
  </>
}
