// Email for the Marketing instance: write an email in HTML, pick who gets it
// (a saved audience from Marketing Admin, or your own filters), test it, then
// send now or schedule it. Each email goes out through the contact's own club
// in GoHighLevel. How sent emails did is in Reporting → Email.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { AutomationsTable, sourceLabel } from '../reports/EmailMarketingReport'
import { getEmailMarketingCampaigns, getEmailMarketingAutomations } from '../../lib/api'
import { exportCSV } from '../../lib/export'
import { PageHeader, ErrorNote, Tabs, Field, Modal, inputCls, btnPrimary, btnGhost, cardCls, fmtNum, fmtPct, useHubMeta, clubName } from './ui'

const STATUS = {
  draft: ['Draft', 'bg-zinc-100 text-zinc-700'],
  building: ['Building list', 'bg-sky-50 text-sky-700'],
  ready: ['Ready to send', 'bg-sky-50 text-sky-700'],
  sending: ['Sending', 'bg-amber-50 text-amber-800'],
  paused: ['Paused', 'bg-amber-50 text-amber-800'],
  sent: ['Sent', 'bg-emerald-50 text-emerald-700'],
  failed: ['Failed', 'bg-red-50 text-wcs-red'],
  cancelled: ['Cancelled', 'bg-zinc-100 text-zinc-500'],
}
const EDITABLE = ['draft', 'ready', 'failed']
const WENT_OUT = ['sending', 'paused', 'sent', 'cancelled']
export const normAudience = (a) => ({
  clubs: a?.clubs || [], tags_any: a?.tags_any || [], tags_none: a?.tags_none || [], created_after: a?.created_after || '',
  fields: (a?.fields || []).map(f => ({ name: f.name || '', op: f.op || 'is', value: f.value || '' })),
})
const cleanAudience = (a) => ({ ...a, created_after: a.created_after || null, fields: a.fields.filter(f => f.name && (f.op === 'set' || f.op === 'not_set' || f.value)) })
const when = (d) => (d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—')
// The old block builder kept its blocks in a leading comment; mail never needs it.
const BLOCKS_RE = /^<!--wcs-blocks:[A-Za-z0-9+/=]*-->/

// Merge fields: what the button says, what it inserts, and the sample the preview shows.
export const MERGE_FIELDS = [
  { label: 'First name', token: '{{first_name | there}}', sample: 'Alex' },
  { label: 'Club', token: '{{club}}', sample: 'Salem' },
  { label: 'Email', token: '{{email}}', sample: 'alex@example.com' },
]
const SAMPLE = { first_name: 'Alex', club: 'Salem', email: 'alex@example.com' }
export function fillSample(text) {
  return String(text || '').replace(/\{\{\s*([a-z_]+)\s*(?:\|\s*([^}]*?)\s*)?\}\}/gi, (_, k, fb) => SAMPLE[k.toLowerCase()] ?? fb ?? '')
}
const FIELD_OPS = [['is', 'is'], ['is_not', 'is not'], ['contains', 'contains'], ['set', 'has any value'], ['not_set', 'is empty']]

export default function EmailMarketing({ go }) {
  const [openId, setOpenId] = useState(null)
  return (
    <div>
      <PageHeader title="Email" sub="Write an email, pick who gets it, then send it now or schedule it">
        {go && <button type="button" className={btnGhost} onClick={() => go('reporting/email')}>See how emails did →</button>}
      </PageHeader>
      {openId ? <EmailDetail id={openId} onBack={() => setOpenId(null)} onOpen={setOpenId} /> : <SendList onOpen={setOpenId} />}
    </div>
  )
}

