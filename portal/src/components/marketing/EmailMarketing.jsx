// Email for the Marketing instance: write an email, pick who gets it from the
// GoHighLevel contacts, test it, send it through each club's GoHighLevel and
// watch how it does. Sending is done by the API worker one message at a time.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { marketingHub } from '../../lib/api'
import EmailMarketingReport from '../reports/EmailMarketingReport'
import { PageHeader, ErrorNote, Tabs, Field, Modal, RangePicker, rangeFor, inputCls, btnPrimary, btnGhost, cardCls, fmtNum, fmtPct, useHubMeta, clubName } from './ui'

const STATUS = {
  draft: ['Draft', 'bg-zinc-100 text-zinc-700'],
  building: ['Building list', 'bg-sky-50 text-sky-700'],
  ready: ['Ready', 'bg-sky-50 text-sky-700'],
  sending: ['Sending', 'bg-amber-50 text-amber-800'],
  paused: ['Paused', 'bg-amber-50 text-amber-800'],
  sent: ['Sent', 'bg-emerald-50 text-emerald-700'],
  failed: ['Failed', 'bg-red-50 text-wcs-red'],
  cancelled: ['Cancelled', 'bg-zinc-100 text-zinc-500'],
}
const EDITABLE = ['draft', 'ready', 'failed']
const normAudience = (a) => ({ clubs: a?.clubs || [], tags_any: a?.tags_any || [], tags_none: a?.tags_none || [], created_after: a?.created_after || '' })
const when = (d) => (d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—')

export default function EmailMarketing() {
  const [tab, setTab] = useState('sends')
  const [openId, setOpenId] = useState(null)
  return (
    <div>
      <PageHeader title="Email" sub="Write, send and measure emails through each club's GoHighLevel">
        <Tabs value={tab} onChange={(t) => { setTab(t); setOpenId(null) }} tabs={[{ key: 'sends', label: 'Emails from the portal' }, { key: 'ghl', label: 'GoHighLevel campaigns & automations' }]} />
      </PageHeader>
      {tab === 'sends' && (openId ? <EmailDetail id={openId} onBack={() => setOpenId(null)} onOpen={setOpenId} /> : <SendList onOpen={setOpenId} />)}
      {tab === 'ghl' && <GhlReport />}
    </div>
  )
}

function StatusChip({ s, scheduled }) {
  const [label, cls] = STATUS[s] || [s, 'bg-zinc-100 text-zinc-700']
  return <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${cls}`}>{s === 'ready' && scheduled ? `Scheduled ${when(scheduled)}` : label}</span>
}

function audienceText(a, meta) {
  if (!a?.clubs?.length) return 'No clubs picked'
  const clubs = a.clubs.length === (meta?.clubs?.length || 8) ? 'All clubs' : a.clubs.map(s => clubName(meta, s)).join(', ')
  const parts = [clubs]
  if (a.tags_any?.length) parts.push(`tagged ${a.tags_any.join(' or ')}`)
  if (a.tags_none?.length) parts.push(`not ${a.tags_none.join(', ')}`)
  if (a.created_after) parts.push(`added since ${a.created_after}`)
  return parts.join(' · ')
}

// ---------- List ----------

function SendList({ onOpen }) {
  const meta = useHubMeta()
  const [sends, setSends] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => marketingHub.emailSends().then(r => setSends(r.sends)).catch(e => setError(e.message)), [])
  useEffect(() => { load() }, [load])
  // Keep the list moving while something is going out.
  useEffect(() => {
    if (!sends?.some(s => s.status === 'sending' || s.status === 'building')) return
    const t = setInterval(load, 10000)
    return () => clearInterval(t)
  }, [sends, load])

  async function create() {
    try { const r = await marketingHub.createEmail({ name: 'New email', audience: { clubs: (meta?.clubs || []).map(c => c.slug) } }); onOpen(r.send.id) } catch (e) { setError(e.message) }
  }
  const sent = (sends || []).filter(s => s.stats?.sent)
  const agg = sent.reduce((t, s) => ({ sent: t.sent + s.stats.sent, delivered: t.delivered + (s.stats.delivered || s.stats.sent), opened: t.opened + s.stats.opened, clicked: t.clicked + s.stats.clicked, unsub: t.unsub + s.stats.unsubscribed }), { sent: 0, delivered: 0, opened: 0, clicked: 0, unsub: 0 })

  return (
    <div>
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        <Tile label="Emails sent" value={fmtNum(agg.sent)} sub={`${sent.length} sends`} />
        <Tile label="Delivered" value={fmtPct(agg.sent ? agg.delivered / agg.sent : null)} />
        <Tile label="Open rate" value={fmtPct(agg.delivered ? agg.opened / agg.delivered : null)} />
        <Tile label="Click rate" value={fmtPct(agg.delivered ? agg.clicked / agg.delivered : null)} />
        <Tile label="Unsubscribed" value={fmtNum(agg.unsub)} sub={fmtPct(agg.sent ? agg.unsub / agg.sent : null)} />
      </div>
      <div className={`${cardCls} overflow-hidden`}>
        <div className="px-4 py-3 flex items-center justify-between border-b border-border">
          <h3 className="text-sm font-bold text-text-primary">Emails</h3>
          <button type="button" className={btnPrimary} onClick={create}>+ New email</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-[11px] uppercase tracking-wider text-text-muted bg-bg/60">
              <th className="text-left py-2 px-4">Email</th><th className="text-left px-2">Status</th><th className="text-right px-2">Recipients</th><th className="text-right px-2">Sent</th>
              <th className="text-right px-2">Delivered</th><th className="text-right px-2">Opened</th><th className="text-right px-2">Clicked</th><th className="text-right px-2">Unsub.</th><th className="text-right px-4">When</th>
            </tr></thead>
            <tbody className="divide-y divide-border/70">
              {!sends && !error && <tr><td colSpan={9} className="py-8 text-center text-xs text-text-muted">Loading…</td></tr>}
              {sends?.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-xs text-text-muted">No emails yet. Start one with “New email”.</td></tr>}
              {sends?.map(s => {
                const st = s.stats
                const base = st ? (st.delivered || st.sent) : 0
                return (
                  <tr key={s.id} className="hover:bg-bg/60 cursor-pointer" onClick={() => onOpen(s.id)}>
                    <td className="py-2 px-4 min-w-[240px]">
                      <span className="block font-semibold text-text-primary">{s.name}</span>
                      <span className="block text-[11px] text-text-muted truncate max-w-[360px]">{s.subject || 'No subject yet'} · {audienceText(s.audience, meta)}</span>
                    </td>
                    <td className="px-2"><StatusChip s={s.status} scheduled={s.scheduled_at} /></td>
                    <td className="text-right px-2 tabular-nums">{fmtNum(s.recipients_count)}</td>
                    <td className="text-right px-2 tabular-nums">{st ? fmtNum(st.sent) : '—'}</td>
                    <td className="text-right px-2 tabular-nums">{st?.sent ? fmtPct(st.delivered / st.sent) : '—'}</td>
                    <td className="text-right px-2 tabular-nums">{base ? fmtPct(st.opened / base) : '—'}</td>
                    <td className="text-right px-2 tabular-nums">{base ? fmtPct(st.clicked / base) : '—'}</td>
                    <td className="text-right px-2 tabular-nums">{st ? fmtNum(st.unsubscribed) : '—'}</td>
                    <td className="text-right px-4 text-xs text-text-muted whitespace-nowrap">{when(s.finished_at || s.started_at || s.scheduled_at || s.updated_at)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] text-text-muted mt-2">Opens and clicks come from GoHighLevel's status for each message, checked for about ten days after sending. Apple Mail opens every email it downloads, so treat open rates as a rough guide and clicks as the real signal.</p>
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
        <button type="button" className={btnGhost} onClick={onBack}>← All emails</button>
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

// ---------- Builder ----------

// The block list is kept inside the HTML as a comment so a saved email reopens
// in the builder. Anything else is edited as raw HTML.
const BLOCKS_RE = /^<!--wcs-blocks:([A-Za-z0-9+/=]*)-->/
const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o))))
const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s))))
function readBlocks(html) {
  const m = String(html || '').match(BLOCKS_RE)
  if (m) { try { return dec(m[1]) } catch { return null } }
  return html ? null : [{ t: 'heading', text: 'Hi {{first_name | there}},' }, { t: 'text', text: '' }, { t: 'button', text: 'Learn more', url: 'https://wcstrength.com' }]
}
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const RED = '#C8102E'
function blockHtml(b) {
  switch (b.t) {
    case 'heading': return `<h1 style="margin:0 0 16px;font:bold 26px/1.25 Arial,Helvetica,sans-serif;color:#111">${esc(b.text)}</h1>`
    case 'text': return String(b.text || '').split(/\n{2,}/).filter(Boolean).map(p => `<p style="margin:0 0 16px;font:16px/1.55 Arial,Helvetica,sans-serif;color:#333">${esc(p).replace(/\n/g, '<br>')}</p>`).join('')
    case 'button': return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="background:${RED};border-radius:6px"><a href="${esc(b.url)}" style="display:inline-block;padding:13px 26px;font:bold 15px Arial,Helvetica,sans-serif;color:#fff;text-decoration:none">${esc(b.text)}</a></td></tr></table>`
    case 'image': {
      const img = `<img src="${esc(b.url)}" alt="${esc(b.alt)}" width="552" style="display:block;width:100%;max-width:552px;height:auto;border:0;border-radius:6px">`
      return `<div style="margin:0 0 20px">${b.link ? `<a href="${esc(b.link)}">${img}</a>` : img}</div>`
    }
    case 'divider': return '<hr style="border:0;border-top:1px solid #e5e5e5;margin:24px 0">'
    case 'spacer': return '<div style="height:24px;line-height:24px">&nbsp;</div>'
    default: return ''
  }
}
function buildHtml(blocks) {
  return `<!--wcs-blocks:${enc(blocks)}-->`
    + '<div style="background:#f4f4f5;padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:10px">'
    + `<tr><td style="padding:0;height:6px;background:${RED};border-radius:10px 10px 0 0"></td></tr>`
    + `<tr><td style="padding:28px 24px 12px">${blocks.map(blockHtml).join('')}</td></tr>`
    + '<tr><td style="padding:0 24px 24px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#888">West Coast Strength</td></tr>'
    + '</table></div>'
}
const BLOCK_TYPES = [['heading', 'Headline'], ['text', 'Paragraphs'], ['button', 'Button'], ['image', 'Image'], ['divider', 'Divider'], ['spacer', 'Space']]

