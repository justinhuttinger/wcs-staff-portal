// Practice CRM > Conversations, restyled into the same GHL design system as
// Contact Details (the screen itself was not recorded, so its layout follows
// GHL's usual three panes: inbox list, thread + composer, contact card).
// Every change goes through `dispatch` so it lands in the attempt's action
// log: open_conversation, send_message, add_tag, remove_tag.
import { useMemo, useRef, useState } from 'react'
import { Icon } from './icons'
import { Avatar, useOutside } from './ui'
import { Composer, Messages } from './Thread'
import PracticeCall from './PracticeCall'
import { fmtShort, fmtTime, dayKey, fullName } from './crmData'

const TABS = [['unread', 'Unread'], ['recents', 'Recents'], ['starred', 'Starred'], ['all', 'All']]

function TagAdd({ contact, dispatch, onClose }) {
  const ref = useRef(null)
  const [v, setV] = useState('')
  useOutside(ref, onClose)
  return (
    <div ref={ref} className="ghl-tagin" style={{ left: 0, top: 22 }}>
      <input autoFocus value={v} onChange={e => setV(e.target.value)} placeholder="Add tags" aria-label="Add tag"
        onKeyDown={e => { if (e.key === 'Enter' && v.trim()) { dispatch({ type: 'add_tag', contact_id: contact.id, tag: v }); setV('') } if (e.key === 'Escape') onClose() }} />
    </div>
  )
}

export default function Conversations({ state, dispatch, initialId = null, onOpenContact }) {
  const contactsById = useMemo(() => Object.fromEntries(state.contacts.map(c => [c.id, c])), [state.contacts])
  const [filter, setFilter] = useState('recents')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState(initialId)
  const [tagMenu, setTagMenu] = useState(false)
  const [calling, setCalling] = useState(false)
  const now = state.now || new Date().toISOString()

  const list = state.conversations
    .filter(cv => contactsById[cv.contact_id])
    .filter(cv => (filter === 'unread' ? cv.unread : filter !== 'starred'))
    .filter(cv => !q.trim() || fullName(contactsById[cv.contact_id]).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (b.messages.at(-1)?.at || '').localeCompare(a.messages.at(-1)?.at || ''))

  const open = state.conversations.find(cv => cv.contact_id === openId) || null
  const contact = open ? contactsById[open.contact_id] : null

  const select = (id) => {
    setOpenId(id)
    setCalling(false)
    setTagMenu(false)
    dispatch({ type: 'open_conversation', contact_id: id })
  }

  return (
    <div className="ghl-cv">
      <section className="ghl-cv-list" aria-label="Conversations">
        <div className="ghl-cv-lh">
          <label className="ghl-ps" style={{ marginBottom: 0 }}><Icon n="I64" size={16} color="#98a2b3" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search" /><Icon n="I14" size={16} color="#475467" /></label>
          <div className="ghl-cv-tabs" role="tablist">
            {TABS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{label}</button>)}
          </div>
        </div>
        <div className="ghl-cv-items">
          {list.length === 0 && <div className="ghl-pempty" style={{ paddingTop: 80 }}><div className="ic"><Icon n="inbox" size={22} /></div><b>No conversations</b><span>{filter === 'unread' ? 'You are all caught up.' : 'Nothing here yet.'}</span></div>}
          {list.map(cv => {
            const c = contactsById[cv.contact_id]
            const last = cv.messages.at(-1)
            return (
              <button key={cv.contact_id} type="button" onClick={() => select(cv.contact_id)}
                className={`ghl-cv-item${openId === cv.contact_id ? ' on' : ''}${cv.unread ? ' unread' : ''}`}>
                <Avatar contact={c} size={32} font={11} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <span className="nm trunc">{fullName(c)}</span>
                    {last && <span className="tm">{dayKey(last.at) === dayKey(now) ? fmtTime(last.at) : fmtShort(last.at)}</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span className="pv trunc" style={{ flex: 1 }}>{last ? (last.dir === 'out' ? 'You: ' : '') + last.body : ''}</span>
                    {cv.unread && <span className="ghl-dot" aria-label="Unread" style={{ marginTop: 0 }} />}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <section className="ghl-center">
        {!contact ? (
          <div className="ghl-estate" style={{ color: '#667085', fontWeight: 400 }}>Select a conversation</div>
        ) : (
          <>
            <div className="ghl-chd" style={{ background: '#fff' }}>
              <Avatar contact={contact} size={32} font={11} />
              <h3 className="trunc">{fullName(contact)}</h3>
              <div className="ics">
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon n="I17" size={24} sw={1.5} /><Icon n="I10" size={16} /></span>
                <button type="button" className="pc-phone" title="Practice call (AI lead)" aria-label="Practice call" onClick={() => setCalling(true)}><Icon n="I20" size={24} sw={1.5} /></button>
                <Icon n="I21" size={24} sw={1.5} />
                <Icon n="I22" size={24} sw={1.5} />
              </div>
            </div>
            {calling && <PracticeCall key={contact.id} contact={contact} onClose={() => setCalling(false)}
              onLog={(outcome, note) => dispatch({ type: 'log_call', contact_id: contact.id, outcome, note })} />}
            <Messages conv={open} contact={contact} now={now} />
            <Composer contactId={contact.id} dispatch={dispatch} state={state} contact={contact} />
          </>
        )}
      </section>

      {contact && (
        <aside className="ghl-cv-side" aria-label="Contact">
          <div className="ghl-ov" style={{ margin: 16 }}>
            <div className="ghl-ov-r1">
              <Avatar contact={contact} size={32} font={11} />
              <span className="trunc" style={{ flex: 1 }}>{fullName(contact)}</span>
              {onOpenContact && <button type="button" className="ghl-tbtn" onClick={() => onOpenContact(contact.id)}><Icon n="I32" size={14} /> Open</button>}
            </div>
            <div>
              <div className="ghl-fl">Phone</div>
              <div className="ghl-fv" style={{ cursor: 'default' }}><Icon n="I15" size={20} />{contact.phone || '--'}</div>
            </div>
            <div>
              <div className="ghl-fl">Email</div>
              <div className="ghl-fv trunc" style={{ cursor: 'default' }}>{contact.email || '--'}</div>
            </div>
            <div style={{ position: 'relative' }}>
              <div className="ghl-ov-l" style={{ marginBottom: 0 }}>
                Tags{(contact.tags || []).length ? ` (${contact.tags.length})` : ''}
                <button type="button" className="ghl-plus" aria-label="Add tag" onClick={() => setTagMenu(true)}><Icon n="I11" size={10} sw={2.5} /></button>
              </div>
              {tagMenu && <TagAdd contact={contact} dispatch={dispatch} onClose={() => setTagMenu(false)} />}
              <div className="ghl-chips">
                {(contact.tags || []).map(t => (
                  <span key={t} className="ghl-chip">{t}
                    <button type="button" aria-label={`Remove ${t}`} onClick={() => dispatch({ type: 'remove_tag', contact_id: contact.id, tag: t })}><Icon n="I12" size={11} /></button>
                  </span>
                ))}
                {!(contact.tags || []).length && <span style={{ color: '#98a2b3', fontSize: 13 }}>No tags</span>}
              </div>
            </div>
          </div>
        </aside>
      )}
    </div>
  )
}