function StatusChip({ s, scheduled }) {
  const [label, cls] = STATUS[s] || [s, 'bg-zinc-100 text-zinc-700']
  return <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${cls}`}>{s === 'ready' && scheduled ? `Scheduled ${when(scheduled)}` : label}</span>
}

export function audienceText(a, meta, segments) {
  if (!a?.clubs?.length) return 'No clubs picked'
  const clubs = a.clubs.length === (meta?.clubs?.length || 8) ? 'All clubs' : a.clubs.map(s => clubName(meta, s)).join(', ')
  const parts = [clubs]
  if (a.tags_any?.length) parts.push(`tagged ${a.tags_any.join(' or ')}`)
  if (a.tags_none?.length) parts.push(`not ${a.tags_none.join(', ')}`)
  if (a.created_after) parts.push(`added since ${a.created_after}`)
  for (const f of a.fields || []) {
    const op = FIELD_OPS.find(o => o[0] === f.op)?.[1] || f.op
    parts.push(`${f.name} ${op}${f.op === 'set' || f.op === 'not_set' ? '' : ` “${f.value}”`}`)
  }
  return parts.join(' · ')
}

// ---------- Drafts and scheduled ----------

function SendList({ onOpen }) {
  const meta = useHubMeta()
  const [sends, setSends] = useState(null)
  const [error, setError] = useState('')
  const [showAll, setShowAll] = useState(false)
  const load = useCallback(() => marketingHub.emailSends().then(r => setSends(r.sends)).catch(e => setError(e.message)), [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!sends?.some(s => s.status === 'sending' || s.status === 'building')) return
    const t = setInterval(load, 10000)
    return () => clearInterval(t)
  }, [sends, load])

  async function create() {
    try { const r = await marketingHub.createEmail({ name: 'New email', audience: { clubs: (meta?.clubs || []).map(c => c.slug) } }); onOpen(r.send.id) } catch (e) { setError(e.message) }
  }
  const working = (sends || []).filter(s => !WENT_OUT.includes(s.status) || s.status === 'sending' || s.status === 'paused')
  const recent = (sends || []).filter(s => ['sent', 'cancelled'].includes(s.status))
  const scheduled = working.filter(s => s.scheduled_at)
  const rows = showAll ? [...working, ...recent] : working

  return (
    <div>
      <ErrorNote error={error} />
      <div className="grid sm:grid-cols-3 gap-3 mb-4">
        <button type="button" onClick={create} className={`${cardCls} p-4 text-left hover:border-wcs-red transition-colors`}>
          <p className="text-sm font-bold text-wcs-red">+ New email</p>
          <p className="text-xs text-text-muted mt-1">Paste or write HTML, pick an audience, send or schedule.</p>
        </button>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Scheduled</p>
          <p className="text-2xl font-black text-text-primary tabular-nums mt-1">{fmtNum(scheduled.length)}</p>
          <p className="text-xs text-text-muted truncate">{scheduled[0] ? `Next: ${scheduled.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0].name} · ${when(scheduled[0].scheduled_at)}` : 'Nothing scheduled'}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Drafts</p>
          <p className="text-2xl font-black text-text-primary tabular-nums mt-1">{fmtNum(working.filter(s => !s.scheduled_at && EDITABLE.includes(s.status)).length)}</p>
          <p className="text-xs text-text-muted">{fmtNum(recent.length)} already sent</p>
        </div>
      </div>
      <div className={`${cardCls} overflow-hidden`}>
        <div className="px-4 py-3 flex items-center justify-between border-b border-border gap-2">
          <h3 className="text-sm font-bold text-text-primary">{showAll ? 'All emails' : 'Drafts, scheduled and sending'}</h3>
          <label className="text-xs text-text-muted flex items-center gap-1.5"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show sent emails too</label>
        </div>
        <div className="divide-y divide-border/70">
          {!sends && !error && <p className="py-8 text-center text-xs text-text-muted">Loading…</p>}
          {sends && rows.length === 0 && <p className="py-8 text-center text-xs text-text-muted">Nothing in progress. Start one with “New email”.</p>}
          {rows.map(s => (
            <button key={s.id} type="button" onClick={() => onOpen(s.id)} className="w-full text-left px-4 py-2.5 hover:bg-bg/60 flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-sm text-text-primary truncate">{s.name}</span>
                <span className="block text-[11px] text-text-muted truncate">{s.subject || 'No subject yet'} · {audienceText(s.audience, meta)}</span>
              </span>
              <StatusChip s={s.status} scheduled={s.scheduled_at} />
              <span className="text-xs text-text-muted tabular-nums w-24 text-right">{s.recipients_count ? `${fmtNum(s.recipients_count)} people` : ''}</span>
              <span className="text-xs text-text-muted w-28 text-right whitespace-nowrap">{when(s.scheduled_at || s.finished_at || s.updated_at)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ---------- One email ----------

function EmailDetail({ id, onBack, onOpen }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => marketingHub.emailSend(id).then(setData).catch(e => setError(e.message)), [id])
  useEffect(() => { setData(null); load() }, [load])
  useEffect(() => {
    if (!data || !['sending', 'building'].includes(data.send.status)) return
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [data, load])

  async function duplicate() {
    try { const r = await marketingHub.duplicateEmail(id); onOpen(r.send.id) } catch (e) { setError(e.message) }
  }
  async function remove() {
    if (!confirm('Delete this email and its results?')) return
    try { await marketingHub.deleteEmail(id); onBack() } catch (e) { setError(e.message) }
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <button type="button" className={btnGhost} onClick={onBack}>← Back</button>
        {data && <StatusChip s={data.send.status} scheduled={data.send.scheduled_at} />}
        <div className="ml-auto flex gap-2">
          {data && <button type="button" className={btnGhost} onClick={duplicate}>Duplicate</button>}
          {data && data.send.status !== 'sending' && <button type="button" className={`${btnGhost} !text-wcs-red`} onClick={remove}>Delete</button>}
        </div>
      </div>
      <ErrorNote error={error} />
      {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
      {data && (EDITABLE.includes(data.send.status)
        ? <Editor key={data.send.id + data.send.status} data={data} onChanged={load} />
        : <Results data={data} onChanged={load} />)}
    </div>
  )
}

// ---------- Editor ----------

// Puts a merge field at the cursor of the input or textarea it's tied to.
function MergeButtons({ target, onInsert, compact }) {
  return (
    <span className="inline-flex items-center gap-1 flex-wrap">
      {!compact && <span className="text-[11px] text-text-muted">Insert:</span>}
      {MERGE_FIELDS.map(m => (
        <button key={m.token} type="button" title={`Insert ${m.token}`}
          onMouseDown={e => e.preventDefault()}
          onClick={() => {
            const el = target.current
            const v = el?.value ?? ''
            const a = el?.selectionStart ?? v.length, b = el?.selectionEnd ?? v.length
            onInsert(v.slice(0, a) + m.token + v.slice(b))
            requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(a + m.token.length, a + m.token.length) } })
          }}
          className="px-1.5 py-0.5 rounded border border-border text-[11px] text-text-primary hover:border-wcs-red hover:text-wcs-red">
          + {m.label}
        </button>
      ))}
    </span>
  )
}

// A plain email in the house style, used when a Claude draft is picked.
function draftHtml(v) {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const paras = String(v.body || '').trim().split(/\n{2,}/).map(p => `    <p style="margin:0 0 16px;font:16px/1.6 Arial,sans-serif;color:#222">${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n')
  const button = v.cta ? `\n    <p style="margin:24px 0;text-align:center"><a href="https://wcstrength.com" style="display:inline-block;background:#C8102E;color:#fff;text-decoration:none;font:bold 16px Arial,sans-serif;padding:14px 28px;border-radius:6px">${esc(v.cta)}</a></p>` : ''
  return `<div style="max-width:600px;margin:0 auto;padding:24px">
    <p style="margin:0 0 16px;font:16px/1.6 Arial,sans-serif;color:#222">Hi {{first_name | there}},</p>
${paras}${button}
  </div>`
}

