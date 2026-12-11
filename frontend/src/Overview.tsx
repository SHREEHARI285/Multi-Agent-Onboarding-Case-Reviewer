import { ArrowRight, ArrowUpRight, Check, CircleAlert, ClipboardList, Files, FolderOpen, ShieldCheck, X } from 'lucide-react'
import { useState } from 'react'
import type { CaseSummary, ReviewRun } from './api'
import { awaiting, Badge, date, Empty, label, modes, PageHeader, Panel, path } from './ui'

export function ReviewTable({ reviews, cases, compact = false }: { reviews: ReviewRun[]; cases: CaseSummary[]; compact?: boolean }) {
  const byId = new Map(cases.map(item => [item.id, item]))
  if (!reviews.length) return <Empty>No reviews to display.</Empty>
  return <div className="table-scroll"><table aria-label={compact ? 'Recent reviews' : 'Review history'}>
    <thead><tr><th>Case / customer</th>{!compact && <><th>Review ID</th><th>Autonomy mode</th></>}<th>Recommendation</th><th>Workflow status</th><th>Started</th><th><span className="sr-only">Actions</span></th></tr></thead>
    <tbody>{reviews.map(run => {
      const item = byId.get(run.caseId)
      return <tr key={run.id}>
        <td><strong>{item?.caseReference ?? run.caseId}</strong><span className="cell-sub">{item?.customerName}</span></td>
        {!compact && <><td><code title={run.id}>{run.id.slice(0, 8)}</code></td><td>{modes[run.autonomyMode].label}</td></>}
        <td><Badge value={run.recommendation} /></td><td><Badge value={run.workflowStatus} /></td><td className="date-cell">{date(run.startedAt)}</td>
        <td><a className="text-link" href={path('history', run.id)} aria-label={'View review ' + run.id}>View <ArrowUpRight size={14} /></a></td>
      </tr>
    })}</tbody>
  </table></div>
}

export function Dashboard({ cases, reviews }: { cases: CaseSummary[]; reviews: ReviewRun[] }) {
  const completed = reviews.filter(run => run.workflowStatus === 'COMPLETED').length
  const pending = reviews.filter(awaiting).length
  const count = (value: ReviewRun['recommendation']) => reviews.filter(run => run.recommendation === value).length
  const stats = [
    { label: 'Onboarding cases', value: cases.length, icon: FolderOpen, tone: 'blue' },
    { label: 'Total review runs', value: reviews.length, icon: ClipboardList, tone: 'indigo' },
    { label: 'Completed reviews', value: completed, icon: Check, tone: 'green' },
    { label: 'Awaiting human review', value: pending, icon: CircleAlert, tone: 'amber' }
  ]
  const distribution = [
    { name: 'Completed', count: cases.filter(item => item.latestReview?.workflowStatus === 'COMPLETED').length, tone: 'green' },
    { name: 'Awaiting review', count: cases.filter(item => item.latestReview && awaiting(item.latestReview)).length, tone: 'amber' },
    { name: 'Unreviewed', count: cases.filter(item => !item.latestReview).length, tone: 'neutral' },
    { name: 'In progress', count: cases.filter(item => ['PENDING', 'RUNNING'].includes(item.latestReview?.workflowStatus ?? '')).length, tone: 'blue' },
    { name: 'Failed', count: cases.filter(item => item.latestReview?.workflowStatus === 'FAILED').length, tone: 'red' }
  ]
  return <>
    <PageHeader title="Dashboard" description="Monitor synthetic onboarding cases, review outcomes, and exceptions."
      actions={<a className="button primary" href={path('workspace')}>Start review <ArrowRight size={16} /></a>} />
    <div className="overview-banner">
      <div className="banner-content"><div className="banner-icon"><ShieldCheck size={25} /></div><div>
        <h2>Onboarding intelligence</h2><p>Review evidence, inspect agent findings, and record human decisions in one workspace.</p>
      </div></div><a className="button banner-link" href={path('cases')}>Browse cases <ArrowUpRight size={16} /></a>
    </div>
    <div className="stats-grid">{stats.map(({ label: name, value, icon: Icon, tone }) => <div className="stat panel" key={name}>
      <div className={'stat-icon ' + tone}><Icon size={18} /></div><strong>{value}</strong><span>{name}</span>
    </div>)}</div>
    <div className="dashboard-grid">
      <Panel title="Recommendation breakdown" description="Across all review runs">
        <div className="breakdown">{[
          { name: 'Approve', count: count('APPROVE'), icon: Check, tone: 'green' },
          { name: 'Reject', count: count('REJECT'), icon: X, tone: 'red' },
          { name: 'Manual review', count: count('MANUAL_REVIEW'), icon: ClipboardList, tone: 'amber' }
        ].map(({ name, count: total, icon: Icon, tone }) => <div key={name} className="metric-row">
          <span className={'stat-icon ' + tone}><Icon size={15} /></span><span>{name}</span><strong>{total}</strong>
        </div>)}</div>
      </Panel>
      <Panel title="Case status distribution" description="Based on each case’s latest review">
        <div className="distribution">
          <div className="bar" aria-hidden="true">{distribution.map(item => item.count > 0 &&
            <span key={item.name} className={item.tone} style={{ flexGrow: item.count }} />)}</div>
          <div className="legend">{distribution.map(item => <div key={item.name}>
            <span className={'legend-dot ' + item.tone} /><span>{item.name}</span><strong>{item.count}</strong>
          </div>)}</div>
        </div>
      </Panel>
    </div>
    <Panel title="Recent reviews" description="Latest persisted activity" actions={<a className="text-link" href={path('history')}>View history <ArrowRight size={15} /></a>}>
      <ReviewTable reviews={reviews.slice(0, 5)} cases={cases} compact />
    </Panel>
  </>
}

