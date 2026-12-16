import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getAdsManagerAccount, getAdsManagerLeadForms, getAdsManagerLeadForm, createAdsManagerLeadForm,
  archiveAdsManagerLeadForm, getAdsManagerLeadFormLeads,
} from '../../../lib/api'
import { exportCSV } from '../../../lib/export'
import { Modal, inputCls, btnPrimary, btnGhost, cardCls, ErrorNote } from '../ui'

// Instant Forms: the forms a lead ad opens inside Facebook and Instagram.
// The library lists every form on a Page with its questions and lead count,
// shows each one the way it looks on a phone, builds new ones, and hands a
// form straight to the campaign builder.

const PREFILL = [
  { type: 'FULL_NAME', label: 'Full name' }, { type: 'FIRST_NAME', label: 'First name' }, { type: 'LAST_NAME', label: 'Last name' },
  { type: 'EMAIL', label: 'Email' }, { type: 'PHONE', label: 'Phone number' }, { type: 'ZIP', label: 'ZIP code' },
  { type: 'CITY', label: 'City' }, { type: 'STATE', label: 'State' }, { type: 'STREET_ADDRESS', label: 'Street address' },
  { type: 'DOB', label: 'Date of birth' }, { type: 'GENDER', label: 'Gender' }, { type: 'JOB_TITLE', label: 'Job title' },
]
const prefillLabel = (t) => PREFILL.find(p => p.type === t)?.label || t
const qLabel = (q) => (q.type === 'CUSTOM' ? q.label : q.label && q.label !== q.type ? q.label : prefillLabel(q.type))

let accountCache = null
export function useMetaAccount() {
  const [account, setAccount] = useState(accountCache)
  const [error, setError] = useState('')
  useEffect(() => {
    if (accountCache) return
    getAdsManagerAccount().then(a => { accountCache = a; setAccount(a) }).catch(e => setError(e.message))
  }, [])
  return { account, error }
}

export function useForms(pageId, { all = false } = {}) {
  const [state, setState] = useState({ forms: [], loading: false, error: '', restricted: false, message: '' })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    if (!pageId) { setState(s => ({ ...s, forms: [], loading: false })); return }
    let live = true
    setState(s => ({ ...s, loading: true, error: '' }))
    getAdsManagerLeadForms(pageId, all ? { status: 'all' } : {})
      .then(r => live && setState({ forms: r.data || [], loading: false, error: '', restricted: !!r.restricted, message: r.message || '' }))
      .catch(e => live && setState({ forms: [], loading: false, error: e.message, restricted: false, message: '' }))
    return () => { live = false }
  }, [pageId, all, nonce])
  return { ...state, reload: () => setNonce(n => n + 1) }
}

// ---------------------------------------------------------------- preview

