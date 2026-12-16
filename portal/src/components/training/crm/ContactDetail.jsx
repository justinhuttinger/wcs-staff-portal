// Practice CRM > Contact Details (build sheet sections 7 to 9): three columns
// with resize handles. Left: header pager, overview (Owner, Followers, Tags),
// All fields / DND / Actions, field search and folders. Center:
// Conversations / Activity with the composer. Right: panel + icon rail.
// Opening a contact logs open_contact; once the conversation is on screen an
// unread one is marked read with the same open_conversation action as the
// Conversations screen.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons'
import { Avatar, Menu, Segmented, Sk, Toggle, useLoaded, useOutside } from './ui'
import { Composer, Messages } from './Thread'
import PracticeCall from './PracticeCall'
import { RightPanel, Rail, RecordDrawer } from './DetailRight'
import { FOLDERS, STAFF, TIMING, fieldValue, fmtFieldDate, fmtStamp, fullName, nameInitials, relTime } from './crmData'

function TagAdder({ contact, allTags, dispatch, onClose }) {
  const ref = useRef(null)
  const [v, setV] = useState('')
  useOutside(ref, onClose)
  const have = new Set((contact.tags || []).map(t => t.toLowerCase()))
  const sug = allTags.filter(t => !have.has(t.toLowerCase()) && t.toLowerCase().includes(v.trim().toLowerCase())).slice(0, 8)
  const add = (t) => { if (t.trim()) dispatch({ type: 'add_tag', contact_id: contact.id, tag: t }); setV('') }
  return (
    <div ref={ref} className="ghl-tagin" style={{ left: 0, top: 22 }}>
      <input autoFocus value={v} onChange={e => setV(e.target.value)} placeholder="Add tags" aria-label="Add tags"
        onKeyDown={e => { if (e.key === 'Enter') add(v); if (e.key === 'Escape') onClose() }} />
      <div className="sug">
        {v.trim() && !have.has(v.trim().toLowerCase()) && !sug.some(t => t.toLowerCase() === v.trim().toLowerCase()) && (
          <button type="button" className="ghl-opt" onClick={() => add(v)}><span>Add &quot;{v.trim()}&quot;</span></button>
        )}
        {sug.map(t => <button key={t} type="button" className="ghl-opt" onClick={() => add(t)}><span>{t}</span></button>)}
      </div>
    </div>
  )
}

