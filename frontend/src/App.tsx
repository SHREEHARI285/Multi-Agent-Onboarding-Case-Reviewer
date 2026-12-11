import { Activity, Bot, ClipboardList, FileCheck2, FolderOpen, History as HistoryIcon, LayoutDashboard, Menu, Shield, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, caseSummary, messageOf, reviewSummary } from './api'
import type { CaseDetail, CaseSummary, OnboardingCase, ReviewDetail, ReviewRun } from './api'
import { Cases, CaseView, NewCase } from './Cases'
import { useResource } from './data'
import { Dashboard, History } from './Overview'
import { AuditPage, ReviewView, Workspace } from './Review'
import { ErrorNotice, Loading, navigate, path } from './ui'

const navigation = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'cases', label: 'Onboarding Cases', Icon: FolderOpen },
  { id: 'workspace', label: 'Review Workspace', Icon: FileCheck2 },
  { id: 'history', label: 'Review History', Icon: HistoryIcon },
  { id: 'audit', label: 'Audit Trail', Icon: ClipboardList }
] as const
type Page = typeof navigation[number]['id']

function readRoute(): { page: Page; id?: string } {
  const [page, raw] = window.location.hash.replace(/^#\/?/, '').split('/')
  const matched = navigation.find(entry => entry.id === page)
  try { return { page: matched?.id ?? 'dashboard', id: raw ? decodeURIComponent(raw) : undefined } }
  catch { return { page: matched?.id ?? 'dashboard' } }
}

export function App() {
  const [route, setRoute] = useState(readRoute)
  const [menu, setMenu] = useState(false)
  const [health, setHealth] = useState<'checking' | 'online' | 'offline'>('checking')
  const [cases, setCases] = useState<CaseSummary[]>([])
  const [reviews, setReviews] = useState<ReviewRun[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [caseCache, setCaseCache] = useState<Record<string, CaseDetail>>({})
  const [reviewCache, setReviewCache] = useState<Record<string, ReviewDetail>>({})
  const [notice, setNotice] = useState('')
  const { page, id } = route

  useEffect(() => {
    const update = () => {
      setRoute(readRoute())
      setMenu(false)
      window.scrollTo(0, 0)
      document.getElementById('main')?.focus({ preventScroll: true })
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])

  useEffect(() => {
    if (health !== 'online') return
    const controller = new AbortController()
    Promise.all([api.cases(controller.signal), api.reviews(controller.signal)]).then(
      ([nextCases, nextReviews]) => {
        if (controller.signal.aborted) return
        setCases(nextCases)
        setReviews(nextReviews)
        setError('')
        setLoading(false)
      },
      failure => {
        if (controller.signal.aborted) return
        setError(messageOf(failure))
        setLoading(false)
      }
    )
    return () => controller.abort()
  }, [reload, health])

  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    async function check() {
      let online = false
      try {
        await api.health(controller.signal)
        online = true
      } catch {
        online = false
      }
      if (!controller.signal.aborted) {
        setHealth(online ? 'online' : 'offline')
        timer = window.setTimeout(check, online ? 20000 : 2500)
      }
    }
    void check()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [reload])

  const caseId = page === 'cases' && id !== 'new' ? id : undefined
  const reviewId = page === 'history' || page === 'audit' ? id : undefined
  const caseResource = useResource(caseId, api.case, caseId ? caseCache[caseId] : undefined)
  const reviewResource = useResource(reviewId, api.review, reviewId ? reviewCache[reviewId] : undefined)

  function onCreated(item: OnboardingCase) {
    const detail = { ...item, reviews: [] }
    setCaseCache(previous => ({ ...previous, [item.id]: detail }))
    setCases(previous => [...previous, caseSummary(detail)].sort((a, b) => a.caseReference.localeCompare(b.caseReference)))
    setNotice('Synthetic case created.')
    navigate('cases', item.id)
  }
  function onReview(detail: ReviewDetail) {
    const summary = reviewSummary(detail)
    setReviewCache(previous => ({ ...previous, [detail.id]: detail }))
    setReviews(previous => previous.some(run => run.id === detail.id)
      ? previous.map(run => run.id === detail.id ? summary : run)
      : [summary, ...previous])
    const isLatest = (run: ReviewRun | null | undefined) =>
      !run || run.id === summary.id || run.startedAt <= summary.startedAt
    setCases(previous => previous.map(item => item.id === summary.caseId && isLatest(item.latestReview)
      ? { ...item, latestReview: summary } : item))
    setCaseCache(previous => {
      const existing = previous[summary.caseId]
      if (!existing) return previous
      const runs = existing.reviews.some(run => run.id === summary.id)
        ? existing.reviews.map(run => run.id === summary.id ? summary : run)
        : [summary, ...existing.reviews]
      return { ...previous, [summary.caseId]: { ...existing, reviews: runs } }
    })
  }

  function renderPage() {
    const retry = () => { setError(''); setLoading(true); setReload(value => value + 1) }
    if (loading && health === 'offline') return <ErrorNotice error="The backend is unavailable. BankGuard will reconnect automatically." retry={retry} />
    if (loading) return <Loading text="Loading onboarding data…" />
    if (error) return <ErrorNotice error={error} retry={retry} />
    if (page === 'dashboard') return <Dashboard cases={cases} reviews={reviews} />
    if (page === 'cases') {
      if (id === 'new') return <NewCase onCreated={onCreated} />
      if (!id) return <Cases cases={cases} />
      if (caseResource.error) return <ErrorNotice error={caseResource.error} retry={caseResource.retry} />
      return caseResource.value ? <CaseView item={caseResource.value} /> : <Loading text="Loading case details…" />
    }
    if (page === 'workspace') return <Workspace key={id ?? ''} id={id} cases={cases} cached={id ? caseCache[id] : undefined} onReview={onReview} />
    if (page === 'audit') return <AuditPage key={id ?? ''} run={reviewResource.value} reviews={reviews}
      cases={cases} selected={id} pending={Boolean(id)} error={reviewResource.error} retry={reviewResource.retry} />
    if (!id) return <History cases={cases} reviews={reviews} />
    if (reviewResource.error) return <ErrorNotice error={reviewResource.error} retry={reviewResource.retry} />
    return reviewResource.value
      ? <ReviewView key={id} run={reviewResource.value} item={cases.find(item => item.id === reviewResource.value?.caseId)} onReview={onReview} />
      : <Loading text="Loading the persisted review…" />
  }

  return <div className="app">
    <a className="skip-link" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
    <aside className={`sidebar ${menu ? 'is-open' : ''}`} id="sidebar">
      <a href={path('dashboard')} className="brand" onClick={() => setMenu(false)}>
        <span className="brand-icon"><Shield size={21} /></span><span><strong>BankGuard <b>AI</b></strong><small>Onboarding Intelligence</small></span>
      </a>
      <nav aria-label="Main navigation">{navigation.map(({ id: dest, label, Icon }) => <a key={dest} href={path(dest)}
        aria-current={page === dest ? 'page' : undefined} onClick={() => { setNotice(''); setMenu(false) }}>
        <Icon size={17} />{label}
      </a>)}</nav>
      <div className="sidebar-footer"><div><span className="sandbox-dot" /><strong>Synthetic environment</strong></div><small>Fictional cases and simulated outcomes</small></div>
    </aside>
    <div className="workspace-shell">
      <header className="topbar">
        <div className="header-title">
          <button type="button" className="menu-button" onClick={() => setMenu(value => !value)} aria-expanded={menu} aria-controls="sidebar" aria-label={menu ? 'Close navigation' : 'Open navigation'}>{menu ? <X size={22} /> : <Menu size={22} />}</button>
          <div><strong>BankGuard AI</strong><small>Multi-Agent Onboarding Intelligence</small></div>
        </div>
        <div className="system-status">
          <span className="status-chip mock"><Bot size={15} />Mock AI</span>
          <span className={`status-chip health ${health}`} role="status"><Activity size={15} />
            {health === 'online' ? 'Backend online' : health === 'offline' ? 'Backend offline' : 'Checking backend'}
          </span>
        </div>
      </header>
      <main id="main" className="main-content" tabIndex={-1}>
        {notice && page === 'cases' && id && id !== 'new' && <div className="feedback success" role="status">{notice}
          <button className="plain-button" aria-label="Dismiss notification" onClick={() => setNotice('')}><X size={16} /></button></div>}
        {renderPage()}
      </main>
    </div>
  </div>
}
