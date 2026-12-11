// Practice CRM > Contacts > Smart Lists (build sheet section 6): views bar,
// toolbar, the Tabulator-style table (37px rows, frozen checkbox + name),
// paging footer and the three recorded loading looks.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons'
import { Avatar, Menu, Sk, useLoaded } from './ui'
import { fmtDateTime, fullName, paginate, relTime, searchContacts, TIMING } from './crmData'

export const VIEWS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'hot', label: 'Hot Leads', test: (c) => (c.tags || []).some(t => ['web lead', 'facebook', 'tour booked', 'vip pass'].includes(t.toLowerCase())) },
  { key: 'active', label: 'Active Members', test: (c) => (c.tags || []).some(t => t.toLowerCase() === 'member') },
  { key: 'alumni', label: 'Alumni Members', test: (c) => (c.tags || []).some(t => t.toLowerCase() === 'cancelled') },
  { key: 'pt', label: 'PT', test: (c) => (c.tags || []).some(t => t.toLowerCase() === 'pt') },
]

// The list a pager walks: view, then search, in table order.
export function listFor(rows, view, q) {
  const v = VIEWS.find(x => x.key === view) || VIEWS[0]
  const keep = new Set(searchContacts(rows.map(r => r.contact).filter(v.test), q).map(c => c.id))
  return rows.filter(r => keep.has(r.contact.id))
}

const COLS = ['Phone', 'Email', 'Business name', 'Created (PST)', 'Last activity (PST)', 'Tags']
const ACT_ICON = { email: ['I50', 18], call: ['I51', 18], sms: ['I52', 16] }

function Check({ on, onClick, label }) {
  return <button type="button" className={`ghl-cb${on ? ' on' : ''}`} aria-label={label} aria-pressed={!!on} onClick={onClick}>{on && <Icon n="check" size={12} sw={3} />}</button>
}

function SkRows({ tall, cols = 8 }) {
  return Array.from({ length: tall ? 12 : 16 }, (_, i) => (
    <div key={i} className="ghl-trow">
      {Array.from({ length: cols }, (_, j) => (
        <div key={j} className={`ghl-td ${j === 0 ? 'ghl-c0' : 'ghl-cw'}`} style={{ height: tall ? 50 : 37 }}>
          {j === 0 ? <Sk w={16} h={16} style={{ borderRadius: 4, background: '#e6e6e6' }} /> : <Sk w={`${55 + ((i * 7 + j * 13) % 40)}%`} h={tall ? 30 : 18} style={{ background: '#e6e6e6' }} />}
        </div>
      ))}
    </div>
  ))
}