function Overview({ contact, allTags, dispatch }) {
  const [menu, setMenu] = useState(null) // 'owner' | 'followers' | 'tags'
  const followers = contact.followers || []
  return (
    <div className="ghl-ov">
      <div className="ghl-ov-r1">
        <Avatar contact={contact} size={32} font={11} />
        <span className="trunc" style={{ flex: 1 }}>{fullName(contact) || '-'}</span>
        <button type="button" aria-label="Delete contact" style={{ color: '#607179' }}><Icon n="I08" size={18} /></button>
      </div>
      <div style={{ display: 'flex', gap: 16 }}>
        <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
          <div className="ghl-ov-l">Owner</div>
          {contact.owner
            ? (
              <span className="ghl-otag">
                <Avatar name={contact.owner} text={nameInitials(contact.owner)} size={16} font={8} />
                <button type="button" className="trunc" style={{ maxWidth: 90 }} onClick={() => setMenu('owner')}>{contact.owner}</button>
                <button type="button" aria-label="Remove owner" onClick={() => dispatch({ type: 'set_owner', contact_id: contact.id, owner: null })}><Icon n="I12" size={11} /></button>
              </span>
            )
            : <button type="button" className="ghl-otag" onClick={() => setMenu('owner')}><Icon n="I09" size={12} /> Unassigned <Icon n="I10" size={12} /></button>}
          {menu === 'owner' && <Menu options={[{ value: '', label: 'Unassigned' }, ...STAFF.map(s => ({ value: s, label: s }))]} value={contact.owner || ''} width={200} style={{ top: 50, left: 0 }}
            onClose={() => setMenu(null)} onPick={(v) => { setMenu(null); dispatch({ type: 'set_owner', contact_id: contact.id, owner: v || null }) }} />}
        </div>
        <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
          <div className="ghl-ov-l">Followers</div>
          <button type="button" className="ghl-otag" onClick={() => setMenu(m => (m === 'followers' ? null : 'followers'))} aria-label="Followers">
            {followers.length
              ? followers.slice(0, 3).map(f => <Avatar key={f} name={f} text={nameInitials(f)} size={16} font={8} />)
              : <Icon n="I09" size={14} />}
            <Icon n="I10" size={12} />
          </button>
          {menu === 'followers' && (
            <Menu options={STAFF.map(s => ({ value: s, label: `${followers.includes(s) ? 'Unfollow' : 'Add'}: ${s}` }))} value={null} width={220} style={{ top: 50, left: 0 }}
              onClose={() => setMenu(null)}
              onPick={(s) => { setMenu(null); dispatch({ type: followers.includes(s) ? 'remove_follower' : 'add_follower', contact_id: contact.id, follower: s }) }} />
          )}
        </div>
      </div>
      <div style={{ position: 'relative' }}>
        <div className="ghl-ov-l" style={{ marginBottom: 0 }}>
          Tags{(contact.tags || []).length ? ` (${contact.tags.length})` : ''}
          <button type="button" className="ghl-plus" id="add-tag-button-default" aria-label="Add tag" onClick={() => setMenu('tags')}><Icon n="I11" size={10} sw={2.5} /></button>
        </div>
        {menu === 'tags' && <TagAdder contact={contact} allTags={allTags} dispatch={dispatch} onClose={() => setMenu(null)} />}
        {(contact.tags || []).length > 0 && (
          <div className="ghl-chips">
            {contact.tags.map(t => (
              <span key={t} className="ghl-chip record-tag-chip">{t}
                <button type="button" aria-label={`Remove ${t}`} onClick={() => dispatch({ type: 'remove_tag', contact_id: contact.id, tag: t })}><Icon n="I12" size={11} /></button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const PHONE_TYPES = ['Mobile', 'Home', 'Work', 'Other']

function Field({ f, contact, now, dispatch }) {
  const raw = fieldValue(contact, f.key, now)
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(raw)
  const [menu, setMenu] = useState(null)
  useEffect(() => { if (!edit) setV(raw) }, [raw, edit])
  const commit = () => {
    setEdit(false)
    if (String(v ?? '').trim() !== String(raw ?? '').trim()) dispatch({ type: 'update_field', contact_id: contact.id, field: f.key, value: v })
  }
  const shown = f.type === 'date' ? fmtFieldDate(raw) : raw
  const set = (val) => { setMenu(null); if (val !== raw) dispatch({ type: 'update_field', contact_id: contact.id, field: f.key, value: val }) }
  return (
    <div>
      <div className="ghl-fl">
        {f.label}
        {(f.type === 'email' || f.type === 'phone') && <span className="ghl-plus" style={{ borderColor: '#84adff', color: '#2970ff' }}><Icon n="I11" size={10} sw={2.5} /></span>}
      </div>
      <div className="ghl-fv" onClick={() => { if (f.type !== 'select' && !edit) setEdit(true) }}>
        {f.type === 'phone' && !edit && <><Icon n="I15" size={20} /><Icon n="I10" size={12} color="#98a2b3" /></>}
        {f.type === 'date' && !edit && raw && <Icon n="I16" size={16} color="#98a2b3" />}
        {edit
          ? (
            <input autoFocus type={f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text'} value={v ?? ''} aria-label={f.label}
              placeholder={f.type === 'email' ? 'contact@example.com' : ''}
              onChange={e => setV(e.target.value)} onBlur={commit}
              onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setV(raw); setEdit(false) } }} />
          )
          : f.type === 'select'
            ? <button type="button" style={{ display: 'flex', width: '100%', alignItems: 'center' }} onClick={() => setMenu('opts')}>{shown || '--'}<span className="sel"><Icon n="I10" size={16} /></span></button>
            : <span className="trunc">{shown || (f.type === 'email' ? <span style={{ color: '#98a2b3', fontWeight: 400 }}>contact@example.com</span> : '--')}</span>}
        {f.type === 'phone' && !edit && (
          <button type="button" className="phsel" onClick={(e) => { e.stopPropagation(); setMenu('ptype') }}>{contact.fields?.phone_type || 'Select'} <Icon n="I10" size={14} /></button>
        )}
        {menu === 'opts' && <Menu options={f.options.map(o => ({ value: o, label: o }))} value={raw} width={256} style={{ top: 34, left: 0 }} onClose={() => setMenu(null)} onPick={set} />}
        {menu === 'ptype' && <Menu options={PHONE_TYPES.map(o => ({ value: o, label: o }))} value={contact.fields?.phone_type} width={140} style={{ top: 34, right: 0 }} onClose={() => setMenu(null)}
          onPick={(t) => { setMenu(null); dispatch({ type: 'update_field', contact_id: contact.id, field: 'phone_type', value: t }) }} />}
      </div>
    </div>
  )
}

function Folders({ contact, now, dispatch, q }) {
  const [open, setOpen] = useState(() => new Set(['contact']))
  const query = q.trim().toLowerCase()
  const list = FOLDERS.map(f => {
    if (!query) return f
    if (f.label.toLowerCase().includes(query)) return f
    const fields = f.fields.filter(x => x.label.toLowerCase().includes(query))
    return fields.length ? { ...f, fields } : null
  }).filter(Boolean)
  if (!list.length) return <div style={{ padding: '24px 0', textAlign: 'center', color: '#667085' }}>No fields or folders found</div>
  return list.map(f => {
    const isOpen = query ? true : open.has(f.key)
    return (
      <div key={f.key} className="ghl-fold">
        <button type="button" className={`ghl-fold-h hr-collapse-item__header${isOpen ? ' open' : ''}`} aria-expanded={isOpen}
          onClick={() => setOpen(s => { const n = new Set(s); n.has(f.key) ? n.delete(f.key) : n.add(f.key); return n })}>
          {f.label}<Icon n="I10" size={16} color="#475467" />
        </button>
        {isOpen && <div className="ghl-fold-b">{f.fields.map(x => <Field key={x.key} f={x} contact={contact} now={now} dispatch={dispatch} />)}</div>}
      </div>
    )
  })
}

const DND = [['dnd_calls', 'Calls & Voicemails'], ['dnd_sms', 'Text Messages'], ['dnd_email', 'Emails'], ['dnd_whatsapp', 'WhatsApp'], ['dnd_gmb', 'GMB Messages'], ['dnd_fb', 'FB Messages']]

function DndTab({ contact, dispatch }) {
  const fv = (k) => !!contact.fields?.[k]
  const set = (k, v) => dispatch({ type: 'update_field', contact_id: contact.id, field: k, value: v })
  const all = DND.every(([k]) => fv(k))
  return (
    <div className="ghl-fold"><div className="ghl-fold-b" style={{ borderTop: 0 }}>
      <div className="ghl-dnd-row"><b style={{ fontWeight: 600 }}>DND all channels</b><Toggle on={all} label="DND all channels" onChange={(v) => DND.forEach(([k]) => set(k, v))} /></div>
      <div style={{ borderTop: '1px solid #eaecf0' }} />
      {DND.map(([k, l]) => <div key={k} className="ghl-dnd-row">{l}<Toggle on={fv(k)} label={l} onChange={(v) => set(k, v)} /></div>)}
      <div style={{ borderTop: '1px solid #eaecf0' }} />
      <div className="ghl-dnd-row">DND inbound calls and SMS<Toggle on={fv('dnd_inbound')} label="DND inbound calls and SMS" onChange={(v) => set('dnd_inbound', v)} /></div>
    </div></div>
  )
}

function ActionsTab() {
  return ['Workflows', 'Campaigns'].map(s => (
    <div key={s} className="ghl-fold">
      <div className="ghl-fold-h"><span>Active {s} (0)</span><button type="button" className="ghl-tbtn dk"><Icon n="I11" size={14} /> Add</button></div>
      <div className="ghl-fold-b" style={{ color: '#667085', fontSize: 13 }}>This contact is not in any {s.toLowerCase()}.</div>
    </div>
  ))
}

function LeftPanel({ contact, now, created, dispatch, allTags, pager, onBack, width }) {
  const [tab, setTab] = useState('fields')
  const [q, setQ] = useState('')
  return (
    <section className="ghl-lp" id="record-details-lhs" style={{ width }}>
      <div className="ghl-lp-in">
        <div className="ghl-lp-h">
          <button type="button" aria-label="Back" onClick={onBack} style={{ color: '#607179' }}><Icon n="I05" size={18} /></button>
          <h2>Contact Details</h2>
          {pager && (
            <span className="pager">
              {pager.index + 1}/{pager.total}
              <button type="button" aria-label="Previous contact" disabled={pager.index <= 0} onClick={pager.onPrev}><Icon n="I06" size={18} /></button>
              <button type="button" aria-label="Next contact" disabled={pager.index >= pager.total - 1} onClick={pager.onNext}><Icon n="I07" size={18} /></button>
            </span>
          )}
        </div>
        <Overview contact={contact} allTags={allTags} dispatch={dispatch} />
        <div className="ghl-sticky2">
          <Segmented items={[['fields', 'All fields'], ['dnd', 'DND'], ['actions', 'Actions']]} value={tab} onChange={setTab} />
          {tab === 'fields' && (
            <label className="ghl-fs" id="record-tabs-search">
              <Icon n="I13" size={14} />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search fields and folders" />
              <Icon n="I14" size={14} />
            </label>
          )}
        </div>
        <div className="ghl-folders">
          {tab === 'fields' && <Folders contact={contact} now={now} dispatch={dispatch} q={q} />}
          {tab === 'dnd' && <DndTab contact={contact} dispatch={dispatch} />}
          {tab === 'actions' && <ActionsTab />}
        </div>
        <div className="ghl-lp-ft">
          <span>Created by: <a href="#" onClick={e => e.preventDefault()}>{fieldValue(contact, 'contact_source', now) || 'manual'}</a></span>
          <span>Created on: {fmtStamp(created)}</span>
          <button type="button" className="ghl-audit">Audit logs <Icon n="I32" size={14} /></button>
        </div>
      </div>
    </section>
  )
}

function Activity({ contact, conv, created, now }) {
  const items = [
    { at: created, icon: 'I42', title: 'Contact created', sub: `Source: ${fieldValue(contact, 'contact_source', now) || 'manual'}` },
    ...(contact.tags || []).map(t => ({ at: created, icon: 'tag', title: `Tag added: ${t}` })),
    ...(conv?.messages || []).map(m => ({ at: m.at, icon: m.dir === 'out' ? 'I31' : 'I17', title: m.dir === 'out' ? 'Outbound SMS sent' : 'Inbound SMS received', sub: m.body })),
    ...(contact.notes || []).map(n => ({ at: n?.at || created, icon: 'I36', title: 'Note added', sub: typeof n === 'string' ? n : n.body })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)))
  return (
    <div className="ghl-msgs" style={{ gap: 0 }}>
      {items.map((it, i) => (
        <div key={i} style={{ display: 'flex', gap: 12, paddingBottom: 18, position: 'relative' }}>
          {i < items.length - 1 && <span style={{ position: 'absolute', left: 15, top: 34, bottom: 0, width: 2, background: '#eaecf0' }} />}
          <span style={{ width: 32, height: 32, borderRadius: '50%', background: '#fff', border: '1px solid #eaecf0', display: 'grid', placeItems: 'center', color: '#475467', flexShrink: 0 }}><Icon n={it.icon} size={16} /></span>
          <div style={{ minWidth: 0, paddingTop: 2 }}>
            <div style={{ font: '500 14px/20px var(--inter)', color: '#101828' }}>{it.title}</div>
            {it.sub && <div className="trunc" style={{ font: '400 13px/18px var(--inter)', color: '#475467', maxWidth: 560 }}>{it.sub}</div>}
            <div style={{ font: '400 12px/18px var(--inter)', color: '#667085' }}>{relTime(it.at, now)}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

function Center({ state, contact, conv, created, now, dispatch }) {
  const [tab, setTab] = useState('conversations')
  const [calling, setCalling] = useState(false)
  const hasMsgs = (conv?.messages || []).length > 0
  return (
    <section className="ghl-center">
      {calling && <PracticeCall contact={contact} onClose={() => setCalling(false)}
        onLog={(outcome, note) => dispatch({ type: 'log_call', contact_id: contact.id, outcome, note })} />}
      <div className="ghl-ctabs">
        <button type="button" className={`ghl-ctab${tab === 'conversations' ? ' on' : ''}`} onClick={() => setTab('conversations')}><Icon n="I17" size={16} /> Conversations</button>
        <button type="button" className={`ghl-ctab${tab === 'activity' ? ' on' : ''}`} onClick={() => setTab('activity')}><Icon n="I18" size={16} /> Activity</button>
        <button type="button" className="ghl-ctab right"><Icon n="I19" size={16} /> Customize</button>
      </div>
      {tab === 'conversations'
        ? (
          <>
            <div className="ghl-chd">
              <Avatar contact={contact} size={32} font={11} />
              <h3 className="trunc">{fullName(contact) || '-'}</h3>
              <div className="ics">
                {hasMsgs && <span id="chat-filter" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon n="I17" size={24} sw={1.5} color="#475467" /><Icon n="I10" size={16} /></span>}
                <button type="button" id="phone-calls" className="pc-phone" title="Practice call (AI lead)" aria-label="Practice call" onClick={() => setCalling(true)}><Icon n="I20" size={24} sw={1.5} /></button>
                {hasMsgs && <Icon n="I21" size={24} sw={1.5} />}
                {hasMsgs && <Icon n="I22" size={24} sw={1.5} />}
              </div>
            </div>
            <Messages conv={conv} contact={contact} now={now} />
            <Composer contactId={contact.id} dispatch={dispatch} state={state} contact={contact} />
          </>
        )
        : <Activity contact={contact} conv={conv} created={created} now={now} />}
    </section>
  )
}

function DetailSkeleton({ leftW }) {
  const bars = (n, w0 = 70) => <div className="ghl-skp">{Array.from({ length: n }, (_, i) => <Sk key={i} w={`${w0 - ((i * 17) % 40)}%`} h={i % 3 ? 12 : 16} />)}</div>
  return (
    <>
      <section className="ghl-lp" style={{ width: leftW }}>{bars(14)}</section>
      <div className="ghl-rh" />
      <section className="ghl-center">{bars(8, 50)}</section>
      <div className="ghl-rh" />
      <aside className="ghl-rp">{bars(10)}</aside>
    </>
  )
}

function useDrag(initial, min, max, dir) {
  const [w, setW] = useState(initial)
  const [drag, setDrag] = useState(false)
  const start = (e) => {
    e.preventDefault()
    const x0 = e.clientX
    const w0 = w
    setDrag(true)
    const move = (ev) => setW(Math.max(min, Math.min(max, w0 + dir * (ev.clientX - x0))))
    const up = () => { setDrag(false); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  return [w, start, drag]
}

export default function ContactDetail({ state, contact, created, pager, from, view, setView, onBack, dispatch }) {
  const now = state.now || new Date().toISOString()
  const conv = state.conversations.find(c => c.contact_id === contact.id) || null
  const loaded = useLoaded(TIMING.detail, contact.id)
  const [leftW, dragL, dl] = useDrag(320, 280, 480, 1)
  const [rightW, dragR, dr] = useDrag(348, 300, 520, -1)
  const [record, setRecord] = useState(null)
  const host = useRef(null)
  const logged = useRef({ open: null, read: null })
  const allTags = useMemo(() => [...new Set(state.contacts.flatMap(c => c.tags || []))].sort(), [state.contacts])

  useEffect(() => {
    if (logged.current.open === contact.id) return
    logged.current.open = contact.id
    dispatch({ type: 'open_contact', contact_id: contact.id, from })
  }, [contact.id, from, dispatch])
  useEffect(() => {
    if (!loaded || logged.current.read === contact.id) return
    logged.current.read = contact.id
    if (conv && conv.unread) dispatch({ type: 'open_conversation', contact_id: contact.id })
  }, [loaded, contact.id, conv, dispatch])

  const root = host.current?.closest('.ghl')
  return (
    <div className="ghl-cd" ref={host}>
      {!loaded ? <DetailSkeleton leftW={leftW} /> : (
        <>
          <LeftPanel contact={contact} now={now} created={created} dispatch={dispatch} allTags={allTags} pager={pager} onBack={onBack} width={leftW} />
          <div className={`ghl-rh${dl ? ' drag' : ''}`} onMouseDown={dragL} role="separator" aria-orientation="vertical" aria-label="Resize details panel" />
          <Center state={state} contact={contact} conv={conv} created={created} now={now} dispatch={dispatch} />
          {view && <div className={`ghl-rh${dr ? ' drag' : ''}`} onMouseDown={dragR} role="separator" aria-orientation="vertical" aria-label="Resize side panel" />}
          {view && <RightPanel state={state} view={view} contact={contact} now={now} created={created} dispatch={dispatch} onClose={() => setView(null)} onOpenRecord={setRecord} style={{ width: rightW }} />}
        </>
      )}
      {!view && <div style={{ width: 16 }} />}
      <Rail view={view} onView={setView} />
      {record && root && createPortal(<RecordDrawer record={record} contactName={fullName(contact)} created={created} onClose={() => setRecord(null)} />, root)}
    </div>
  )
}
