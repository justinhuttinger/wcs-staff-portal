// Contact Details right side (build sheet section 9): the panel (Associations,
// Notes, Appointments, Opportunities and the unrecorded ones), the icon rail
// with tooltips, and the "Edit record" drawer with its mask.
import { useMemo, useRef, useState } from 'react'
import { Icon } from './icons'
import { Segmented, Sk, useLoaded } from './ui'
import { APPT_LABEL, TIMING, appointmentsFor, associationsFor, fmtDate, fmtStamp, fmtTime, opportunitiesFor } from './crmData'

export const RAIL = [
  ['associations', 'Associations', 'I34'],
  ['opportunities', 'Opportunities', 'I23'],
  ['tasks', 'Tasks', 'I35'],
  ['notes', 'Notes', 'I36'],
  ['appointments', 'Appointments', 'calendar'],
  ['documents', 'Documents', 'I37'],
  ['payments', 'Payments', 'I38'],
  ['agent_logs', 'Agent Logs', 'I39'],
]

export function Rail({ view, onView }) {
  const [tip, setTip] = useState(null)
  const show = (e, label) => { const b = e.currentTarget; setTip({ label, top: b.offsetTop + 16 }) }
  return (
    <div className="ghl-rail" onMouseLeave={() => setTip(null)}>
      {RAIL.map(([k, label, ic]) => (
        <button key={k} type="button" aria-label={label} className={`ghl-rb2${view === k ? ' on' : ''}`} onMouseEnter={(e) => show(e, label)} onMouseLeave={() => setTip(null)} onClick={() => onView(k)}>
          <Icon n={ic} size={22} sw={1.8} />
        </button>
      ))}
      <button type="button" aria-label="Keyboard shortcuts" className="ghl-rb2 kbd" onMouseEnter={(e) => show(e, 'Keyboard shortcuts')} onMouseLeave={() => setTip(null)}><Icon n="I40" size={22} sw={1.8} /></button>
      {tip && <div className="ghl-tip" style={{ right: 58, top: tip.top, transform: 'translateY(-50%)' }}>{tip.label}</div>}
    </div>
  )
}

function PanelEmpty({ icon, title, text }) {
  return (
    <div className="ghl-pempty">
      <div className="ic"><Icon n={icon} size={24} /></div>
      <b>{title}</b>
      <span>{text}</span>
    </div>
  )
}

function SkCards({ n = 3 }) {
  return Array.from({ length: n }, (_, i) => (
    <div key={i} className="ghl-skcard">
      {['100%', '60%', '30%', '100%', '80%'].map((w, j) => <Sk key={j} w={w} h={j % 2 ? 12 : 16} />)}
    </div>
  ))
}

function AssocSkeleton() {
  return Array.from({ length: 3 }, (_, i) => (
    <div key={i} style={{ marginBottom: 22 }}>
      <div style={{ display: 'flex', alignItems: 'center', height: 36 }}><Sk w={116} h={16} /><Sk w={40} h={14} style={{ marginLeft: 'auto', marginRight: 10 }} /><Icon n="I10" size={16} color="#475467" style={{ transform: 'rotate(180deg)' }} /></div>
      <div style={{ border: '1px solid #eaecf0', borderRadius: 4, background: '#fff' }}>
        <div style={{ padding: '16px 16px 18px', display: 'flex', flexDirection: 'column', gap: 10, borderBottom: '1px solid #eaecf0' }}><Sk w="55%" h={14} /><Sk w="50%" h={12} /></div>
        <div style={{ display: 'flex', gap: 6, padding: '12px 16px', alignItems: 'center' }}><Sk w={60} h={20} /><Sk w={44} h={20} /><Sk w={20} h={20} style={{ marginLeft: 'auto' }} /><Sk w={14} h={14} /></div>
      </div>
    </div>
  ))
}