export function History({ cases, reviews }: { cases: CaseSummary[]; reviews: ReviewRun[] }) {
  const [status, setStatus] = useState('')
  const [recommendation, setRecommendation] = useState('')
  const visible = reviews.filter(run => (!status || run.workflowStatus === status) && (!recommendation || run.recommendation === recommendation))
  return <>
    <PageHeader title="Review History" description="Find previous runs and open the full evidence, decisions, and execution trace." />
    <Panel title="Review runs" description={`${visible.length} of ${reviews.length} runs`}>
      <div className="toolbar">
        <label>Workflow status<select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All statuses</option>{[...new Set(reviews.map(run => run.workflowStatus))].map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select></label>
        <label>Recommendation<select value={recommendation} onChange={event => setRecommendation(event.target.value)}>
          <option value="">All recommendations</option>{['APPROVE', 'REJECT', 'MANUAL_REVIEW'].map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select></label>
      </div>
      <ReviewTable reviews={visible} cases={cases} />
    </Panel>
  </>
}

export function CaseTable({ cases }: { cases: CaseSummary[] }) {
  if (!cases.length) return <Empty>No cases match the current filters.</Empty>
  return <div className="table-scroll"><table aria-label="Onboarding cases">
    <thead><tr><th>Case reference</th><th>Customer</th><th>Type</th><th>Documents</th><th>Created</th><th>Latest status</th><th>Actions</th></tr></thead>
    <tbody>{cases.map(item => <tr key={item.id}>
      <td><a className="text-link" href={path('cases', item.id)}>{item.caseReference}</a></td>
      <td><strong>{item.customerName}</strong></td><td><Badge value={item.customerType} /></td>
      <td><span className="inline muted"><Files size={15} />{item.documentCount}</span></td>
      <td className="date-cell">{date(item.createdAt)}</td><td><Badge value={item.latestReview?.workflowStatus ?? 'UNREVIEWED'} /></td>
      <td><a className="button secondary small" href={path('workspace', item.id)}>Review <ArrowRight size={13} /></a></td>
    </tr>)}</tbody>
  </table></div>
}
