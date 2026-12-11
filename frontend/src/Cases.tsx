import { ArrowLeft, ArrowRight, FileText, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, messageOf } from './api'
import type { CaseDetail, CaseSummary, CreateCase, OnboardingCase } from './api'
import { CaseTable, ReviewTable } from './Overview'
import { Badge, date, Empty, ErrorNotice, label, PageHeader, Panel, path } from './ui'

export function Cases({ cases }: { cases: CaseSummary[] }) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const search = query.trim().toLowerCase()
  const visible = cases.filter(item => (!type || item.customerType === type) &&
    [item.customerName, item.caseReference].some(value => value.toLowerCase().includes(search)))
  return <>
    <PageHeader title="Onboarding Cases" description="Browse seeded samples or create a fictional case for review."
      actions={<a className="button primary" href={path('cases', 'new')}><Plus size={17} /> New case</a>} />
    <Panel title="Case directory" description={`${visible.length} of ${cases.length} synthetic cases`}>
      <div className="toolbar">
        <label className="search-label">Search cases<div className="search-input"><Search size={16} /><input type="search" placeholder="Name or case reference" value={query} onChange={event => setQuery(event.target.value)} /></div></label>
        <label>Customer type<select value={type} onChange={event => setType(event.target.value)}>
          <option value="">All customer types</option><option value="RETAIL">Retail</option><option value="SME">SME</option>
        </select></label>
      </div>
      <CaseTable cases={visible} />
    </Panel>
  </>
}

export function CaseEvidence({ item }: { item: OnboardingCase }) {
  return <div className="evidence-grid">
    <Panel title="Customer profile" actions={<Badge value={item.customerType} />}>
      <dl className="property-grid padded">
        <div><dt>Case reference</dt><dd>{item.caseReference}</dd></div>
        <div><dt>Customer name</dt><dd>{item.customerName}</dd></div>
        <div><dt>Identity or registered name</dt><dd>{item.identityDetails.name}</dd></div>
        <div><dt>{item.customerType === 'SME' ? 'Registration number' : 'Synthetic identifier'}</dt>
          <dd>{item.customerType === 'SME' ? item.identityDetails.registrationNumber ?? '—' : item.identityDetails.identifier ?? '—'}</dd></div>
        <div><dt>Address</dt><dd>{item.addressDetails.address}</dd></div>
        <div><dt>{item.customerType === 'SME' ? 'Company details' : 'Employment details'}</dt>
          <dd>{[item.employmentDetails.occupation, item.employmentDetails.employer].filter(Boolean).join(' · ') || '—'}</dd></div>
        <div><dt>Created</dt><dd>{date(item.createdAt)}</dd></div>
        <div><dt>Synthetic risk indicators</dt><dd>{[
          item.riskIndicators.confirmedProhibitedActivity && 'Confirmed demo policy violation',
          item.riskIndicators.unresolvedScreeningFlag && 'Unresolved screening flag'
        ].filter(Boolean).join(' · ') || 'None declared'}</dd></div>
      </dl>
    </Panel>
    <Panel title="Supporting documents" description={`${item.documents.length} synthetic records`}>
      {!item.documents.length ? <Empty>No supporting documents.</Empty> : <div className="document-list">{item.documents.map(doc =>
        <details className="document" key={doc.id}>
          <summary><FileText size={17} /><span><strong>{label(doc.documentType)}</strong><small>{doc.documentReference}</small></span><Badge value={doc.verificationStatus} /></summary>
          <dl className="property-grid">{Object.entries(doc.documentData).map(([key, value]) => <div key={key}>
            <dt>{key.replace(/([A-Z])/g, ' $1')}</dt><dd>{value}</dd>
          </div>)}<div><dt>Record ID</dt><dd>{doc.id}</dd></div></dl>
        </details>
      )}</div>}
    </Panel>
  </div>
}

export function CaseView({ item }: { item: CaseDetail }) {
  return <>
    <a className="text-link back" href={path('cases')}><ArrowLeft size={16} /> All cases</a>
    <PageHeader title={item.customerName} description={item.caseReference + ' · Synthetic case profile'}
      actions={<a className="button primary" href={path('workspace', item.id)}>Open in workspace <ArrowRight size={16} /></a>} />
    <CaseEvidence item={item} />
    <Panel title="Case review history"><ReviewTable reviews={item.reviews} cases={[{
      ...item, documentCount: item.documents.length, latestReview: item.reviews[0] ?? null
    }]} compact /></Panel>
  </>
}