function FirstLoad() {
  const w = [36, 56, 72, 58, 88]
  return (
    <div className="ghl-cl">
      <div className="ghl-views" style={{ gap: 20, alignItems: 'flex-start', paddingTop: 16, height: 45, marginTop: 92 }}>{w.map((x, i) => <Sk key={i} grad w={x} h={10} />)}</div>
      <div style={{ flex: 1, margin: '0 15px 40px', background: '#fff', borderBottom: '1px solid #eaecf0' }}>
        <div style={{ display: 'flex', gap: 12, padding: '10px 16px', borderBottom: '1px solid #eaecf0', alignItems: 'center' }}>
          {[44, 60, 76, 56, 48, 52].map((x, i) => <Sk key={i} grad w={x} h={24} style={{ borderRadius: 8 }} />)}
          <Sk grad w={200} h={26} style={{ marginLeft: 'auto', borderRadius: 6 }} />
        </div>
        {Array.from({ length: 16 }, (_, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', height: 40, borderBottom: '1px solid #f0f1f3', padding: '0 16px', gap: 0, background: i === 0 ? '#f9fafb' : '#fff' }}>
            <Sk grad w={16} h={16} style={{ borderRadius: 4, marginRight: 16 }} />
            {[216, 156, 236, 176, 166, 166, 120].map((x, j) => <span key={j} style={{ width: x }}><Sk grad w={`${50 + ((i * 11 + j * 7) % 45)}%`} h={8} /></span>)}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ContactsList({ rows, now, list, setList, loadKind, loadKey, onOpen }) {
  const loaded = useLoaded(loadKind === 'first' ? TIMING.listFirst : TIMING.listRows, loadKey)
  const [q, setQ] = useState(list.q)
  const [sel, setSel] = useState(() => new Set())
  const [sizeMenu, setSizeMenu] = useState(false)
  const holder = useRef(null)
  useEffect(() => {
    if (q === list.q) return undefined
    const t = setTimeout(() => setList(l => ({ ...l, q, page: 1 }), 'rows'), TIMING.searchDebounce)
    return () => clearTimeout(t)
  }, [q, list.q, setList])
  useEffect(() => { if (holder.current) holder.current.scrollTop = 0 }, [list.page, list.q, list.view])

  const filtered = useMemo(() => listFor(rows, list.view, list.q), [rows, list.view, list.q])
  const pg = paginate(filtered, list.page, list.size)
  if (loadKind === 'first' && !loaded) return <FirstLoad />
  const busy = !loaded
  const allOn = pg.rows.length > 0 && pg.rows.every(r => sel.has(r.contact.id))

  return (
    <div className="ghl-cl">
      <div className="ghl-views" id="smart-list-views-bar">
        {VIEWS.map(v => (
          <button key={v.key} type="button" className={`ghl-vt${list.view === v.key ? ' on' : ''}`} onClick={() => setList(l => ({ ...l, view: v.key, page: 1 }), 'rows')}>
            {v.key !== 'all' && <Icon n="I41" size={12} color="#528bff" />}
            {v.label}
            {v.key !== 'all' && <span className="kb"><Icon n="I26" size={14} /></span>}
          </button>
        ))}
        <button type="button" className="ghl-vadd" id="add-list-btn"><Icon n="I11" size={16} /> Add</button>
        <div className="ghl-vr">
          <button type="button" className="ghl-ib" aria-label="Add contact"><Icon n="I42" size={16} /></button>
          <button type="button" className="ghl-b32"><Icon n="I43" size={16} /> AI campaign</button>
          <button type="button" className="ghl-b32 pri"><Icon n="I44" size={16} /> Import</button>
          <button type="button" className="ghl-kebab" aria-label="More"><Icon n="I26" size={16} /></button>
        </div>
      </div>
      <div className="ghl-cardw">
        <div className="ghl-tcard contacts-table-card">
          <div className="ghl-tb">
            <button type="button" className="ghl-fp" id="list-view-advance-filter-btn"><Icon n="I45" size={14} /> Filters</button>
            <span className="ghl-vd" />
            <button type="button" className="ghl-fp"><Icon n="I46" size={14} /> Sort</button>
            <span className="ghl-vd" />
            <span className="ghl-cnt">{filtered.length.toLocaleString('en-US')} Contacts</span>
            <button type="button" className="ghl-unsaved"><Icon n="I47" size={16} /> Unsaved changes <Icon n="I10" size={16} /></button>
            <span className="ghl-cols"><Icon n="I48" size={14} color="#475467" /> 7/196 columns</span>
            <label className="ghl-sbox search-box">
              <Icon n="I49" size={16} color="#87909e" />
              <input id="list-view-record-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search contacts" autoComplete="off" />
            </label>
          </div>
          <div className="ghl-table" id="table-container">
            <div className="ghl-thold tabulator-tableholder" ref={holder}>
              <div className="ghl-trow ghl-thead">
                <div className="ghl-th ghl-c0 ghl-frz f0" style={{ paddingLeft: 12 }}>
                  <Check on={allOn} label="Select all on this page" onClick={() => setSel(s => { const n = new Set(s); pg.rows.forEach(r => (allOn ? n.delete(r.contact.id) : n.add(r.contact.id))); return n })} />
                </div>
                <div className="ghl-th ghl-cw ghl-frz f1">Contact name<span className="so"><Icon n="I46" size={12} /></span></div>
                {COLS.map(c => <div key={c} className="ghl-th ghl-cw">{c}{c !== 'Tags' && <span className="so"><Icon n="I46" size={12} /></span>}</div>)}
              </div>
              {busy ? <SkRows tall={loadKind === 'back'} /> : pg.rows.map((r, i) => {
                const c = r.contact
                const name = fullName(c)
                const cr = fmtDateTime(r.created)
                const ai = r.activity && ACT_ICON[r.activity.type]
                const tags = c.tags || []
                return (
                  <div key={c.id} className="ghl-trow">
                    <div className="ghl-td ghl-c0 ghl-frz f0"><Check on={sel.has(c.id)} label={`Select ${name || 'contact'}`} onClick={() => setSel(s => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n })} /></div>
                    <div className="ghl-td ghl-cw ghl-frz f1">
                      <Avatar contact={c} size={24} font={11} color="#4b5563" />
                      <a href="#" className="ghl-name contact-name-link trunc" onClick={(e) => { e.preventDefault(); onOpen(c.id, pg.start + i) }}>{name || '-'}</a>
                      <button type="button" className="ghl-rk" aria-label="Row actions"><Icon n="I26" size={12} /></button>
                    </div>
                    <div className="ghl-td ghl-cw">{c.phone && <><Icon n="I03" size={15} color="#344054" />{c.phone}<span className="ghl-cp"><Icon n="I57" size={14} /></span></>}</div>
                    <div className="ghl-td ghl-cw">{c.email && <><Icon n="I22" size={15} color="#344054" /><span className="trunc">{c.email}</span></>}</div>
                    <div className="ghl-td ghl-cw" />
                    <div className="ghl-td ghl-cw" style={{ font: '400 13px/19.5px var(--inter)', paddingLeft: 8, gap: 5 }}><span>{cr.date}</span><span>{cr.time}</span></div>
                    <div className="ghl-td ghl-cw">{ai && <><Icon n={ai[0]} size={ai[1]} />{relTime(r.activity.at, now)}</>}</div>
                    <div className="ghl-td ghl-cw">
                      {tags.slice(0, 1).map(t => <span key={t} className="ghl-tagp trunc">{t}</span>)}
                      {tags.length > 1 && <span className="ghl-tagp">+{tags.length - 1}</span>}
                    </div>
                  </div>
                )
              })}
              {!busy && pg.rows.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: '#667085' }}>No contacts found</div>}
            </div>
            <div className="ghl-tfoot">
              <span className="pg">Page {pg.page} of {pg.pages}</span>
              <div className="ghl-pg">
                <div style={{ position: 'relative' }}>
                  <button type="button" className="ghl-psize" onClick={() => setSizeMenu(v => !v)}>{list.size}<Icon n="I10" size={16} color="#475467" /></button>
                  {sizeMenu && <Menu options={[20, 50, 100].map(n => ({ value: n, label: String(n) }))} value={list.size} width={70} style={{ bottom: 36, left: 0 }}
                    onClose={() => setSizeMenu(false)} onPick={(n) => { setSizeMenu(false); setList(l => ({ ...l, size: n, page: 1 }), 'rows') }} />}
                </div>
                <button type="button" className="ghl-pb" disabled={busy || pg.page <= 1} onClick={() => setList(l => ({ ...l, page: pg.page - 1 }), 'rows')}><Icon n="I06" size={16} /> Prev</button>
                <span className="ghl-pn" aria-current="page">{pg.page}</span>
                <button type="button" className="ghl-pb" disabled={busy || pg.page >= pg.pages} onClick={() => setList(l => ({ ...l, page: pg.page + 1 }), 'rows')}>Next <Icon n="I07" size={16} /></button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
