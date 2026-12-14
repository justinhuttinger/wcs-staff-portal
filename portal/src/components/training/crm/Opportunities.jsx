// Practice GHL Opportunities: the pipeline board (and list) as GHL's help
// screenshots show it. Drag a card to another stage, or onto the Lost /
// Abandoned / Won zones; click a card to edit; "+ Add opportunity" to create.
import { useMemo, useState } from 'react'
import { PIPELINE } from '../sim/clubTime'
import { Icon } from './icons'
import { Avatar } from './ui'
import { fmtStamp, fullName, initials } from './crmData'
import { ContactPicker, Field, GModal, Select } from './Form'

const STAGE_COLORS = ['#2e90fa', '#fdb022', '#98a2b3', '#f97066', '#7a5af8', '#12b76a']
export const OPP_STATUS = ['open', 'won', 'lost', 'abandoned']
const money = (n) => `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// Board columns: open-board opportunities grouped by stage, newest first, filtered by q.
export function boardColumns(opps, contactsById, q) {
  const query = String(q || '').trim().toLowerCase()
  const hit = (o) => !query || String(o.name || '').toLowerCase().includes(query)
    || fullName(contactsById[o.contact_id]).toLowerCase().includes(query)
  const list = (opps || []).filter(hit).sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0))
  return PIPELINE.stages.map(stage => {
    const items = list.filter(o => o.stage === stage)
    return { stage, items, total: items.reduce((s, o) => s + (Number(o.value) || 0), 0) }
  })
}

function Card({ o, contact, onOpen, onDragStart, onDragEnd }) {
  return (
    <div className="gx-oc" draggable data-opp={o.id} role="button" tabIndex={0}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', o.id); e.dataTransfer.effectAllowed = 'move'; onDragStart(o.id) }}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(o)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(o) }}>
      <div className="gx-oc-h">
        <b className="trunc">{o.name || fullName(contact)}</b>
        <span className="gx-oc-as" title="Unassigned"><Icon n="userX" size={14} /></span>
      </div>
      <dl>
        <dt>Opportunity Value:</dt><dd>{money(o.value)}</dd>
        <dt>Contact:</dt><dd><span className="gx-oc-ini">{contact ? initials(contact) : '?'}</span></dd>
        <dt>Status:</dt><dd><span className={`gx-ost ${o.status || 'open'}`}>{o.status || 'open'}</span></dd>
        <dt>Created On:</dt><dd className="trunc">{o.created_at ? fmtStamp(o.created_at) : ''}</dd>
      </dl>
      <div className="gx-oc-ics">
        <Icon n="phone" size={16} /><Icon n="chat" size={16} /><Icon n="tag" size={16} /><Icon n="note" size={16} /><Icon n="checkSq" size={16} /><Icon n="calPlus" size={16} />
      </div>
    </div>
  )
}

function OppModal({ opp, contacts, onClose, onSave }) {
  const isNew = !opp.id
  const [f, setF] = useState(() => ({
    contact_id: opp.contact_id || '', name: opp.name || '', stage: opp.stage || PIPELINE.stages[0],
    status: opp.status || 'open', value: opp.value != null ? String(opp.value) : '60', source: '',
  }))
  const set = (k) => (v) => setF(x => ({ ...x, [k]: v }))
  const contact = contacts.find(c => c.id === f.contact_id)
  const pickContact = (id) => {
    const c = contacts.find(x => x.id === id)
    setF(x => ({ ...x, contact_id: id, name: x.name || fullName(c) }))
  }
  const ok = f.contact_id && f.name.trim()
  return (
    <GModal title={isNew ? 'Add new opportunity' : `Edit "${opp.name}"`} onClose={onClose} width={620}
      foot={<>
        <button type="button" className="ghl-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="ghl-btn pri" disabled={!ok} onClick={() => onSave(f)}>{isNew ? 'Create' : 'Update'}</button>
      </>}>
      <div className="gx-sec">Contact details</div>
      {isNew ? (
        <Field label="Primary contact name" req><ContactPicker contacts={contacts} value={f.contact_id} onChange={pickContact} autoFocus /></Field>
      ) : (
        <Field label="Primary contact name"><div className="gx-in ro">{fullName(contact)}</div></Field>
      )}
      <div className="gx-row2">
        <Field label="Primary email" half><div className="gx-in ro">{contact?.email || ''}</div></Field>
        <Field label="Primary phone" half><div className="gx-in ro">{contact?.phone || ''}</div></Field>
      </div>
      <div className="gx-sec">Opportunity details</div>
      <Field label="Opportunity name" req><input className="gx-in" value={f.name} onChange={(e) => set('name')(e.target.value)} placeholder="Enter opportunity name" /></Field>
      <div className="gx-row2">
        <Field label="Pipeline" half><Select value={PIPELINE.name} onChange={() => {}} options={[PIPELINE.name]} /></Field>
        <Field label="Stage" half><Select value={f.stage} onChange={set('stage')} options={PIPELINE.stages} /></Field>
      </div>
      <div className="gx-row2">
        <Field label="Status" half><Select value={f.status} onChange={set('status')} options={OPP_STATUS.map(s => [s, s[0].toUpperCase() + s.slice(1)])} /></Field>
        <Field label="Opportunity value" half>
          <span className="gx-money"><span>$</span><input className="gx-in" inputMode="decimal" value={f.value} onChange={(e) => set('value')(e.target.value.replace(/[^0-9.]/g, ''))} /></span>
        </Field>
      </div>
      <div className="gx-row2">
        <Field label="Owner" half><Select value="" onChange={() => {}} options={[['', 'Unassigned']]} /></Field>
        <Field label="Source" half><input className="gx-in" value={f.source} onChange={(e) => set('source')(e.target.value)} placeholder="Enter source" /></Field>
      </div>
    </GModal>
  )
}

export default function Opportunities({ state, dispatch, now, onOpenContact }) {
  const [view, setView] = useState('board')
  const [q, setQ] = useState('')
  const [dragging, setDragging] = useState(null)
  const [over, setOver] = useState(null)
  const [editing, setEditing] = useState(null)
  const contacts = state.contacts || []
  const byId = useMemo(() => Object.fromEntries(contacts.map(c => [c.id, c])), [contacts])
  const opps = state.opportunities || []
  const cols = useMemo(() => boardColumns(opps, byId, q), [opps, byId, q])
  const count = cols.reduce((s, c) => s + c.items.length, 0)

  const dropOn = (target) => (e) => {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain') || dragging
    const o = opps.find(x => x.id === id)
    setDragging(null); setOver(null)
    if (!o) return
    if (PIPELINE.stages.includes(target)) {
      if (o.stage !== target) dispatch({ type: 'move_opportunity', opportunity_id: id, stage: target })
    } else if (o.status !== target) dispatch({ type: 'set_opportunity_status', opportunity_id: id, status: target })
  }
  const dragOver = (k) => (e) => { e.preventDefault(); if (over !== k) setOver(k) }

  const save = (f) => {
    if (!editing.id) {
      dispatch({ type: 'add_opportunity', opportunity: { id: `opp-${Date.now().toString(36)}`, contact_id: f.contact_id, name: f.name, stage: f.stage, status: f.status, value: Number(f.value) || 0, pipeline: PIPELINE.name, created_at: now } })
    } else {
      const o = editing
      const value = Number(f.value) || 0
      if (f.name.trim() !== o.name || value !== (Number(o.value) || 0)) dispatch({ type: 'update_opportunity', opportunity_id: o.id, name: f.name, value })
      if (f.stage !== o.stage) dispatch({ type: 'move_opportunity', opportunity_id: o.id, stage: f.stage })
      if (f.status !== (o.status || 'open')) dispatch({ type: 'set_opportunity_status', opportunity_id: o.id, status: f.status })
    }
    setEditing(null)
  }

  return (
    <div className="gx-opp">
      <div className="gx-opp-tb">
        <button type="button" className="gx-in gx-pipe">{PIPELINE.name}<Icon n="chevD" size={18} /></button>
        <span className="gx-opp-n">{count} opportunities</span>
        <span className="sp" />
        <div className="gx-vt" role="tablist">
          <button type="button" aria-label="Board view" className={view === 'board' ? 'on' : ''} onClick={() => setView('board')}><Icon n="grid4" size={18} /></button>
          <button type="button" aria-label="List view" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}><Icon n="listRows" size={18} /></button>
        </div>
        <button type="button" className="ghl-btn"><Icon n="upload" size={16} />Import</button>
        <button type="button" className="ghl-btn pri" onClick={() => setEditing({})}><Icon n="plus" size={16} />Add opportunity</button>
        <button type="button" className="ghl-kebab" aria-label="More"><Icon n="dotsV" size={20} /></button>
      </div>
      <div className="gx-opp-sl">
        <span className="on"><Icon n="listRows" size={16} />All</span>
        <span className="add"><Icon n="plus" size={14} />List</span>
      </div>
      <div className="gx-opp-fr">
        <button type="button" className="gx-chip"><Icon n="funnelLine" size={14} />Advanced Filters</button>
        <button type="button" className="gx-chip"><Icon n="sort" size={14} />Sort (1)</button>
        <span className="sp" />
        <span className="gx-sbox"><Icon n="search" size={16} /><input placeholder="Search Opportunities" value={q} onChange={(e) => setQ(e.target.value)} /></span>
        <button type="button" className="gx-mf"><Icon n="gear" size={16} />Manage Fields</button>
      </div>

      {view === 'board' ? (
        <div className="gx-board">
          {cols.map((c, i) => (
            <div key={c.stage} className={`gx-col${over === c.stage ? ' over' : ''}`} data-stage={c.stage}
              onDragOver={dragOver(c.stage)} onDragLeave={() => setOver(null)} onDrop={dropOn(c.stage)}>
              <div className="gx-col-h" style={{ borderTopColor: STAGE_COLORS[i % STAGE_COLORS.length] }}>
                <b>{c.stage}</b>
                <span><small>{c.items.length} Opportunities</small><strong>{money(c.total)}</strong></span>
              </div>
              <div className="gx-col-b">
                {c.items.map(o => (
                  <Card key={o.id} o={o} contact={byId[o.contact_id]} onOpen={setEditing}
                    onDragStart={setDragging} onDragEnd={() => { setDragging(null); setOver(null) }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="gx-otbl-w">
          <table className="gx-otbl">
            <thead><tr><th>Opportunity name</th><th>Contact</th><th>Stage</th><th>Status</th><th>Value</th><th>Created on</th></tr></thead>
            <tbody>
              {cols.flatMap(c => c.items).map(o => {
                const ct = byId[o.contact_id]
                return (
                  <tr key={o.id} onClick={() => setEditing(o)}>
                    <td><b>{o.name}</b></td>
                    <td><span className="gx-otbl-c" onClick={(e) => { e.stopPropagation(); if (ct && onOpenContact) onOpenContact(ct.id) }}>{ct && <Avatar contact={ct} size={24} font={10} />}{fullName(ct)}</span></td>
                    <td>{o.stage}</td>
                    <td><span className={`gx-ost ${o.status || 'open'}`}>{o.status || 'open'}</span></td>
                    <td>{money(o.value)}</td>
                    <td>{o.created_at ? fmtStamp(o.created_at) : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {dragging && (
        <div className="gx-dz">
          {[['lost', 'LOST'], ['abandoned', 'ABANDONED'], ['won', 'WON']].map(([k, label]) => (
            <div key={k} className={`gx-dz-i ${k}${over === k ? ' over' : ''}`} data-zone={k}
              onDragOver={dragOver(k)} onDragLeave={() => setOver(null)} onDrop={dropOn(k)}>{label}</div>
          ))}
        </div>
      )}
      {editing && <OppModal opp={editing} contacts={contacts} onClose={() => setEditing(null)} onSave={save} />}
    </div>
  )
}