const newCase: CreateCase = {
  caseReference: '', customerName: '', customerType: 'RETAIL', identityDetails: { name: '' },
  addressDetails: { address: '' }, employmentDetails: {},
  riskIndicators: { confirmedProhibitedActivity: false, unresolvedScreeningFlag: false }, documents: []
}
type Document = CreateCase['documents'][number]
const documentTypes: Document['documentType'][] = ['IDENTITY', 'ADDRESS_PROOF', 'BUSINESS_REGISTRATION', 'REPRESENTATIVE_IDENTITY']

export function NewCase({ onCreated }: { onCreated: (item: OnboardingCase) => void }) {
  const [form, setForm] = useState(newCase)
  const [documentKeys, setDocumentKeys] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const update = <K extends keyof CreateCase>(key: K, value: CreateCase[K]) => setForm(previous => ({ ...previous, [key]: value }))
  function changeDoc(index: number, doc: Document) {
    setForm(previous => ({ ...previous, documents: previous.documents.map((item, position) => index === position ? doc : item) }))
  }
  function addDoc() {
    setDocumentKeys(keys => [...keys, crypto.randomUUID()])
    update('documents', [...form.documents, { documentType: 'IDENTITY', documentReference: '', verificationStatus: 'UNVERIFIED', documentData: {} }])
  }
  function removeDoc(index: number) {
    setDocumentKeys(keys => keys.filter((_, position) => position !== index))
    update('documents', form.documents.filter((_, position) => position !== index))
  }
  function useExample() {
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase()
    const name = 'Fictional Willow Applicant'
    const identifier = 'SYN-ID-' + suffix
    const address = '42 Example Walk, Demo Township'
    setForm({
      ...newCase, caseReference: 'CASE-DEMO-' + suffix, customerName: name,
      identityDetails: { name, identifier }, addressDetails: { address },
      documents: [
        { documentType: 'IDENTITY', documentReference: 'SYN-DOC-' + suffix + '-ID', verificationStatus: 'VERIFIED', documentData: { name, identifier } },
        { documentType: 'ADDRESS_PROOF', documentReference: 'SYN-DOC-' + suffix + '-ADDRESS', verificationStatus: 'VERIFIED', documentData: { address } }
      ]
    })
    setDocumentKeys([crypto.randomUUID(), crypto.randomUUID()])
    setError('')
    setNotice('Fictional example loaded. You can edit any field before creating the case.')
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    const references = form.documents.map(doc => doc.documentReference)
    if (new Set(references).size !== references.length) {
      setError('Enter a unique reference for each supporting document.')
      return
    }
    if (![form.customerName, form.identityDetails.name, form.addressDetails.address].every(value => value.trim())) {
      setError('Customer name, identity name, and address are required.')
      return
    }
    setBusy(true)
    try {
      onCreated(await api.create(form))
    } catch (failure) {
      setError(messageOf(failure))
    } finally {
      setBusy(false)
    }
  }
  return <>
    <a className="text-link back" href={path('cases')}><ArrowLeft size={16} /> All cases</a>
    <PageHeader title="New synthetic case" description="Enter fictional customer information and document metadata only."
      actions={<button className="button secondary" disabled={busy} onClick={useExample}>Use fictional example</button>} />
    <form className="stack" onSubmit={submit}>
      {notice && <div className="feedback" role="status">{notice}</div>}
      {error && <ErrorNotice error={error} />}
      <fieldset disabled={busy} className="form-body">
        <Panel title="Customer and identity details">
          <div className="form-grid padded">
            <label>Case reference<input required maxLength={55} placeholder="CASE-DEMO-001" pattern="CASE-[A-Z0-9\-]{1,50}" value={form.caseReference} onChange={event => update('caseReference', event.target.value)} /></label>
            <label>Customer type<select value={form.customerType} onChange={event => update('customerType', event.target.value === 'SME' ? 'SME' : 'RETAIL')}><option value="RETAIL">Retail</option><option value="SME">SME</option></select></label>
            <label>Customer name<input required maxLength={300} value={form.customerName} onChange={event => update('customerName', event.target.value)} /></label>
            <label>Identity or registered name<input required maxLength={300} value={form.identityDetails.name} onChange={event => update('identityDetails', { ...form.identityDetails, name: event.target.value })} /></label>
            <label>Synthetic identifier<input placeholder="SYN-ID-EXAMPLE" pattern="SYN-ID-[A-Z0-9\-]{1,60}" maxLength={67} value={form.identityDetails.identifier ?? ''} onChange={event => update('identityDetails', { ...form.identityDetails, identifier: event.target.value || undefined })} /></label>
            <label>Business registration number<input placeholder="SYN-REG-EXAMPLE" pattern="SYN-REG-[A-Z0-9\-]{1,60}" maxLength={68} value={form.identityDetails.registrationNumber ?? ''} onChange={event => update('identityDetails', { ...form.identityDetails, registrationNumber: event.target.value || undefined })} /></label>
            <label className="wide">Synthetic address<input required maxLength={300} placeholder="1 Example Lane, Demo Township" value={form.addressDetails.address} onChange={event => update('addressDetails', { address: event.target.value })} /></label>
            <label>{form.customerType === 'SME' ? 'Industry' : 'Occupation'}<input maxLength={300} value={form.employmentDetails.occupation ?? ''} onChange={event => update('employmentDetails', { ...form.employmentDetails, occupation: event.target.value.trim() ? event.target.value : undefined })} /></label>
            <label>{form.customerType === 'SME' ? 'Company' : 'Employer'}<input maxLength={300} value={form.employmentDetails.employer ?? ''} onChange={event => update('employmentDetails', { ...form.employmentDetails, employer: event.target.value.trim() ? event.target.value : undefined })} /></label>
          </div>
        </Panel>
        <Panel title="Supporting document metadata" description="Add up to 20 synthetic records."
          actions={<button type="button" className="button secondary small" onClick={addDoc} disabled={form.documents.length >= 20}><Plus size={15} /> Add document</button>}>
          {!form.documents.length ? <Empty>No documents added. You can submit an incomplete case to test exception handling.</Empty> :
            <div className="padded stack">{form.documents.map((doc, index) => <fieldset className="form-grid document-form" key={documentKeys[index]}>
              <legend>Document {index + 1}</legend>
              <label>Document type<select value={doc.documentType} onChange={event => changeDoc(index, { ...doc, documentType: event.target.value as Document['documentType'] })}>{documentTypes.map(type => <option key={type} value={type}>{label(type)}</option>)}</select></label>
              <label>Document reference<input required placeholder="SYN-DOC-EXAMPLE" pattern="SYN-DOC-[A-Z0-9\-]{1,60}" maxLength={68} value={doc.documentReference} onChange={event => changeDoc(index, { ...doc, documentReference: event.target.value })} /></label>
              <label>Verification status<select value={doc.verificationStatus} onChange={event => changeDoc(index, { ...doc, verificationStatus: event.target.value as Document['verificationStatus'] })}>
                {['VERIFIED', 'UNVERIFIED', 'INVALID'].map(value => <option key={value} value={value}>{label(value)}</option>)}
              </select></label>
              {([
                ['name', 'Name on document', undefined], ['address', 'Address on document', undefined],
                ['identifier', 'Synthetic document identifier', 'SYN-ID-[A-Z0-9\\-]{1,60}'],
                ['registrationNumber', 'Registration number on document', 'SYN-REG-[A-Z0-9\\-]{1,60}']
              ] as const).map(([key, name, pattern]) => <label key={key}>{name}<input pattern={pattern} maxLength={300} value={doc.documentData[key] ?? ''}
                onChange={event => changeDoc(index, { ...doc, documentData: { ...doc.documentData, [key]: event.target.value || undefined } })} /></label>)}
              <button type="button" className="button secondary small remove" onClick={() => removeDoc(index)}><Trash2 size={14} /> Remove document {index + 1}</button>
            </fieldset>)}</div>}
        </Panel>
        <Panel title="Synthetic risk indicators">
          <div className="padded stack">
            <label className="check"><input type="checkbox" checked={form.riskIndicators.confirmedProhibitedActivity} onChange={event => update('riskIndicators', { ...form.riskIndicators, confirmedProhibitedActivity: event.target.checked })} />Confirmed prohibited activity (DEMO-01)</label>
            <label className="check"><input type="checkbox" checked={form.riskIndicators.unresolvedScreeningFlag} onChange={event => update('riskIndicators', { ...form.riskIndicators, unresolvedScreeningFlag: event.target.checked })} />Unresolved synthetic screening flag (DEMO-02)</label>
          </div>
        </Panel>
        <div className="actions"><button className="button primary" type="submit">{busy ? 'Creating…' : 'Create case'}</button><a className="button secondary" href={path('cases')}>Cancel</a></div>
      </fieldset>
    </form>
  </>
}