function BlockEditor({ blocks, onChange }) {
  const set = (i, patch) => onChange(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)))
  const move = (i, d) => { const n = [...blocks]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  const add = (t) => onChange([...blocks, t === 'button' ? { t, text: 'Learn more', url: 'https://' } : t === 'image' ? { t, url: '', alt: '', link: '' } : { t, text: '' }])
  return (
    <div className="space-y-2">
      {blocks.map((b, i) => (
        <div key={i} className="rounded-lg border border-border p-2.5 bg-bg/40">
          <div className="flex items-center gap-1 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted flex-1">{BLOCK_TYPES.find(x => x[0] === b.t)?.[1]}</span>
            <button type="button" className="px-1 text-text-muted hover:text-text-primary" onClick={() => move(i, -1)} aria-label="Move up">↑</button>
            <button type="button" className="px-1 text-text-muted hover:text-text-primary" onClick={() => move(i, 1)} aria-label="Move down">↓</button>
            <button type="button" className="px-1 text-wcs-red text-xs" onClick={() => onChange(blocks.filter((_, j) => j !== i))}>Remove</button>
          </div>
          {b.t === 'heading' && <input className={inputCls} value={b.text} onChange={e => set(i, { text: e.target.value })} placeholder="Headline" />}
          {b.t === 'text' && <textarea className={`${inputCls} min-h-[120px]`} value={b.text} onChange={e => set(i, { text: e.target.value })} placeholder="Write here. A blank line starts a new paragraph." />}
          {b.t === 'button' && <div className="grid grid-cols-2 gap-2"><input className={inputCls} value={b.text} onChange={e => set(i, { text: e.target.value })} placeholder="Button text" /><input className={inputCls} value={b.url} onChange={e => set(i, { url: e.target.value })} placeholder="https://…" /></div>}
          {b.t === 'image' && <div className="grid grid-cols-3 gap-2"><input className={inputCls} value={b.url} onChange={e => set(i, { url: e.target.value })} placeholder="Image URL (https://…)" /><input className={inputCls} value={b.alt} onChange={e => set(i, { alt: e.target.value })} placeholder="Describe it" /><input className={inputCls} value={b.link} onChange={e => set(i, { link: e.target.value })} placeholder="Link (optional)" /></div>}
        </div>
      ))}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-xs text-text-muted">Add:</span>
        {BLOCK_TYPES.map(([t, l]) => <button key={t} type="button" className={btnGhost} onClick={() => add(t)}>{l}</button>)}
      </div>
    </div>
  )
}