function Associations({ contact, now, onOpenRecord }) {
  const loaded = useLoaded(TIMING.associations, contact.id)
  const sections = useMemo(() => associationsFor(contact, now), [contact, now])
  const [open, setOpen] = useState(() => new Set(['companies']))
  if (!loaded) return <AssocSkeleton />
  const toggle = (k) => setOpen(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
  return sections.map(s => (
    <div key={s.key} className="ghl-as">
      <div className={`ghl-as-h${open.has(s.key) ? ' open' : ''}`} role="button" tabIndex={0} aria-expanded={open.has(s.key)} onClick={() => toggle(s.key)} onKeyDown={e => { if (e.key === 'Enter') toggle(s.key) }}>
        <span className="lbl">{s.label} ({s.count})</span>
        <button type="button" className="ghl-tbtn" disabled={s.disabled} onClick={e => e.stopPropagation()}><Icon n="I11" size={14} /> Add</button>
        <span className="chev"><Icon n="I10" size={16} /></span>
      </div>
      {open.has(s.key) && (s.records.length === 0
        ? (
          <div className="ghl-as-empty">
            No {s.singular} created<br />
            <button type="button" className="ghl-cnew">Create new</button>
          </div>
        )
        : s.records.map(r => (
          <div key={r.id} className="ghl-rec">
            <button type="button" className="ghl-rec-t trunc" onClick={() => onOpenRecord({ ...r, singular: s.singular, objectKey: s.key })}>{r.title}</button>
            <div className="ghl-rec-f">
              <span className="ghl-otype">{s.singular}</span>
              <span style={{ width: 16, height: 16, borderRadius: '50%', background: '#eff4ff', display: 'grid', placeItems: 'center' }}><Icon n="I65" size={13} color="#475467" /></span>
              <Icon n="I26" size={14} color="#344054" />
            </div>
          </div>
        )))}
    </div>
  ))
}

const noteBody = (n) => (typeof n === 'string' ? n : n?.body || '')

function Notes({ contact, created, adding, setAdding, dispatch }) {
  const [q, setQ] = useState('')
  const [draft, setDraft] = useState('')
  const [more, setMore] = useState(() => new Set())
  const notes = [...(contact.notes || [])].map((n, i) => ({ i, body: noteBody(n), at: typeof n === 'object' && n?.at ? n.at : created }))
    .reverse().filter(n => n.body.toLowerCase().includes(q.trim().toLowerCase()))
  const save = () => {
    if (!draft.trim()) return
    dispatch({ type: 'add_note', contact_id: contact.id, body: draft })
    setDraft('')
    setAdding(false)
  }
  return (
    <>
      <label className="ghl-ps"><Icon n="I64" size={16} color="#98a2b3" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search notes" /><Icon n="I14" size={16} color="#475467" /></label>
      {adding && (
        <div className="ghl-note-ed">
          <textarea autoFocus value={draft} onChange={e => setDraft(e.target.value)} placeholder="Add a note" aria-label="Note" />
          <div className="ft">
            <button type="button" className="ghl-sb8" onClick={() => { setAdding(false); setDraft('') }}>Cancel</button>
            <button type="button" className="ghl-sb8 pri" disabled={!draft.trim()} onClick={save}>Save</button>
          </div>
        </div>
      )}
      {notes.length === 0 && !adding && <PanelEmpty icon="I36" title={q ? 'No notes found' : 'No notes yet'} text={q ? 'Try a different search.' : 'Notes added to this contact will appear here.'} />}
      {notes.map(n => {
        const long = n.body.length > 280 || n.body.split('\n').length > 6
        const open = more.has(n.i)
        return (
          <div key={n.i} className="ghl-note">
            <span className="ghl-note-pin"><Icon n="I62" size={16} /></span>
            <div className={`ghl-note-b${long && !open ? ' clamp' : ''}`}>{n.body}</div>
            {long && <button type="button" className="ghl-note-more" onClick={() => setMore(s => { const x = new Set(s); x.has(n.i) ? x.delete(n.i) : x.add(n.i); return x })}>{open ? 'Show less' : 'Show more'}</button>}
            <div className="ghl-note-f">
              <span>{fmtStamp(n.at)}</span><Icon n="I63" size={16} color="#667085" />
              <span style={{ marginLeft: 'auto' }}><Icon n="I34" size={14} color="#004eeb" /></span><span className="cnt">1</span>
              <Icon n="I26" size={16} color="#475467" />
            </div>
          </div>
        )
      })}
    </>
  )
}

function Appointments({ contact, now, state }) {
  const [tab, setTab] = useState('upcoming')
  const [q, setQ] = useState('')
  const loaded = useLoaded(TIMING.appointments, `${contact.id}:${tab}`)
  const appts = appointmentsFor(contact, now, state)[tab].filter(a => a.calendar.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <>
      <label className="ghl-ps"><Icon n="I64" size={16} color="#98a2b3" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by Calendar Name" /></label>
      <Segmented small items={[['upcoming', 'Upcoming'], ['past', 'Past']]} value={tab} onChange={setTab} style={{ marginBottom: 12 }} />
      {!loaded ? <SkCards /> : appts.length === 0
        ? (tab === 'past'
          ? <PanelEmpty icon="calendar" title="No past appointment" text="Completed appointments will appear here." />
          : <PanelEmpty icon="calendar" title="No upcoming appointment" text="Scheduled appointments will appear here." />)
        : appts.map(a => (
          <div key={a.id} className="ghl-appt">
            <b>{a.title}</b>
            <span>{a.calendar}</span>
            <span>{fmtDate(a.at)} at {fmtTime(a.at)}</span>
            <span className="ghl-status" style={a.status === 'confirmed' || a.status === 'showed' ? null : { background: '#fef3f2', color: '#b42318' }}>{APPT_LABEL[a.status] || 'Confirmed'}</span>
          </div>
        ))}
    </>
  )
}

function Opportunities({ contact, state }) {
  const loaded = useLoaded(TIMING.opportunities, contact.id)
  if (!loaded) return <div style={{ display: 'grid', placeItems: 'center', height: '100%', minHeight: 300 }}><div className="ghl-ring" role="status" aria-label="Loading" /></div>
  const opps = opportunitiesFor(contact, state)
  if (!opps.length) return <PanelEmpty icon="I23" title="No opportunities" text="Opportunities for this contact will appear here." />
  return opps.map(o => (
    <div key={o.id} className="ghl-appt">
      <b>{o.name}</b>
      <span>{o.pipeline}</span>
      <span>Stage: <b style={{ font: 'inherit', color: '#101828' }}>{o.stage}</b></span>
      <span>Value: ${Number(o.value || 0).toFixed(2)}</span>
      <span className="ghl-status" style={o.status === 'Won' ? null : { background: '#eff4ff', color: '#004eeb' }}>{o.status}</span>
    </div>
  ))
}

const EMPTY = {
  tasks: ['I35', 'No tasks', 'Tasks for this contact will appear here.'],
  documents: ['I37', 'No documents', 'Documents and contracts sent to this contact will appear here.'],
  payments: ['I38', 'No payments', 'Invoices and transactions will appear here.'],
  agent_logs: ['I39', 'No agent logs', 'AI agent activity for this contact will appear here.'],
}

export function RightPanel({ view, contact, now, created, dispatch, onClose, onOpenRecord, style, state }) {
  const [adding, setAdding] = useState(false)
  const label = RAIL.find(r => r[0] === view)?.[1] || ''
  const addBtn = (onClick) => <button type="button" className="ghl-tbtn dk" id={view === 'notes' ? 'add-note-button' : undefined} onClick={onClick}><Icon n="I11" size={14} /> Add</button>
  let body
  if (view === 'associations') body = <Associations contact={contact} now={now} onOpenRecord={onOpenRecord} />
  else if (view === 'notes') body = <Notes contact={contact} created={created} adding={adding} setAdding={setAdding} dispatch={dispatch} />
  else if (view === 'appointments') body = <Appointments contact={contact} now={now} state={state} />
  else if (view === 'opportunities') body = <Opportunities contact={contact} state={state} />
  else { const e = EMPTY[view] || EMPTY.tasks; body = <PanelEmpty icon={e[0]} title={e[1]} text={e[2]} /> }
  return (
    <aside className="ghl-rp" style={style} aria-label={label}>
      <div className="ghl-rp-h">
        <h3>{label}</h3>
        {view === 'associations'
          ? <button type="button" className="ghl-tbtn"><Icon n="I32" size={14} /> Manage associations</button>
          : view !== 'agent_logs' && addBtn(view === 'notes' ? () => setAdding(true) : undefined)}
        <button type="button" aria-label="Close panel" onClick={onClose} style={{ color: '#475467' }}><Icon n="I33" size={16} /></button>
      </div>
      <div className="ghl-rp-b" key={view}>{body}</div>
    </aside>
  )
}

// "Edit {record} details" drawer, opened from an association card.
export function RecordDrawer({ record, contactName, created, onClose }) {
  const [vals, setVals] = useState({ main: record.title, date: '', notes: '' })
  const [saved] = useState(vals)
  const [hide, setHide] = useState(false)
  const [open, setOpen] = useState(() => new Set(['info']))
  const dirty = JSON.stringify(vals) !== JSON.stringify(saved)
  const ref = useRef(null)
  const isDayOne = record.objectKey === 'day_ones'
  const folders = [
    { key: 'info', title: `${record.singular} Info`, fields: [{ k: 'main', label: record.singular, req: true }] },
    { key: 'more', title: record.singular, fields: [{ k: 'date', label: isDayOne ? 'Day One date' : 'Date' }, { k: 'notes', label: 'Notes' }] },
  ]
  return (
    <>
      <div className="ghl-mask" onClick={onClose} />
      <div className="ghl-drawer" role="dialog" aria-label={`Edit ${record.singular} details`} ref={ref}>
        <div className="ghl-dr-h">
          <h3 className="trunc">Edit {record.singular.toLowerCase()} details</h3>
          <div className="ics">
            <button type="button" aria-label="Open full page"><Icon n="I27" size={20} /></button>
            <button type="button" id="custom-associations-close-btn" aria-label="Close" onClick={onClose}><Icon n="I33" size={20} /></button>
          </div>
        </div>
        <div className="ghl-dr-b">
          <div className="ghl-dr-title trunc">{vals.main || record.title}</div>
          {['Owner', 'Followers'].map(l => (
            <div key={l} className="ghl-dr-row"><Icon n="I66" size={16} color="#98a2b3" /> {l}<button type="button" className="add"><Icon n="I11" size={16} /> Add</button></div>
          ))}
          <div className="ghl-ltabs"><span>All fields</span></div>
          <button type="button" className="ghl-hide" onClick={() => setHide(v => !v)}>
            <span className={`ghl-cb18${hide ? ' on' : ''}`}>{hide && <Icon n="check" size={12} sw={3} />}</span> Hide empty fields &amp; folders
          </button>
          {folders.map(f => {
            const fields = hide ? f.fields.filter(x => String(vals[x.k] || '').trim()) : f.fields
            if (hide && !fields.length) return null
            const isOpen = open.has(f.key)
            return (
              <div key={f.key} className="ghl-dfold">
                <button type="button" className={`ghl-dfold-h${isOpen ? ' open' : ''}`} onClick={() => setOpen(s => { const n = new Set(s); n.has(f.key) ? n.delete(f.key) : n.add(f.key); return n })}>
                  <Icon n="I68" size={20} /> {f.title}
                </button>
                {isOpen && (
                  <div className="ghl-dfold-b">
                    {fields.map(x => (
                      <label key={x.k} style={{ display: 'block' }}>
                        <div className="ghl-dl">{x.label}{x.req && <em> *</em>}</div>
                        <input className="ghl-din" value={vals[x.k]} onChange={e => setVals(v => ({ ...v, [x.k]: e.target.value }))} placeholder={x.req ? '' : `Enter ${x.label.toLowerCase()}`} />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div className="ghl-dr-meta">
          <span>Created By: {contactName ? 'ABC Sync' : 'System'}</span>
          <span>Created On: {fmtDate(created)} {fmtTime(created)} (PST)</span>
          <span>Audit Logs: <a href="#" onClick={e => e.preventDefault()}>{record.id.split(':')[0].slice(0, 8)}{record.id.length % 10}a7f <Icon n="I69" size={12} /></a></span>
        </div>
        <div className="ghl-dr-ft">
          <button type="button" className="ghl-db" id="edit-record-cancel" onClick={onClose}>Cancel</button>
          <button type="button" className="ghl-db pri" id="edit-record-save" disabled={!dirty || !String(vals.main).trim()} onClick={onClose}>Save</button>
        </div>
      </div>
    </>
  )
}