// A phone-shaped walk through the form: intro, questions, privacy, thank-you.
export function FormPreview({ form, pageName }) {
  const [screen, setScreen] = useState(0)
  const screens = useMemo(() => {
    const s = []
    if (form.intro && (form.intro.title || form.intro.body)) s.push('intro')
    s.push('questions')
    if (form.higher_intent) s.push('review')
    s.push('thanks')
    return s
  }, [form])
  useEffect(() => { if (screen >= screens.length) setScreen(0) }, [screens, screen])
  const cur = screens[Math.min(screen, screens.length - 1)]
  const ty = form.thank_you || {}
  return (
    <div>
      <div className="mx-auto w-[270px] rounded-[28px] border-[6px] border-neutral-900 bg-white shadow-lg overflow-hidden text-neutral-900">
        <div className="h-[470px] flex flex-col">
          <div className="px-3 py-2 flex items-center gap-2 border-b border-neutral-200">
            <span className="w-7 h-7 rounded-full bg-neutral-200 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-semibold truncate">{pageName || 'Your Page'}</span>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4 text-[12px] leading-snug">
            {cur === 'intro' && (
              <div className="space-y-2">
                <p className="text-[15px] font-bold">{form.intro.title}</p>
                {form.intro.style === 'list'
                  ? <ul className="list-disc pl-4 space-y-1">{String(form.intro.body || '').split('\n').filter(Boolean).map((l, i) => <li key={i}>{l}</li>)}</ul>
                  : <p className="whitespace-pre-line text-neutral-700">{form.intro.body}</p>}
              </div>
            )}
            {cur === 'questions' && (
              <div className="space-y-3">
                <p className="text-[14px] font-bold">{form.questions_headline || 'Tell us about yourself'}</p>
                {(form.questions || []).map((q, i) => (
                  <div key={i}>
                    <p className="text-[11px] text-neutral-500 mb-1">{qLabel(q)}</p>
                    {q.type === 'CUSTOM' && (q.options || []).length
                      ? <div className="space-y-1">{q.options.map((o, j) => <div key={j} className="rounded-md border border-neutral-300 px-2 py-1.5">{o}</div>)}</div>
                      : <div className="rounded-md border border-neutral-300 px-2 py-1.5 text-neutral-400">{q.type === 'CUSTOM' ? 'Enter your answer' : 'Filled from profile'}</div>}
                  </div>
                ))}
                <p className="text-[10px] text-neutral-500 pt-1">By submitting you agree to share your info with {pageName || 'this business'}. <span className="text-blue-600 underline">{form.privacy_text || 'Privacy policy'}</span></p>
              </div>
            )}
            {cur === 'review' && (
              <div className="space-y-2">
                <p className="text-[14px] font-bold">Review your info</p>
                <p className="text-neutral-600">Higher intent forms ask people to confirm their answers before they submit.</p>
                {(form.questions || []).slice(0, 5).map((q, i) => <p key={i} className="border-b border-neutral-200 pb-1"><span className="text-neutral-500">{qLabel(q)}:</span> …</p>)}
              </div>
            )}
            {cur === 'thanks' && (
              <div className="text-center space-y-2 pt-8">
                <div className="w-10 h-10 mx-auto rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-lg" aria-hidden="true">✓</div>
                <p className="text-[15px] font-bold">{ty.title || "Thanks, you're all set."}</p>
                <p className="text-neutral-600 whitespace-pre-line">{ty.body || "We'll be in touch soon."}</p>
              </div>
            )}
          </div>
          <div className="p-3 border-t border-neutral-200">
            <div className="rounded-md bg-blue-600 text-white text-center text-[12px] font-semibold py-2">
              {cur === 'intro' ? (form.intro.button || 'Continue') : cur === 'questions' ? (form.higher_intent ? 'Next' : 'Submit') : cur === 'review' ? 'Submit' : (ty.button_type === 'NONE' ? 'Done' : ty.button_text || 'View website')}
            </div>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center gap-1 mt-3" role="tablist" aria-label="Form screens">
        {screens.map((s, i) => (
          <button key={s} type="button" role="tab" aria-selected={i === screen} onClick={() => setScreen(i)}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold ${i === screen ? 'bg-text-primary text-white' : 'text-text-muted hover:text-text-primary'}`}>
            {{ intro: 'Intro', questions: 'Questions', review: 'Review', thanks: 'Thank you' }[s]}
          </button>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- builder

const blankForm = () => ({
  name: '', higher_intent: false, questions_headline: '',
  intro: { title: '', style: 'paragraph', body: '', button: '' },
  questions: [{ type: 'FULL_NAME' }, { type: 'EMAIL' }, { type: 'PHONE' }],
  privacy_url: '', privacy_text: 'Privacy policy',
  thank_you: { title: "Thanks, you're all set.", body: "Someone from the club will reach out shortly to get you started.", button_type: 'VIEW_WEBSITE', button_text: 'View website', website_url: '', phone: '' },
})

// Meta never changes a published form, so "edit" is copy-and-change.
export function FormBuilder({ pageId, pageName, from, onClose, onCreated }) {
  const [f, setF] = useState(() => {
    if (!from) return blankForm()
    const b = blankForm()
    return { ...b, ...from, name: `${from.name} (copy)`, intro: { ...b.intro, ...(from.intro || {}) }, thank_you: { ...b.thank_you, ...(from.thank_you || {}) }, questions: (from.questions || []).map(q => ({ ...q })) }
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (patch) => setF(x => ({ ...x, ...patch }))
  const setIntro = (patch) => setF(x => ({ ...x, intro: { ...x.intro, ...patch } }))
  const setTy = (patch) => setF(x => ({ ...x, thank_you: { ...x.thank_you, ...patch } }))
  const setQ = (i, patch) => setF(x => ({ ...x, questions: x.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }))
  const moveQ = (i, d) => setF(x => {
    const q = [...x.questions]; const j = i + d
    if (j < 0 || j >= q.length) return x
    ;[q[i], q[j]] = [q[j], q[i]]
    return { ...x, questions: q }
  })
  const used = new Set(f.questions.filter(q => q.type !== 'CUSTOM').map(q => q.type))

  async function save() {
    setSaving(true); setError('')
    try {
      const r = await createAdsManagerLeadForm(pageId, f)
      onCreated?.(r.id)
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  return (
    <Modal title={from ? 'Copy instant form' : 'New instant form'} onClose={onClose} xwide>
      <div className="grid lg:grid-cols-[1fr_300px] gap-6">
        <div className="space-y-5 min-w-0">
          <ErrorNote error={error} />
          <Section title="Form">
            <L label="Form name"><input className={inputCls} value={f.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Salem | Free week | Dec" /></L>
            <div className="grid sm:grid-cols-2 gap-2">
              <Choice on={!f.higher_intent} onClick={() => set({ higher_intent: false })} title="More volume" sub="Quick to fill in and submit." />
              <Choice on={f.higher_intent} onClick={() => set({ higher_intent: true })} title="Higher intent" sub="Adds a review step: fewer, more serious leads." />
            </div>
          </Section>

          <Section title="Intro (optional)">
            <L label="Headline"><input className={inputCls} value={f.intro.title} onChange={e => setIntro({ title: e.target.value })} placeholder="e.g. Your first week is on us" maxLength={60} /></L>
            <div className="flex gap-2 text-xs">
              {['paragraph', 'list'].map(s => (
                <button key={s} type="button" onClick={() => setIntro({ style: s })} className={`px-2.5 py-1 rounded-md border ${f.intro.style === s ? 'border-wcs-red text-wcs-red font-semibold' : 'border-border text-text-muted'}`}>{s === 'list' ? 'Bullet list' : 'Paragraph'}</button>
              ))}
            </div>
            <L label={f.intro.style === 'list' ? 'Bullets (one per line)' : 'Description'}>
              <textarea className={inputCls} rows={3} value={f.intro.body} onChange={e => setIntro({ body: e.target.value })} />
            </L>
          </Section>

          <Section title="Questions">
            <L label="Questions page headline (optional)"><input className={inputCls} value={f.questions_headline} onChange={e => set({ questions_headline: e.target.value })} placeholder="Tell us about yourself" /></L>
            <div className="space-y-2">
              {f.questions.map((q, i) => (
                <div key={i} className="rounded-lg border border-border bg-bg p-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-text-muted w-16 shrink-0">{q.type === 'CUSTOM' ? (q.kind === 'choice' ? 'Choice' : 'Short answer') : 'Prefill'}</span>
                    {q.type === 'CUSTOM'
                      ? <input className={inputCls} value={q.label || ''} onChange={e => setQ(i, { label: e.target.value })} placeholder="Your question" />
                      : <span className="text-sm text-text-primary flex-1">{prefillLabel(q.type)}</span>}
                    <button type="button" className="text-text-muted px-1" onClick={() => moveQ(i, -1)} aria-label="Move up">↑</button>
                    <button type="button" className="text-text-muted px-1" onClick={() => moveQ(i, 1)} aria-label="Move down">↓</button>
                    <button type="button" className="text-text-muted px-1 hover:text-wcs-red" onClick={() => setF(x => ({ ...x, questions: x.questions.filter((_, j) => j !== i) }))} aria-label="Remove question">×</button>
                  </div>
                  {q.type === 'CUSTOM' && q.kind === 'choice' && (
                    <div className="mt-2 pl-[72px] space-y-1">
                      {(q.options || []).map((o, j) => (
                        <div key={j} className="flex gap-1">
                          <input className={inputCls} value={o} onChange={e => setQ(i, { options: q.options.map((x, k) => (k === j ? e.target.value : x)) })} placeholder={`Answer ${j + 1}`} />
                          <button type="button" className="text-text-muted px-1" onClick={() => setQ(i, { options: q.options.filter((_, k) => k !== j) })} aria-label="Remove answer">×</button>
                        </div>
                      ))}
                      <button type="button" className="text-xs font-semibold text-wcs-red" onClick={() => setQ(i, { options: [...(q.options || []), ''] })}>+ Answer</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PREFILL.filter(p => !used.has(p.type)).map(p => (
                <button key={p.type} type="button" className={btnGhost} onClick={() => setF(x => ({ ...x, questions: [...x.questions, { type: p.type }] }))}>+ {p.label}</button>
              ))}
              <button type="button" className={btnGhost} onClick={() => setF(x => ({ ...x, questions: [...x.questions, { type: 'CUSTOM', kind: 'short', label: '' }] }))}>+ Short answer</button>
              <button type="button" className={btnGhost} onClick={() => setF(x => ({ ...x, questions: [...x.questions, { type: 'CUSTOM', kind: 'choice', label: '', options: ['', ''] }] }))}>+ Multiple choice</button>
            </div>
          </Section>

          <Section title="Privacy policy">
            <div className="grid sm:grid-cols-[1fr_180px] gap-2">
              <L label="Link"><input className={inputCls} value={f.privacy_url} onChange={e => set({ privacy_url: e.target.value })} placeholder="https://westcoaststrength.com/privacy" /></L>
              <L label="Link text"><input className={inputCls} value={f.privacy_text} onChange={e => set({ privacy_text: e.target.value })} /></L>
            </div>
          </Section>

          <Section title="Thank-you screen">
            <L label="Headline"><input className={inputCls} value={f.thank_you.title} onChange={e => setTy({ title: e.target.value })} maxLength={60} /></L>
            <L label="Description"><textarea className={inputCls} rows={2} value={f.thank_you.body} onChange={e => setTy({ body: e.target.value })} /></L>
            <div className="grid sm:grid-cols-3 gap-2">
              <L label="Button">
                <select className={inputCls} value={f.thank_you.button_type} onChange={e => setTy({ button_type: e.target.value })}>
                  <option value="VIEW_WEBSITE">View website</option>
                  <option value="CALL_BUSINESS">Call the club</option>
                  <option value="NONE">No button</option>
                </select>
              </L>
              {f.thank_you.button_type !== 'NONE' && <L label="Button text"><input className={inputCls} value={f.thank_you.button_text} onChange={e => setTy({ button_text: e.target.value })} /></L>}
              {f.thank_you.button_type === 'CALL_BUSINESS'
                ? <L label="Phone"><input className={inputCls} value={f.thank_you.phone} onChange={e => setTy({ phone: e.target.value })} placeholder="+15035550100" /></L>
                : <L label="Website"><input className={inputCls} value={f.thank_you.website_url} onChange={e => setTy({ website_url: e.target.value })} placeholder="https://…" /></L>}
            </div>
          </Section>
        </div>
        <div className="lg:sticky lg:top-0 self-start">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted mb-2 text-center">Preview</p>
          <FormPreview form={f} pageName={pageName} />
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 mt-5 pt-4 border-t border-border">
        <p className="text-[11px] text-text-muted mr-auto">Published forms can't be changed in Meta; to change one later, copy it.</p>
        <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} disabled={saving} onClick={save}>{saving ? 'Publishing…' : 'Publish form'}</button>
      </div>
    </Modal>
  )
}

function Section({ title, children }) {
  return <section className="space-y-2.5"><h4 className="text-xs font-bold uppercase tracking-wide text-text-muted">{title}</h4>{children}</section>
}
function L({ label, children }) {
  return <label className="block"><span className="block text-xs font-semibold text-text-primary mb-1">{label}</span>{children}</label>
}
function Choice({ on, onClick, title, sub }) {
  return (
    <button type="button" onClick={onClick} className={`text-left rounded-lg border-2 p-2.5 ${on ? 'border-wcs-red bg-wcs-red/5' : 'border-border'}`}>
      <span className="block text-sm font-semibold text-text-primary">{title}</span>
      <span className="block text-[11px] text-text-muted">{sub}</span>
    </button>
  )
}

// ---------------------------------------------------------------- detail

export function FormDetail({ formId, pageId, pageName, onClose, onUse, onCopy, onArchived }) {
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('preview')
  const [leads, setLeads] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { getAdsManagerLeadForm(formId, pageId).then(setForm).catch(e => setError(e.message)) }, [formId, pageId])
  useEffect(() => {
    if (tab !== 'leads' || leads) return
    getAdsManagerLeadFormLeads(formId, pageId, 100).then(setLeads).catch(e => setLeads({ data: [], message: e.message, restricted: true }))
  }, [tab, leads, formId, pageId])
  const cols = useMemo(() => {
    const s = new Set()
    for (const l of leads?.data || []) Object.keys(l.answers).forEach(k => s.add(k))
    return [...s]
  }, [leads])
  async function archive() {
    if (!confirm('Archive this form? Ads already using it keep running, but it can no longer be picked for new ads.')) return
    setBusy(true)
    try { await archiveAdsManagerLeadForm(formId, pageId); onArchived?.() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={form?.name || 'Instant form'} onClose={onClose} wide>
      <ErrorNote error={error} />
      {!form && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {form && (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className="text-xs text-text-muted">{form.higher_intent ? 'Higher intent' : 'More volume'} · {form.questions.length} questions{form.leads_count != null ? ` · ${form.leads_count.toLocaleString()} leads` : ''} · ID {form.id}</span>
            <div className="ml-auto flex gap-2">
              <button type="button" className={btnGhost} onClick={() => navigator.clipboard?.writeText(form.id)}>Copy ID</button>
              <button type="button" className={btnGhost} onClick={() => onCopy(form)}>Copy & change</button>
              {form.status === 'ACTIVE' && <button type="button" className={btnGhost} disabled={busy} onClick={archive}>Archive</button>}
              {form.status === 'ACTIVE' && <button type="button" className={btnPrimary} onClick={() => onUse(form)}>Use in a new ad</button>}
            </div>
          </div>
          <div className="flex gap-1 mb-4">
            {[['preview', 'Preview'], ['details', 'Questions & settings'], ['leads', 'Recent leads']].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === k ? 'bg-wcs-red text-white' : 'text-text-muted hover:text-text-primary'}`}>{l}</button>
            ))}
          </div>
          {tab === 'preview' && <FormPreview form={form} pageName={pageName} />}
          {tab === 'details' && (
            <dl className="grid sm:grid-cols-[180px_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-text-muted">Questions</dt>
              <dd><ol className="list-decimal pl-4 space-y-0.5">{form.questions.map((q, i) => <li key={i}>{qLabel(q)}{q.options?.length ? <span className="text-text-muted"> ({q.options.join(' / ')})</span> : null}</li>)}</ol></dd>
              <dt className="text-text-muted">Intro</dt><dd>{form.intro?.title || '—'}</dd>
              <dt className="text-text-muted">Privacy policy</dt><dd className="break-all">{form.privacy_url || '—'}</dd>
              <dt className="text-text-muted">Thank-you screen</dt><dd>{form.thank_you?.title || '—'}{form.thank_you?.website_url ? <span className="block text-xs text-text-muted break-all">{form.thank_you.website_url}</span> : null}</dd>
              <dt className="text-text-muted">Created</dt><dd>{form.created_time ? new Date(form.created_time).toLocaleDateString() : '—'}</dd>
              <dt className="text-text-muted">Status</dt><dd>{form.status}</dd>
            </dl>
          )}
          {tab === 'leads' && (
            !leads ? <p className="text-sm text-text-muted">Loading…</p>
              : leads.restricted || !leads.data.length ? <p className="text-sm text-text-muted">{leads.message || 'No leads from this form yet.'}</p>
                : (
                  <div>
                    <div className="flex justify-end mb-2"><button type="button" className={btnGhost} onClick={() => exportCSV([['Submitted', ...cols, 'Ad', 'Campaign'], ...leads.data.map(l => [l.created_time, ...cols.map(c => l.answers[c] || ''), l.ad_name || '', l.campaign_name || ''])], `${form.name}-leads`)}>Export CSV</button></div>
                    <div className="overflow-x-auto max-h-[50vh]">
                      <table className="w-full text-xs">
                        <thead><tr className="text-left text-text-muted border-b border-border"><th className="py-1.5 pr-3">Submitted</th>{cols.map(c => <th key={c} className="py-1.5 pr-3 capitalize">{c}</th>)}<th className="py-1.5 pr-3">Ad</th></tr></thead>
                        <tbody>{leads.data.map(l => (
                          <tr key={l.id} className="border-b border-border/60">
                            <td className="py-1.5 pr-3 whitespace-nowrap">{new Date(l.created_time).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</td>
                            {cols.map(c => <td key={c} className="py-1.5 pr-3">{l.answers[c] || ''}</td>)}
                            <td className="py-1.5 pr-3 text-text-muted">{l.ad_name || ''}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </div>
                )
          )}
        </>
      )}
    </Modal>
  )
}

// ---------------------------------------------------------------- library

export function PagePicker({ pages, value, onChange }) {
  return (
    <select className={`${inputCls} w-auto min-w-[220px]`} value={value} onChange={e => onChange(e.target.value)} aria-label="Facebook Page">
      {(pages || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
}

export default function InstantFormsLibrary({ onUseForm }) {
  const { account, error: accErr } = useMetaAccount()
  const pages = account?.pages || []
  const [pageId, setPageId] = useState(() => { try { return localStorage.getItem('mam-form-page') || '' } catch { return '' } })
  const [showArchived, setShowArchived] = useState(false)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(null)
  const [building, setBuilding] = useState(null)
  useEffect(() => { if (pages.length && !pages.some(p => p.id === pageId)) setPageId(pages[0].id) }, [pages, pageId])
  useEffect(() => { try { if (pageId) localStorage.setItem('mam-form-page', pageId) } catch { /* private mode */ } }, [pageId])
  const { forms, loading, error, restricted, message, reload } = useForms(pageId, { all: showArchived })
  const page = pages.find(p => p.id === pageId)
  const shown = forms.filter(f => !q || f.name.toLowerCase().includes(q.toLowerCase()))
  const use = useCallback((form) => { setOpen(null); onUseForm?.({ formId: form.id, pageId }) }, [onUseForm, pageId])

  return (
    <div className="space-y-4">
      <div className={`${cardCls} p-4 flex flex-wrap items-center gap-2`}>
        <PagePicker pages={pages} value={pageId} onChange={setPageId} />
        <input className={`${inputCls} w-auto flex-1 min-w-[200px]`} placeholder="Search forms" value={q} onChange={e => setQ(e.target.value)} />
        <label className="text-xs text-text-muted flex items-center gap-1.5"><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} className="accent-wcs-red" /> Show archived</label>
        <button type="button" className={btnPrimary} disabled={!pageId} onClick={() => setBuilding({})}>+ New form</button>
      </div>
      <ErrorNote error={accErr || error} />
      {restricted && <div className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs px-3 py-2">{message}</div>}
      {loading && <p className="text-sm text-text-muted">Loading forms…</p>}
      {!loading && !restricted && !shown.length && pageId && <p className="text-sm text-text-muted">No {showArchived ? '' : 'active '}forms on {page?.name || 'this Page'} yet.</p>}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {shown.map(f => (
          <div key={f.id} className={`${cardCls} p-4 flex flex-col`}>
            <div className="flex items-start gap-2">
              <button type="button" onClick={() => setOpen(f.id)} className="text-left flex-1 min-w-0">
                <span className="block text-sm font-semibold text-text-primary truncate hover:underline">{f.name}</span>
                <span className="block text-[11px] text-text-muted">{f.created_time ? new Date(f.created_time).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : ''}{f.status !== 'ACTIVE' ? ` · ${f.status.toLowerCase()}` : ''} · {f.higher_intent ? 'Higher intent' : 'More volume'}</span>
              </button>
              {f.leads_count != null && <span className="text-right"><span className="block text-lg font-bold text-text-primary tabular-nums leading-none">{f.leads_count.toLocaleString()}</span><span className="text-[10px] text-text-muted">leads</span></span>}
            </div>
            <div className="flex flex-wrap gap-1 mt-3">
              {(f.questions || []).slice(0, 6).map((qq, i) => <span key={i} className="px-1.5 py-0.5 rounded bg-bg border border-border text-[10px] text-text-muted">{qLabel(qq)}</span>)}
              {(f.questions || []).length > 6 && <span className="text-[10px] text-text-muted">+{f.questions.length - 6}</span>}
            </div>
            <div className="flex gap-2 mt-auto pt-3">
              <button type="button" className={btnGhost} onClick={() => setOpen(f.id)}>Preview</button>
              {f.status === 'ACTIVE' && <button type="button" className={btnGhost} onClick={() => use(f)}>Use in a new ad</button>}
            </div>
          </div>
        ))}
      </div>
      {open && <FormDetail formId={open} pageId={pageId} pageName={page?.name} onClose={() => setOpen(null)} onUse={use}
        onCopy={(form) => { setOpen(null); setBuilding({ from: form }) }} onArchived={() => { setOpen(null); reload() }} />}
      {building && <FormBuilder pageId={pageId} pageName={page?.name} from={building.from} onClose={() => setBuilding(null)}
        onCreated={() => { setBuilding(null); reload() }} />}
    </div>
  )
}

// ---------------------------------------------------------------- chooser

// The ad step's form picker: cards with questions and lead counts, a preview,
// and "+ New form" without leaving the builder.
export function InstantFormChooser({ pageId, pageName, value, onChange }) {
  const { forms, loading, error, restricted, message, reload } = useForms(pageId)
  const [preview, setPreview] = useState(null)
  const [building, setBuilding] = useState(false)
  if (!pageId) return <p className="text-xs text-text-muted">Pick the Facebook Page first; forms belong to a Page.</p>
  if (restricted) {
    return (
      <div className="space-y-1.5">
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">{message}</p>
        <input className={inputCls} value={value || ''} onChange={e => onChange(e.target.value.trim())} placeholder="Instant form ID, e.g. 1234567890123456" inputMode="numeric" />
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <ErrorNote error={error} />
      {loading && <p className="text-xs text-text-muted">Loading forms…</p>}
      <div className="max-h-[300px] overflow-y-auto space-y-1.5 pr-1">
        {forms.map(f => {
          const on = value === f.id
          return (
            <div key={f.id} className={`rounded-lg border-2 p-2.5 flex items-start gap-2 ${on ? 'border-wcs-red bg-wcs-red/5' : 'border-border'}`}>
              <button type="button" className="flex-1 min-w-0 text-left" onClick={() => onChange(f.id)}>
                <span className="block text-sm font-semibold text-text-primary truncate">{f.name}</span>
                <span className="block text-[11px] text-text-muted truncate">{(f.questions || []).map(qLabel).join(' · ')}</span>
              </button>
              {f.leads_count != null && <span className="text-[11px] text-text-muted whitespace-nowrap">{f.leads_count.toLocaleString()} leads</span>}
              <button type="button" className="text-[11px] font-semibold text-wcs-red" onClick={() => setPreview(f.id)}>Preview</button>
            </div>
          )
        })}
        {!loading && !forms.length && <p className="text-xs text-text-muted">No active forms on this Page yet.</p>}
      </div>
      <button type="button" className={btnGhost} onClick={() => setBuilding(true)}>+ New form</button>
      {preview && <FormDetail formId={preview} pageId={pageId} pageName={pageName} onClose={() => setPreview(null)}
        onUse={(form) => { onChange(form.id); setPreview(null) }} onCopy={() => { setPreview(null); setBuilding(true) }} onArchived={() => { setPreview(null); reload() }} />}
      {building && <FormBuilder pageId={pageId} pageName={pageName} onClose={() => setBuilding(false)}
        onCreated={(id) => { setBuilding(false); reload(); if (id) onChange(id) }} />}
    </div>
  )
}