// ---------- Editor ----------

function Editor({ data, onChanged }) {
  const meta = useHubMeta()
  const s = data.send
  const [f, setF] = useState({ name: s.name, subject: s.subject || '', preheader: s.preheader || '', from_email: s.from_email || '' })
  const initialBlocks = useMemo(() => readBlocks(s.html), [s.html])
  const [mode, setMode] = useState(initialBlocks ? 'builder' : 'html')
  const [blocks, setBlocks] = useState(initialBlocks || [])
  const [html, setHtml] = useState(s.html || '')
  const [audience, setAudience] = useState(() => normAudience(s.audience))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [drafting, setDrafting] = useState(false)
  const [busy, setBusy] = useState('')
  const [preview, setPreview] = useState(null)
  const [testOpen, setTestOpen] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)

  const bodyHtml = mode === 'builder' ? buildHtml(blocks) : html
  const set = (k) => (e) => { setF(p => ({ ...p, [k]: e.target.value })); setDirty(true) }
  const audienceChanged = JSON.stringify(audience) !== JSON.stringify(normAudience(s.audience))

  async function save() {
    setSaving(true); setMsg('')
    try {
      await marketingHub.updateEmail(s.id, { ...f, html: bodyHtml, audience: { ...audience, created_after: audience.created_after || null } })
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
    try { setPreview(await marketingHub.previewAudience({ ...audience, created_after: audience.created_after || null })) } catch (e) { setMsg(e.message) } finally { setBusy('') }
  }

  function useDraft(v) {
    const paras = String(v.body || '').trim()
    setF(p => ({ ...p, subject: v.subject || p.subject, preheader: v.preheader || p.preheader }))
    setBlocks([{ t: 'heading', text: 'Hi {{first_name | there}},' }, { t: 'text', text: paras }, ...(v.cta ? [{ t: 'button', text: v.cta, url: 'https://wcstrength.com' }] : [])])
    setMode('builder'); setDirty(true); setDrafting(false)
    setMsg('Draft added. Set the button link, then Save.')
  }

  const ready = s.status === 'ready'
  return (
    <div className="grid xl:grid-cols-5 gap-4">
      <div className="xl:col-span-3 space-y-4">
        <div className={`${cardCls} p-4 space-y-3`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-text-primary">1. Write it</h3>
            <div className="flex items-center gap-2">
              <button type="button" className={btnGhost} onClick={() => setDrafting(true)}>Draft with Claude</button>
              <Tabs value={mode} onChange={(m) => {
                if (m === 'html' && mode === 'builder') setHtml(buildHtml(blocks).replace(BLOCKS_RE, ''))
                if (m === 'builder' && mode === 'html' && html && !confirm('Switch to the builder? The HTML you wrote is replaced by the blocks.')) return
                setMode(m); setDirty(true)
              }} tabs={[{ key: 'builder', label: 'Builder' }, { key: 'html', label: 'HTML' }]} />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Name (only you see this)"><input className={inputCls} value={f.name} onChange={set('name')} /></Field>
            <Field label="From address" hint="Blank uses each club's GoHighLevel sender."><input className={inputCls} value={f.from_email} onChange={set('from_email')} placeholder="Club default" /></Field>
          </div>
          <Field label={`Subject · ${f.subject.length}/50`} hint={f.subject.length > 50 ? 'Long subjects get cut off on phones.' : undefined}><input className={inputCls} value={f.subject} onChange={set('subject')} placeholder="What lands in the inbox" /></Field>
          <Field label={`Preview text · ${f.preheader.length}/90`} hint="Shows next to the subject in most inboxes."><input className={inputCls} value={f.preheader} onChange={set('preheader')} /></Field>
          {mode === 'builder'
            ? <BlockEditor blocks={blocks} onChange={(b) => { setBlocks(b); setDirty(true) }} />
            : <textarea className={`${inputCls} min-h-[260px] font-mono text-xs`} value={html} onChange={e => { setHtml(e.target.value); setDirty(true) }} placeholder="<p>Your HTML…</p>" />}
          <p className="text-[11px] text-text-muted">Use <code>{'{{first_name | there}}'}</code> for the first name, with a fallback. Every email gets an unsubscribe link at the bottom.</p>
        </div>

        <AudiencePicker value={audience} onChange={(a) => { setAudience(a); setPreview(null) }} preview={preview} onPreview={previewCount} busy={busy === 'preview'} meta={meta} />
      </div>

      <div className="xl:col-span-2 space-y-4">
        <div className={`${cardCls} p-4 space-y-3 xl:sticky xl:top-16`}>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-text-primary flex-1">3. Check and send</h3>
            <span className="text-xs text-text-muted">{msg}</span>
            <button type="button" className={btnGhost} disabled={saving || (!dirty && !audienceChanged)} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
          <ol className="text-xs space-y-2">
            <Step done={!!(f.subject && bodyHtml)} label="Subject and body written" />
            <Step done={ready && !audienceChanged} label={ready && !audienceChanged ? `List built: ${fmtNum(s.recipients_count)} people` : s.status === 'failed' ? `List failed: ${s.error || 'try again'}` : 'Build the list'}
              action={<button type="button" className={btnGhost} disabled={busy === 'build' || !audience.clubs.length} onClick={build}>{busy === 'build' ? 'Building…' : ready ? 'Rebuild' : 'Build list'}</button>} />
            <Step done={false} optional label="Send yourself a test" action={<button type="button" className={btnGhost} disabled={!f.subject} onClick={async () => { await ensureSaved(); setTestOpen(true) }}>Send test</button>} />
          </ol>
          <button type="button" className={`${btnPrimary} w-full !py-2 !text-sm`} disabled={!ready || audienceChanged || dirty || !s.recipients_count}
            onClick={() => setSendOpen(true)}>
            {s.scheduled_at ? `Scheduled for ${when(s.scheduled_at)}` : `Send to ${fmtNum(s.recipients_count || 0)} people…`}
          </button>
          {s.scheduled_at && <button type="button" className={`${btnGhost} w-full`} onClick={async () => { await marketingHub.emailAction(s.id, 'unschedule'); onChanged() }}>Unschedule</button>}
          {(dirty || audienceChanged) && ready && <p className="text-[11px] text-amber-700">Save your changes{audienceChanged ? ' and rebuild the list' : ''} before sending.</p>}
          <p className="text-[11px] text-text-muted">Emails go out through each contact's own club in GoHighLevel at about 4 a second, so 10,000 takes around 45 minutes. GoHighLevel's daily sending limit for each club still applies. You can pause or cancel at any time.</p>
        </div>
        <EmailPreview subject={f.subject} preheader={f.preheader} html={bodyHtml} />
      </div>

      {drafting && <DraftModal onClose={() => setDrafting(false)} onUse={useDraft} />}
      {testOpen && <TestModal send={s} meta={meta} audience={audience} onClose={() => setTestOpen(false)} />}
      {sendOpen && <SendModal send={s} meta={meta} onClose={() => setSendOpen(false)} onDone={() => { setSendOpen(false); onChanged() }} />}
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
    const body = String(html || '').replace(BLOCKS_RE, '').replace(/\{\{\s*first_name\s*(\|\s*([^}]*))?\}\}/g, 'Alex')
    return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{margin:0}</style></head><body>${body}<div style="text-align:center;font:12px Arial;color:#888;padding:12px">Unsubscribe link goes here</div></body></html>`
  }, [html])
  return (
    <div className={`${cardCls} overflow-hidden`}>
      <div className="px-4 py-2.5 border-b border-border flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-text-primary truncate">{subject || 'No subject'}</p>
          <p className="text-xs text-text-muted truncate">{preheader || 'No preview text'}</p>
        </div>
        <Tabs value={width} onChange={setWidth} tabs={[{ key: 'desktop', label: 'Desktop' }, { key: 'phone', label: 'Phone' }]} />
      </div>
      <div className="bg-bg flex justify-center p-3">
        <iframe title="Email preview" sandbox="allow-popups" srcDoc={doc} className="bg-white rounded border border-border" style={{ width: width === 'phone' ? 375 : '100%', height: 560 }} />
      </div>
    </div>
  )
}

// ---------- Audience ----------

function AudiencePicker({ value, onChange, preview, onPreview, busy, meta }) {
  const [tags, setTags] = useState(null)
  const [ready, setReady] = useState({})
  const [q, setQ] = useState('')
  const clubs = meta?.clubs || []
  const key = value.clubs.slice().sort().join(',')
  useEffect(() => {
    let live = true
    marketingHub.emailTags(value.clubs).then(r => { if (live) { setTags(r.tags); setReady(r.ready || {}) } }).catch(() => { if (live) setTags([]) })
    return () => { live = false }
  }, [key])
  const toggle = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])
  const shown = (tags || []).filter(t => !q || t.tag.includes(q.toLowerCase())).slice(0, 80)

  return (
    <div className={`${cardCls} p-4 space-y-3`}>
      <h3 className="text-sm font-bold text-text-primary">2. Who gets it</h3>
      <div>
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Clubs</span>
          <button type="button" className="text-[11px] text-wcs-red font-semibold" onClick={() => onChange({ ...value, clubs: clubs.map(c => c.slug) })}>All</button>
          <button type="button" className="text-[11px] text-text-muted" onClick={() => onChange({ ...value, clubs: [] })}>None</button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {clubs.map(c => (
            <button key={c.slug} type="button" aria-pressed={value.clubs.includes(c.slug)} onClick={() => onChange({ ...value, clubs: toggle(value.clubs, c.slug) })}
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
        <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
          {shown.map(t => {
            const inc = value.tags_any.includes(t.tag), exc = value.tags_none.includes(t.tag)
            return (
              <button key={t.tag} type="button" onClick={() => {
                if (!inc && !exc) onChange({ ...value, tags_any: [...value.tags_any, t.tag] })
                else if (inc) onChange({ ...value, tags_any: value.tags_any.filter(x => x !== t.tag), tags_none: [...value.tags_none, t.tag] })
                else onChange({ ...value, tags_none: value.tags_none.filter(x => x !== t.tag) })
              }}
                className={`px-2 py-0.5 rounded-full text-[11px] border ${inc ? 'bg-emerald-600 text-white border-emerald-600' : exc ? 'bg-zinc-700 text-white border-zinc-700 line-through' : 'border-border text-text-primary hover:border-text-muted'}`}>
                {t.tag} <span className="opacity-70 tabular-nums">{fmtNum(t.contacts)}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex items-end gap-3 flex-wrap">
        <Field label="Added to GoHighLevel since (optional)"><input type="date" className={`${inputCls} !w-auto`} value={value.created_after || ''} onChange={e => onChange({ ...value, created_after: e.target.value })} /></Field>
        <button type="button" className={btnGhost} disabled={busy || !value.clubs.length} onClick={onPreview}>{busy ? 'Counting…' : 'Count people'}</button>
        {preview && <span className="text-sm text-text-primary"><b className="tabular-nums">{fmtNum(preview.count)}</b> people</span>}
      </div>
      <p className="text-xs text-text-muted">{audienceText(value, meta)}. Contacts with no email, on Do Not Disturb, or who unsubscribed from a portal email are left out. Each address gets one copy even if it's at two clubs.</p>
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

function SendModal({ send, meta, onClose, onDone }) {
  const [later, setLater] = useState(false)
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
        <p className="text-text-primary"><b>{send.subject}</b> to <b className="tabular-nums">{fmtNum(n)}</b> people · {audienceText(send.audience, meta)}.</p>
        <p className="text-xs text-text-muted">About {Math.max(1, Math.round(n / 4 / 60))} minutes to send. This can't be unsent, but you can pause or cancel what hasn't gone yet.</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={later} onChange={e => setLater(e.target.checked)} /> Send later</label>
        {later && <input type="datetime-local" className={inputCls} value={at} onChange={e => setAt(e.target.value)} />}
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

function Results({ data, onChanged }) {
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
              <h3 className="text-base font-bold text-text-primary truncate">{s.subject}</h3>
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

// ---------- GoHighLevel's own campaigns ----------

function GhlReport() {
  const meta = useHubMeta()
  const [range, setRange] = useState(() => ({ key: 'last_90', ...rangeFor('last_90') }))
  const [club, setClub] = useState('all')
  return (
    <div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <RangePicker value={range} onChange={setRange} />
        <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={club} onChange={e => setClub(e.target.value)} aria-label="Club">
          <option value="all">All clubs</option>
          {(meta?.clubs || []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <span className="text-xs text-text-muted">Campaigns and workflow emails sent from inside GoHighLevel.</span>
      </div>
      <div className="marketing-embed"><EmailMarketingReport startDate={range.start} endDate={range.end} locationSlug={club} /></div>
    </div>
  )
}