function Editor({ data, onChanged }) {
  const meta = useHubMeta()
  const s = data.send
  const [f, setF] = useState({ name: s.name, subject: s.subject || '', preheader: s.preheader || '', from_email: s.from_email || '' })
  const [html, setHtml] = useState(() => String(s.html || '').replace(BLOCKS_RE, ''))
  const [audience, setAudience] = useState(() => normAudience(s.audience))
  const [segmentId, setSegmentId] = useState(s.segment_id || null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [drafting, setDrafting] = useState(false)
  const [busy, setBusy] = useState('')
  const [preview, setPreview] = useState(null)
  const [testOpen, setTestOpen] = useState(false)
  const [sendMode, setSendMode] = useState(null) // 'now' | 'later'
  const subjectRef = useRef(null), preRef = useRef(null), htmlRef = useRef(null)

  const setVal = (k, v) => { setF(p => ({ ...p, [k]: v })); setDirty(true) }
  const audienceChanged = JSON.stringify(cleanAudience(audience)) !== JSON.stringify(cleanAudience(normAudience(s.audience))) || (segmentId || null) !== (s.segment_id || null)

  async function save() {
    setSaving(true); setMsg('')
    try {
      await marketingHub.updateEmail(s.id, { ...f, html, audience: cleanAudience(audience), segment_id: segmentId })
      setDirty(false); setMsg('Saved'); onChanged()
    } catch (e) { setMsg(e.message) } finally { setSaving(false) }
  }
  async function ensureSaved() { if (dirty || audienceChanged) await save() }

  async function build() {
    setBusy('build'); setMsg('')
    try { await ensureSaved(); const r = await marketingHub.buildAudience(s.id); setMsg(`List built: ${fmtNum(r.count)} people`); onChanged() } catch (e) { setMsg(e.message); onChanged() } finally { setBusy('') }
  }
  async function previewCount() {
    setBusy('preview')
    try { setPreview(await marketingHub.previewAudience(cleanAudience(audience))) } catch (e) { setMsg(e.message) } finally { setBusy('') }
  }
  function useDraft(v) {
    setF(p => ({ ...p, subject: v.subject || p.subject, preheader: v.preheader || p.preheader }))
    setHtml(draftHtml(v)); setDirty(true); setDrafting(false)
    setMsg('Draft added. Check the button link in the HTML, then Save.')
  }

  const ready = s.status === 'ready'
  const canSend = ready && !audienceChanged && !dirty && s.recipients_count > 0
  return (
    <div className="grid xl:grid-cols-2 gap-4">
      <div className="space-y-4 min-w-0">
        <div className={`${cardCls} p-4 space-y-3`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-text-primary">1. The email</h3>
            <button type="button" className={btnGhost} onClick={() => setDrafting(true)}>Draft with Claude</button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Name (only you see this)"><input className={inputCls} value={f.name} onChange={e => setVal('name', e.target.value)} /></Field>
            <Field label="From address" hint="Blank uses each club's GoHighLevel sender."><input className={inputCls} value={f.from_email} onChange={e => setVal('from_email', e.target.value)} placeholder="Club default" /></Field>
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <span className="text-xs font-semibold text-text-primary">Subject <span className="font-normal text-text-muted">· {fillSample(f.subject).length}/50</span></span>
              <MergeButtons target={subjectRef} onInsert={v => setVal('subject', v)} />
            </div>
            <input ref={subjectRef} className={inputCls} value={f.subject} onChange={e => setVal('subject', e.target.value)} placeholder="What lands in the inbox" />
            {fillSample(f.subject).length > 50 && <p className="text-[11px] text-amber-700 mt-1">Long subjects get cut off on phones.</p>}
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <span className="text-xs font-semibold text-text-primary">Preview text <span className="font-normal text-text-muted">· {fillSample(f.preheader).length}/90 · shows next to the subject</span></span>
              <MergeButtons target={preRef} onInsert={v => setVal('preheader', v)} />
            </div>
            <input ref={preRef} className={inputCls} value={f.preheader} onChange={e => setVal('preheader', e.target.value)} />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <span className="text-xs font-semibold text-text-primary">HTML</span>
              <MergeButtons target={htmlRef} onInsert={v => { setHtml(v); setDirty(true) }} />
            </div>
            <textarea ref={htmlRef} spellCheck={false} className={`${inputCls} min-h-[340px] font-mono text-xs leading-relaxed`} value={html}
              onChange={e => { setHtml(e.target.value); setDirty(true) }} placeholder="Paste the email's HTML here…" />
            <p className="text-[11px] text-text-muted mt-1">Merge fields like <code>{'{{first_name | there}}'}</code> are filled in for each person; the word after <code>|</code> is used when it's blank. Every email gets an unsubscribe link at the bottom.</p>
          </div>
        </div>

        <AudiencePicker value={audience} segmentId={segmentId}
          onChange={(a, seg = null) => { setAudience(a); setSegmentId(seg); setPreview(null) }}
          preview={preview} onPreview={previewCount} busy={busy === 'preview'} meta={meta} title="2. Who gets it" />

        <div className={`${cardCls} p-4 space-y-3`}>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-text-primary flex-1">3. Send or schedule</h3>
            <span className="text-xs text-text-muted">{msg}</span>
            <button type="button" className={btnGhost} disabled={saving || (!dirty && !audienceChanged)} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
          <ol className="text-xs space-y-2">
            <Step done={!!(f.subject && html.trim())} label="Subject and HTML in" />
            <Step done={ready && !audienceChanged} label={ready && !audienceChanged ? `List built: ${fmtNum(s.recipients_count)} people` : s.status === 'failed' ? `List failed: ${s.error || 'try again'}` : 'Build the list (locks in who gets it)'}
              action={<button type="button" className={btnGhost} disabled={busy === 'build' || !audience.clubs.length} onClick={build}>{busy === 'build' ? 'Building…' : ready ? 'Rebuild' : 'Build list'}</button>} />
            <Step done={false} optional label="Send yourself a test" action={<button type="button" className={btnGhost} disabled={!f.subject} onClick={async () => { await ensureSaved(); setTestOpen(true) }}>Send test</button>} />
          </ol>
          {s.scheduled_at ? (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 flex items-center gap-2 flex-wrap">
              <span className="text-sm text-sky-900 flex-1">Scheduled for <b>{when(s.scheduled_at)}</b> to {fmtNum(s.recipients_count)} people</span>
              <button type="button" className={btnGhost} onClick={async () => { await marketingHub.emailAction(s.id, 'unschedule'); onChanged() }}>Unschedule</button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={`${btnPrimary} !py-2 !text-sm`} disabled={!canSend} onClick={() => setSendMode('now')}>Send now</button>
              <button type="button" className={`${btnGhost} !py-2 !text-sm`} disabled={!canSend} onClick={() => setSendMode('later')}>Schedule…</button>
            </div>
          )}
          {(dirty || audienceChanged) && ready && <p className="text-[11px] text-amber-700">Save your changes{audienceChanged ? ' and rebuild the list' : ''} before sending.</p>}
          <p className="text-[11px] text-text-muted">Emails go out through each contact's own club in GoHighLevel at about 4 a second, so 10,000 takes around 45 minutes. A scheduled email starts within a minute of its time. You can pause or cancel at any time.</p>
        </div>
      </div>

      <div className="min-w-0">
        <div className="xl:sticky xl:top-16"><EmailPreview subject={f.subject} preheader={f.preheader} html={html} /></div>
      </div>

      {drafting && <DraftModal onClose={() => setDrafting(false)} onUse={useDraft} />}
      {testOpen && <TestModal send={s} meta={meta} audience={audience} onClose={() => setTestOpen(false)} />}
      {sendMode && <SendModal send={s} meta={meta} later={sendMode === 'later'} onClose={() => setSendMode(null)} onDone={() => { setSendMode(null); onChanged() }} />}
    </div>
  )
}

function Step({ done, label, action, optional }) {
  return (
    <li className="flex items-center gap-2">
      <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${done ? 'bg-emerald-500 text-white' : 'border border-border text-text-muted'}`} aria-hidden="true">{done ? '✓' : ''}</span>
      <span className={`flex-1 ${done ? 'text-text-primary' : 'text-text-muted'}`}>{label}{optional && <span className="text-text-muted"> (optional)</span>}</span>
      {action}
    </li>
  )
}

function EmailPreview({ subject, preheader, html }) {
  const [width, setWidth] = useState('desktop')
  const doc = useMemo(() => {
    const body = fillSample(String(html || '').replace(BLOCKS_RE, ''))
    return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{margin:0}</style></head><body>${body}<div style="text-align:center;font:12px Arial;color:#888;padding:12px">Unsubscribe link goes here</div></body></html>`
  }, [html])
  return (
    <div className={`${cardCls} overflow-hidden`}>
      <div className="px-4 py-2.5 border-b border-border flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-text-primary truncate">{fillSample(subject) || 'No subject'}</p>
          <p className="text-xs text-text-muted truncate">{fillSample(preheader) || 'No preview text'}</p>
        </div>
        <Tabs value={width} onChange={setWidth} tabs={[{ key: 'desktop', label: 'Desktop' }, { key: 'phone', label: 'Phone' }]} />
      </div>
      <div className="bg-bg flex justify-center p-3">
        <iframe title="Email preview" sandbox="allow-popups" srcDoc={doc} className="bg-white rounded border border-border" style={{ width: width === 'phone' ? 375 : '100%', height: 720 }} />
      </div>
      <p className="px-4 py-2 text-[11px] text-text-muted border-t border-border">Live preview with sample merge fields (Alex · Salem).</p>
    </div>
  )
}

// ---------- Audience ----------

// Clubs, tags, date added and custom fields. With saved audiences (Marketing
// Admin) on top: picking one copies its filters; changing a filter after that
// makes it a one-off audience for this email.
export function AudiencePicker({ value, onChange, segmentId, preview, onPreview, busy, meta, title = 'Who gets it', showSaved = true }) {
  const [tags, setTags] = useState(null)
  const [ready, setReady] = useState({})
  const [q, setQ] = useState('')
  const [segments, setSegments] = useState(null)
  const [fields, setFields] = useState(null)
  const clubs = meta?.clubs || []
  const key = value.clubs.slice().sort().join(',')
  useEffect(() => {
    let live = true
    marketingHub.emailTags(value.clubs).then(r => { if (live) { setTags(r.tags); setReady(r.ready || {}) } }).catch(() => { if (live) setTags([]) })
    return () => { live = false }
  }, [key])
  useEffect(() => {
    if (showSaved) marketingHub.segments().then(r => setSegments(r.segments)).catch(() => setSegments([]))
    marketingHub.emailFields().then(r => setFields(r.fields)).catch(() => setFields([]))
  }, [showSaved])
  const edit = (a) => onChange(a, null)
  const toggle = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])
  const shown = (tags || []).filter(t => !q || t.tag.includes(q.toLowerCase())).slice(0, 80)
  const seg = segments?.find(x => x.id === segmentId)

  return (
    <div className={`${cardCls} p-4 space-y-3`}>
      <h3 className="text-sm font-bold text-text-primary">{title}</h3>
      {showSaved && (
        <Field label="Saved audience" hint={segments?.length === 0 ? 'Save audiences you use often in Marketing Admin → Audiences.' : seg?.description || undefined}>
          <select className={inputCls} value={segmentId || ''} onChange={e => {
            const sg = segments.find(x => x.id === e.target.value)
            if (sg) onChange(normAudience(sg.audience), sg.id); else onChange(value, null)
          }}>
            <option value="">{segmentId ? 'Custom (filters below)' : 'Custom (filters below)'}</option>
            {(segments || []).map(sg => <option key={sg.id} value={sg.id}>{sg.name}</option>)}
          </select>
        </Field>
      )}
      <div>
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Clubs</span>
          <button type="button" className="text-[11px] text-wcs-red font-semibold" onClick={() => edit({ ...value, clubs: clubs.map(c => c.slug) })}>All</button>
          <button type="button" className="text-[11px] text-text-muted" onClick={() => edit({ ...value, clubs: [] })}>None</button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {clubs.map(c => (
            <button key={c.slug} type="button" aria-pressed={value.clubs.includes(c.slug)} onClick={() => edit({ ...value, clubs: toggle(value.clubs, c.slug) })}
              title={ready[c.slug] === false ? 'This club has no GoHighLevel key on the API service, so nobody there can be emailed' : undefined}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${value.clubs.includes(c.slug) ? 'bg-wcs-red text-white border-wcs-red' : 'border-border text-text-muted hover:text-text-primary'}`}>
              {c.name}{ready[c.slug] === false ? ' ⚠' : ''}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
          <span className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Tags</span>
          <span className="text-[11px] text-text-muted">Click once to require (any of), twice to exclude, again to clear.</span>
          <input className={`${inputCls} !w-40 !py-1 text-xs ml-auto`} placeholder="Find a tag" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        {!tags && <p className="text-xs text-text-muted">Loading tags…</p>}
        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
          {shown.map(t => {
            const inc = value.tags_any.includes(t.tag), exc = value.tags_none.includes(t.tag)
            return (
              <button key={t.tag} type="button" onClick={() => {
                if (!inc && !exc) edit({ ...value, tags_any: [...value.tags_any, t.tag] })
                else if (inc) edit({ ...value, tags_any: value.tags_any.filter(x => x !== t.tag), tags_none: [...value.tags_none, t.tag] })
                else edit({ ...value, tags_none: value.tags_none.filter(x => x !== t.tag) })
              }}
                className={`px-2 py-0.5 rounded-full text-[11px] border ${inc ? 'bg-emerald-600 text-white border-emerald-600' : exc ? 'bg-zinc-700 text-white border-zinc-700 line-through' : 'border-border text-text-primary hover:border-text-muted'}`}>
                {t.tag} <span className="opacity-70 tabular-nums">{fmtNum(t.contacts)}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div>
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Custom fields</span>
          <span className="text-[11px] text-text-muted">All must match.</span>
          <button type="button" className="text-[11px] text-wcs-red font-semibold ml-auto" onClick={() => edit({ ...value, fields: [...value.fields, { name: '', op: 'is', value: '' }] })}>+ Add field filter</button>
        </div>
        <datalist id="mkt-field-names">{(fields || []).map(f => <option key={f.name} value={f.name} />)}</datalist>
        {value.fields.length === 0 && <p className="text-xs text-text-muted">None. Example: Member Status is Active.</p>}
        <div className="space-y-1.5">
          {value.fields.map((f, i) => {
            const put = (patch) => edit({ ...value, fields: value.fields.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
            return (
              <div key={i} className="flex gap-1.5 items-center">
                <input list="mkt-field-names" className={`${inputCls} !py-1 text-xs flex-1 min-w-0`} placeholder="Field name" value={f.name} onChange={e => put({ name: e.target.value })} aria-label="Custom field" />
                <select className={`${inputCls} !w-auto !py-1 text-xs`} value={f.op} onChange={e => put({ op: e.target.value })} aria-label="Condition">
                  {FIELD_OPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                {f.op !== 'set' && f.op !== 'not_set' && <input className={`${inputCls} !py-1 text-xs flex-1 min-w-0`} placeholder="Value" value={f.value} onChange={e => put({ value: e.target.value })} aria-label="Value" />}
                <button type="button" className="text-text-muted hover:text-wcs-red px-1" aria-label="Remove filter" onClick={() => edit({ ...value, fields: value.fields.filter((_, j) => j !== i) })}>×</button>
              </div>
            )
          })}
        </div>
      </div>
      <div className="flex items-end gap-3 flex-wrap">
        <Field label="Added to GoHighLevel since (optional)"><input type="date" className={`${inputCls} !w-auto`} value={value.created_after || ''} onChange={e => edit({ ...value, created_after: e.target.value })} /></Field>
        {onPreview && <button type="button" className={btnGhost} disabled={busy || !value.clubs.length} onClick={onPreview}>{busy ? 'Counting…' : 'Count people'}</button>}
        {preview && <span className="text-sm text-text-primary"><b className="tabular-nums">{fmtNum(preview.count)}</b> people</span>}
      </div>
      <p className="text-xs text-text-muted">{seg ? <b className="text-text-primary">{seg.name}: </b> : null}{audienceText(value, meta)}. Contacts with no email, on Do Not Disturb, or who unsubscribed from a portal email are left out. Each address gets one copy even if it's at two clubs.</p>
      {preview && preview.count > 0 && (
        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <div>
            <p className="font-semibold text-text-primary mb-1">By club</p>
            {Object.entries(preview.byClub).sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k} className="flex justify-between"><span className="text-text-muted">{clubName(meta, k)}</span><span className="tabular-nums">{fmtNum(v)}</span></div>)}
          </div>
          <div>
            <p className="font-semibold text-text-primary mb-1">A few of them</p>
            {preview.sample.map(p => <div key={p.email} className="truncate text-text-muted">{p.first_name || '—'} · {p.email}</div>)}
          </div>
        </div>
      )}
    </div>
  )
}

// ---------- Modals ----------

function DraftModal({ onClose, onUse }) {
  const [brief, setBrief] = useState({ goal: '', offer: '', audience: '', cta: '', details: '' })
  const [out, setOut] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setBrief(p => ({ ...p, [k]: e.target.value }))
  async function go() {
    setBusy(true); setError('')
    try { const r = await marketingHub.generateCopy({ format: 'email', variations: 3, brief }); setOut(r.generation.output.variations) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Draft with Claude" onClose={onClose} wide>
      <div className="grid sm:grid-cols-2 gap-3 mb-3">
        <Field label="What's the email for?"><input className={inputCls} value={brief.goal} onChange={set('goal')} placeholder="January membership push" /></Field>
        <Field label="Offer"><input className={inputCls} value={brief.offer} onChange={set('offer')} placeholder="$0 enrollment through Jan 31" /></Field>
        <Field label="Who it's going to"><input className={inputCls} value={brief.audience} onChange={set('audience')} placeholder="Past members" /></Field>
        <Field label="What should they do?"><input className={inputCls} value={brief.cta} onChange={set('cta')} placeholder="Book a tour" /></Field>
      </div>
      <Field label="Anything else"><textarea className={`${inputCls} min-h-[70px]`} value={brief.details} onChange={set('details')} /></Field>
      <div className="flex items-center gap-2 mt-3">
        <span className="text-xs text-text-muted flex-1">Written in the default brand voice.</span>
        <button type="button" className={btnPrimary} disabled={busy || !brief.goal} onClick={go}>{busy ? 'Writing…' : out ? 'Write again' : 'Write 3 versions'}</button>
      </div>
      <ErrorNote error={error} />
      {out && (
        <div className="grid md:grid-cols-3 gap-3 mt-4">
          {out.map((v, i) => (
            <div key={i} className="rounded-lg border border-border p-3 text-xs flex flex-col">
              <p className="font-bold text-text-primary">{v.subject}</p>
              <p className="text-text-muted mb-2">{v.preheader}</p>
              <p className="text-text-primary whitespace-pre-line flex-1 line-clamp-[12]">{v.body}</p>
              {v.cta && <p className="mt-2 text-[11px] font-semibold uppercase text-text-muted">Button: {v.cta}</p>}
              <button type="button" className={`${btnPrimary} mt-2`} onClick={() => onUse(v)}>Use this one</button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}

function TestModal({ send, meta, audience, onClose }) {
  const [club, setClub] = useState(audience.clubs[0] || meta?.clubs?.[0]?.slug || '')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  async function go() {
    setBusy(true); setMsg('')
    try { await marketingHub.testEmail(send.id, club, to); setMsg('Sent. Check the inbox (and spam) in a minute.') } catch (e) { setMsg(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Send a test" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Send it through" hint="The address must already be a contact in this club's GoHighLevel."><select className={inputCls} value={club} onChange={e => setClub(e.target.value)}>{(meta?.clubs || []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></Field>
        <Field label="Email address"><input type="email" className={inputCls} value={to} onChange={e => setTo(e.target.value)} placeholder="you@…" /></Field>
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-muted flex-1">{msg}</span>
          <button type="button" className={btnPrimary} disabled={busy || !to || !club} onClick={go}>{busy ? 'Sending…' : 'Send test'}</button>
        </div>
      </div>
    </Modal>
  )
}

function SendModal({ send, meta, later, onClose, onDone }) {
  const [at, setAt] = useState(() => { const d = new Date(Date.now() + 3600000); d.setMinutes(0, 0, 0); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) })
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const n = send.recipients_count || 0
  const needsTyping = n >= 1000
  async function go() {
    setBusy(true); setError('')
    try { await marketingHub.sendEmail(send.id, later ? new Date(at).toISOString() : undefined); onDone() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={later ? 'Schedule this email' : 'Send this email'} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-text-primary"><b>{fillSample(send.subject)}</b> to <b className="tabular-nums">{fmtNum(n)}</b> people · {audienceText(send.audience, meta)}.</p>
        <p className="text-xs text-text-muted">About {Math.max(1, Math.round(n / 4 / 60))} minutes to send. This can't be unsent, but you can pause or cancel what hasn't gone yet.</p>
        {later && <Field label="Send at (your time)" hint="In your computer's time zone. Sending starts within a minute of this time."><input type="datetime-local" className={inputCls} value={at} min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} onChange={e => setAt(e.target.value)} /></Field>}
        {needsTyping && <Field label={`Type ${n} to confirm`}><input className={inputCls} value={typed} onChange={e => setTyped(e.target.value)} inputMode="numeric" /></Field>}
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={busy || (needsTyping && typed.replace(/\D/g, '') !== String(n))} onClick={go}>{busy ? 'Starting…' : later ? 'Schedule' : `Send to ${fmtNum(n)}`}</button>
        </div>
      </div>
    </Modal>
  )
}

// ---------- Results ----------

export function Results({ data, onChanged }) {
  const meta = useHubMeta()
  const { send: s, stats: st, problems } = data
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const done = st.sent + st.failed + st.skipped
  const base = st.delivered || st.sent
  async function act(a) {
    if (a === 'cancel' && !confirm('Cancel the rest of this send? What already went out stays sent.')) return
    setBusy(a); setMsg('')
    try { await marketingHub.emailAction(s.id, a); onChanged() } catch (e) { setMsg(e.message) } finally { setBusy('') }
  }
  async function sync() {
    setBusy('sync'); setMsg('')
    try { const r = await marketingHub.syncEmailStats(s.id); setMsg(`Checked ${fmtNum(r.checked)} messages`); onChanged() } catch (e) { setMsg(e.message) } finally { setBusy('') }
  }
  const funnel = [
    ['In the list', st.recipients, null],
    ['Sent', st.sent, st.recipients ? st.sent / st.recipients : null],
    ['Delivered', st.delivered, st.sent ? st.delivered / st.sent : null],
    ['Opened', st.opened, base ? st.opened / base : null],
    ['Clicked', st.clicked, base ? st.clicked / base : null],
  ]
  const max = Math.max(1, st.recipients)

  return (
    <div className="grid xl:grid-cols-5 gap-4">
      <div className="xl:col-span-3 space-y-4">
        <div className={`${cardCls} p-4`}>
          <div className="flex items-center gap-2 flex-wrap mb-2">
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-bold text-text-primary truncate">{fillSample(s.subject)}</h3>
              <p className="text-xs text-text-muted">{audienceText(s.audience, meta)} · started {when(s.started_at)}{s.finished_at ? ` · finished ${when(s.finished_at)}` : ''}</p>
            </div>
            {s.status === 'sending' && <button type="button" className={btnGhost} disabled={!!busy} onClick={() => act('pause')}>Pause</button>}
            {s.status === 'paused' && <button type="button" className={btnPrimary} disabled={!!busy} onClick={() => act('resume')}>Resume</button>}
            {['sending', 'paused'].includes(s.status) && <button type="button" className={`${btnGhost} !text-wcs-red`} disabled={!!busy} onClick={() => act('cancel')}>Cancel</button>}
            <button type="button" className={btnGhost} disabled={!!busy} onClick={sync}>{busy === 'sync' ? 'Checking…' : 'Refresh results'}</button>
          </div>
          {['sending', 'paused'].includes(s.status) && (
            <div className="mb-3">
              <div className="flex justify-between text-xs text-text-muted mb-1"><span>{fmtNum(done)} of {fmtNum(st.recipients)} handled</span><span>{fmtNum(st.queued)} to go</span></div>
              <div className="h-2 rounded-full bg-bg overflow-hidden"><div className="h-full bg-wcs-red rounded-full transition-all" style={{ width: `${(done / max) * 100}%` }} /></div>
            </div>
          )}
          {msg && <p className="text-xs text-text-muted mb-2">{msg}</p>}
          <div className="space-y-2">
            {funnel.map(([label, v, rate]) => (
              <div key={label}>
                <div className="flex items-center justify-between text-xs mb-0.5">
                  <span className="text-text-primary font-medium">{label}</span>
                  <span className="tabular-nums text-text-primary"><b>{fmtNum(v)}</b>{rate != null && <span className="text-text-muted"> · {fmtPct(rate)}</span>}</span>
                </div>
                <div className="h-2 rounded-full bg-bg overflow-hidden"><div className="h-full rounded-full bg-wcs-red/80" style={{ width: `${Math.max(0.5, (v / max) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs">
            <Mini label="Bounced" v={st.bounced} r={st.bounce_rate} />
            <Mini label="Unsubscribed" v={st.unsubscribed} r={st.unsubscribe_rate} />
            <Mini label="Failed" v={st.failed} />
            <Mini label="Skipped" v={st.skipped} hint="On Do Not Disturb or not found" />
          </div>
          {s.stats_synced_at && <p className="text-[11px] text-text-muted mt-3">Results last checked {when(s.stats_synced_at)}. They refresh on their own every hour for ten days.</p>}
        </div>

        <div className={`${cardCls} p-4 overflow-x-auto`}>
          <h3 className="text-sm font-bold text-text-primary mb-2">By club</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted">
              <th className="text-left py-1.5">Club</th><th className="text-right">Sent</th><th className="text-right">Delivered</th><th className="text-right">Open rate</th><th className="text-right">Click rate</th><th className="text-right">Bounced</th><th className="text-right">Unsub.</th>
            </tr></thead>
            <tbody>
              {Object.entries(st.byClub || {}).sort((a, b) => b[1].sent - a[1].sent).map(([k, c]) => (
                <tr key={k} className="border-t border-border/60">
                  <td className="py-1.5">{clubName(meta, k)}</td>
                  <td className="text-right tabular-nums">{fmtNum(c.sent)}</td>
                  <td className="text-right tabular-nums">{fmtNum(c.delivered)}</td>
                  <td className="text-right tabular-nums">{fmtPct(c.open_rate)}</td>
                  <td className="text-right tabular-nums">{fmtPct(c.click_rate)}</td>
                  <td className="text-right tabular-nums">{fmtNum(c.bounced)}</td>
                  <td className="text-right tabular-nums">{fmtNum(c.unsubscribed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {problems.length > 0 && (
          <div className={`${cardCls} p-4`}>
            <h3 className="text-sm font-bold text-text-primary mb-2">Didn't go out ({fmtNum(st.failed + st.skipped)})</h3>
            <div className="divide-y divide-border/60 max-h-72 overflow-y-auto text-xs">
              {problems.map((p, i) => (
                <div key={i} className="py-1.5 flex gap-3">
                  <span className="text-text-primary w-56 truncate">{p.email}</span>
                  <span className="text-text-muted w-24">{clubName(meta, p.location_slug)}</span>
                  <span className={p.status === 'failed' ? 'text-wcs-red' : 'text-text-muted'}>{p.status}: {p.error || '—'}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="xl:col-span-2">
        <EmailPreview subject={s.subject} preheader={s.preheader} html={s.html} />
      </div>
    </div>
  )
}

function Mini({ label, v, r, hint }) {
  return (
    <div className="rounded-lg bg-bg px-3 py-2" title={hint}>
      <p className="text-[11px] text-text-muted">{label}</p>
      <p className="text-base font-bold text-text-primary tabular-nums">{fmtNum(v)}{r != null && <span className="text-xs font-normal text-text-muted"> · {fmtPct(r)}</span>}</p>
    </div>
  )
}

// ---------- Reporting ----------

// Every email that went out in a date range, in one table: sends from the
// portal and GoHighLevel's own campaigns (bulk emails and workflow campaigns
// that finished). A portal send opens its full breakdown when clicked.
// clubs: slugs to keep, or null for all.
export function EmailCampaignsReport({ start, end, clubs }) {
  const meta = useHubMeta()
  const [sends, setSends] = useState(null)
  const [ghl, setGhl] = useState(null)
  const [auto, setAuto] = useState(null)
  const [error, setError] = useState('')
  const [ghlError, setGhlError] = useState('')
  const [src, setSrc] = useState('all')
  const [sort, setSort] = useState({ col: 'when', dir: 'desc' })
  const [openId, setOpenId] = useState(null)
  const [detail, setDetail] = useState(null)
  useEffect(() => { marketingHub.emailSends().then(r => setSends(r.sends)).catch(e => setError(e.message)) }, [])
  const oneClub = clubs?.length === 1 ? clubs[0] : ''
  useEffect(() => {
    let live = true
    setGhl(null); setGhlError('')
    const params = { location_slug: oneClub, start_date: start, end_date: end }
    getEmailMarketingCampaigns(params).then(r => { if (live) setGhl(r.campaigns || []) }).catch(e => { if (live) { setGhl([]); setGhlError(e.message) } })
    getEmailMarketingAutomations(params).then(r => { if (live) setAuto(r) }).catch(() => { if (live) setAuto(null) })
    return () => { live = false }
  }, [start, end, oneClub])
  const loadDetail = useCallback(() => { if (openId) marketingHub.emailSend(openId).then(setDetail).catch(e => setError(e.message)) }, [openId])
  useEffect(() => { setDetail(null); loadDetail() }, [loadDetail])

  const rows = useMemo(() => {
    const out = []
    for (const s of sends || []) {
      if (!WENT_OUT.includes(s.status) || !s.started_at) continue
      const d = s.started_at.slice(0, 10)
      if (d < start || d > end) continue
      if (clubs && !(s.audience?.clubs || []).some(c => clubs.includes(c))) continue
      const st = s.stats || {}
      out.push({
        key: 'p' + s.id, id: s.id, source: 'portal', type: 'Portal email', name: s.name, subject: fillSample(s.subject),
        who: audienceText(s.audience, meta), when: s.started_at, status: s.status,
        sent: st.sent || 0, delivered: st.delivered || st.sent || 0, opened: st.opened || 0, clicked: st.clicked || 0,
        bounced: st.bounced || 0, unsub: st.unsubscribed || 0,
      })
    }
    for (const r of ghl || []) {
      if (clubs && !clubs.includes(r.location)) continue
      out.push({
        key: 'g' + (r.source_id || r.name) + r.location, source: 'ghl', type: `GoHighLevel ${sourceLabel(r.source).toLowerCase()}`, name: r.name || '—', subject: r.subject || '',
        who: clubName(meta, r.location), when: r.completed_at, status: r.status,
        sent: Number(r.sent || 0), delivered: Number(r.delivered || 0), opened: Number(r.opened || 0), clicked: Number(r.clicked || 0),
        bounced: Number(r.bounced || 0), unsub: Number(r.unsubscribed || 0),
      })
    }
    return out
  }, [sends, ghl, start, end, clubs, meta])

  const shown = useMemo(() => {
    const list = rows.filter(r => src === 'all' || r.source === src)
    const rate = (r, k) => (r.delivered ? r[k] / r.delivered : -1)
    const get = { when: r => r.when || '', name: r => (r.name || '').toLowerCase(), sent: r => r.sent, open: r => rate(r, 'opened'), click: r => rate(r, 'clicked'), unsub: r => r.unsub, bounced: r => r.bounced }[sort.col]
    const dir = sort.dir === 'asc' ? 1 : -1
    return list.sort((a, b) => { const x = get(a), y = get(b); return typeof x === 'string' ? dir * x.localeCompare(y) : dir * (x - y) })
  }, [rows, src, sort])

  const agg = shown.reduce((t, r) => ({ sent: t.sent + r.sent, delivered: t.delivered + r.delivered, opened: t.opened + r.opened, clicked: t.clicked + r.clicked, unsub: t.unsub + r.unsub, bounced: t.bounced + r.bounced }), { sent: 0, delivered: 0, opened: 0, clicked: 0, unsub: 0, bounced: 0 })
  const count = (k) => rows.filter(r => k === 'all' || r.source === k).length
  const sortBy = (col) => setSort(s => (s.col === col ? { col, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { col, dir: 'desc' }))
  const Th = ({ col, children, left }) => (
    <th className={`${left ? 'text-left px-4' : 'text-right px-2'} py-2 cursor-pointer select-none hover:text-text-primary`} onClick={() => sortBy(col)}
      aria-sort={sort.col === col ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      {children}{sort.col === col ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
    </th>
  )
  function exportRows() {
    exportCSV([['Sent on', 'Email', 'Subject', 'Type', 'Audience / club', 'Recipients', 'Delivered', 'Opened', 'Clicked', 'Bounced', 'Unsubscribed'],
      ...shown.map(r => [r.when ? r.when.slice(0, 10) : '', r.name, r.subject, r.type, r.who, r.sent, r.delivered, r.opened, r.clicked, r.bounced, r.unsub])],
    `email-campaigns-${start}_to_${end}`)
  }

  if (openId) return (
    <div>
      <button type="button" className={`${btnGhost} mb-3`} onClick={() => setOpenId(null)}>← All emails</button>
      {!detail ? <p className="text-sm text-text-muted">Loading…</p> : <Results data={detail} onChanged={loadDetail} />}
    </div>
  )
  const loading = !sends || !ghl
  return (
    <div>
      <ErrorNote error={error} />
      {ghlError && <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">GoHighLevel campaigns couldn't load: {ghlError}</p>}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 mb-4">
        <Tile label="Emails sent" value={fmtNum(agg.sent)} sub={`${shown.length} ${shown.length === 1 ? 'campaign' : 'campaigns'}`} />
        <Tile label="Delivered" value={fmtPct(agg.sent ? agg.delivered / agg.sent : null)} />
        <Tile label="Open rate" value={fmtPct(agg.delivered ? agg.opened / agg.delivered : null)} />
        <Tile label="Click rate" value={fmtPct(agg.delivered ? agg.clicked / agg.delivered : null)} />
        <Tile label="Bounced" value={fmtNum(agg.bounced)} sub={fmtPct(agg.sent ? agg.bounced / agg.sent : null)} />
        <Tile label="Unsubscribed" value={fmtNum(agg.unsub)} sub={fmtPct(agg.sent ? agg.unsub / agg.sent : null)} />
      </div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <Tabs value={src} onChange={setSrc} tabs={[
          { key: 'all', label: `All (${count('all')})` },
          { key: 'portal', label: `Sent from portal (${count('portal')})` },
          { key: 'ghl', label: `GoHighLevel (${count('ghl')})` },
        ]} />
        {clubs && clubs.length > 1 && <span className="text-[11px] text-text-muted">GoHighLevel campaigns are filtered to the clubs picked.</span>}
        <button type="button" className={`${btnGhost} ml-auto`} disabled={!shown.length} onClick={exportRows}>Export CSV</button>
      </div>
      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted bg-bg/60">
            <Th col="name" left>Email</Th><Th col="sent">Recipients</Th>
            <th className="text-right px-2">Delivered</th><Th col="open">Opened</Th><Th col="click">Clicked</Th><Th col="bounced">Bounced</Th><Th col="unsub">Unsub.</Th><Th col="when">Sent on</Th>
          </tr></thead>
          <tbody className="divide-y divide-border/70">
            {loading && !rows.length && <tr><td colSpan={8} className="py-8 text-center text-xs text-text-muted">Loading…</td></tr>}
            {!loading && shown.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-xs text-text-muted">No emails went out in this range.</td></tr>}
            {shown.map(r => (
              <tr key={r.key} className={r.source === 'portal' ? 'hover:bg-bg/60 cursor-pointer' : ''} onClick={r.source === 'portal' ? () => setOpenId(r.id) : undefined}>
                <td className="py-2 px-4 min-w-[260px]">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold text-text-primary">{r.name}</span>
                    {r.source === 'portal' && r.status !== 'sent' && <StatusChip s={r.status} />}
                  </span>
                  <span className="block text-[11px] text-text-muted truncate max-w-[380px]">{[r.subject, r.who].filter(Boolean).join(' · ')}</span>
                  <span className={`inline-block mt-0.5 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-px rounded ${r.source === 'portal' ? 'bg-violet-50 text-violet-700' : 'bg-bg text-text-muted'}`}>{r.type}</span>
                </td>
                <td className="text-right px-2 tabular-nums">{fmtNum(r.sent)}</td>
                <td className="text-right px-2 tabular-nums">{r.sent ? fmtPct(r.delivered / r.sent) : '—'}</td>
                <td className="text-right px-2 tabular-nums">{r.delivered ? <><b className="text-text-primary">{fmtPct(r.opened / r.delivered)}</b> <span className="text-[11px] text-text-muted">({fmtNum(r.opened)})</span></> : '—'}</td>
                <td className="text-right px-2 tabular-nums">{r.delivered ? <><b className="text-text-primary">{fmtPct(r.clicked / r.delivered)}</b> <span className="text-[11px] text-text-muted">({fmtNum(r.clicked)})</span></> : '—'}</td>
                <td className={`text-right px-2 tabular-nums ${r.bounced ? 'text-wcs-red' : ''}`}>{r.bounced ? fmtNum(r.bounced) : '—'}</td>
                <td className="text-right px-2 tabular-nums">{r.unsub ? fmtNum(r.unsub) : '—'}</td>
                <td className="text-right px-4 text-xs text-text-muted whitespace-nowrap">{when(r.when)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-text-muted mt-2">Rates are over delivered emails. Portal opens and clicks come from GoHighLevel's status for each message, checked for about ten days after sending; GoHighLevel campaign numbers are its own. Apple Mail opens every email it downloads, so treat open rates as a rough guide and clicks as the real signal.</p>
      <div className="mt-5 marketing-embed"><AutomationsTable data={auto} /></div>
    </div>
  )
}

function Tile({ label, value, sub }) {
  return (
    <div className={`${cardCls} px-4 py-3`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">{label}</p>
      <p className="text-2xl font-black text-text-primary tabular-nums mt-1">{value}</p>
      {sub && <p className="text-xs text-text-muted mt-0.5">{sub}</p>}
    </div>
  )
}

