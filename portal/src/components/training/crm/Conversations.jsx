// Practice CRM > Conversations: inbox list, thread with an SMS composer, and
// the contact panel (phone, email, tags). Every change goes through
// `dispatch` so it lands in the attempt's action log.
import { useMemo, useState } from 'react'

const fullName = (c) => `${c.first_name} ${c.last_name}`
const initials = (c) => `${c.first_name[0] || ''}${c.last_name[0] || ''}`
const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

function Avatar({ contact, size = 'w-8 h-8' }) {
  return <div className={`${size} rounded-full bg-[#e0eaff] text-[#155eef] grid place-items-center font-semibold text-[11px] shrink-0`}>{initials(contact)}</div>
}

export default function Conversations({ state, dispatch }) {
  const contactsById = useMemo(() => Object.fromEntries(state.contacts.map(c => [c.id, c])), [state.contacts])
  const [filter, setFilter] = useState('all')
  const [openId, setOpenId] = useState(null)
  const [draft, setDraft] = useState('')
  const [tagDraft, setTagDraft] = useState('')

  const list = state.conversations
    .filter(cv => contactsById[cv.contact_id])
    .filter(cv => filter === 'all' || cv.unread)
    .sort((a, b) => (b.messages.at(-1)?.at || '').localeCompare(a.messages.at(-1)?.at || ''))

  const open = state.conversations.find(cv => cv.contact_id === openId) || null
  const contact = open ? contactsById[open.contact_id] : null

  const select = (id) => {
    setOpenId(id)
    setDraft('')
    dispatch({ type: 'open_conversation', contact_id: id })
  }
  const send = () => {
    if (!contact || !draft.trim()) return
    dispatch({ type: 'send_message', contact_id: contact.id, body: draft })
    setDraft('')
  }
  const addTag = () => {
    if (!contact || !tagDraft.trim()) return
    dispatch({ type: 'add_tag', contact_id: contact.id, tag: tagDraft })
    setTagDraft('')
  }

  return (
    <div className="flex h-full min-h-[512px]">
      {/* Inbox */}
      <section className="w-[280px] shrink-0 border-r border-[#eaecf0] flex flex-col">
        <div className="px-3 pt-3 pb-2 border-b border-[#eaecf0]">
          <div className="font-semibold text-[15px] mb-2">Conversations</div>
          <div className="flex gap-1">
            {[['unread', 'Unread'], ['all', 'All']].map(([k, label]) => (
              <button key={k} type="button" onClick={() => setFilter(k)}
                className={`px-2.5 py-1 rounded-md ${filter === k ? 'bg-[#eff4ff] text-[#155eef] font-medium' : 'text-[#475467] hover:bg-[#f9fafb]'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <ul className="flex-1 overflow-y-auto">
          {list.length === 0 && <li className="p-4 text-[#667085]">No conversations</li>}
          {list.map(cv => {
            const c = contactsById[cv.contact_id]
            const last = cv.messages.at(-1)
            return (
              <li key={cv.contact_id}>
                <button type="button" onClick={() => select(cv.contact_id)}
                  className={`w-full text-left flex gap-2.5 px-3 py-2.5 border-b border-[#f2f4f7] ${openId === cv.contact_id ? 'bg-[#eff4ff]' : 'hover:bg-[#f9fafb]'}`}>
                  <Avatar contact={c} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`truncate ${cv.unread ? 'font-semibold' : ''}`}>{fullName(c)}</span>
                      {last && <span className="ml-auto text-[11px] text-[#98a2b3] shrink-0">{timeOf(last.at)}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`truncate ${cv.unread ? 'text-[#101828]' : 'text-[#667085]'}`}>{last ? (last.dir === 'out' ? 'You: ' : '') + last.body : ''}</span>
                      {cv.unread && <span className="ml-auto w-2 h-2 rounded-full bg-[#155eef] shrink-0" aria-label="Unread" />}
                    </div>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Thread */}
      <section className="flex-1 min-w-0 flex flex-col bg-[#f9fafb]">
        {!contact ? (
          <div className="flex-1 grid place-items-center text-[#667085]">Select a conversation</div>
        ) : (
          <>
            <div className="h-12 shrink-0 bg-white border-b border-[#eaecf0] flex items-center gap-2.5 px-4">
              <Avatar contact={contact} size="w-7 h-7" />
              <span className="font-semibold">{fullName(contact)}</span>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {open.messages.map((m, i) => (
                <div key={i} className={`flex ${m.dir === 'out' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[70%] rounded-2xl px-3 py-2 whitespace-pre-wrap ${m.dir === 'out' ? 'bg-[#155eef] text-white rounded-br-sm' : 'bg-white border border-[#eaecf0] rounded-bl-sm'}`}>
                    {m.body}
                    <div className={`text-[10px] mt-1 ${m.dir === 'out' ? 'text-white/70' : 'text-[#98a2b3]'}`}>{timeOf(m.at)}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="bg-white border-t border-[#eaecf0] p-3">
              <div className="flex gap-3 mb-2 text-[12px]">
                <span className="text-[#155eef] font-medium border-b-2 border-[#155eef] pb-0.5">SMS</span>
                <span className="text-[#98a2b3]">Email</span>
              </div>
              <textarea
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
                rows={3}
                placeholder="Type a message"
                className="w-full resize-none rounded-md border border-[#d0d5dd] px-3 py-2 outline-none focus:border-[#155eef] bg-white text-[#101828]"
              />
              <div className="flex items-center mt-2">
                <span className="text-[11px] text-[#98a2b3]">{draft.length} characters</span>
                <button type="button" onClick={send} disabled={!draft.trim()}
                  className="ml-auto px-4 py-1.5 rounded-md bg-[#155eef] text-white font-medium disabled:opacity-40">
                  Send
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Contact panel */}
      {contact && (
        <aside className="w-[260px] shrink-0 border-l border-[#eaecf0] p-4 space-y-4 overflow-y-auto">
          <div className="flex flex-col items-center text-center gap-2">
            <Avatar contact={contact} size="w-12 h-12" />
            <div className="font-semibold text-[15px]">{fullName(contact)}</div>
          </div>
          <dl className="space-y-2">
            <div><dt className="text-[11px] text-[#667085]">Phone</dt><dd>{contact.phone}</dd></div>
            <div><dt className="text-[11px] text-[#667085]">Email</dt><dd className="break-all">{contact.email}</dd></div>
          </dl>
          <div>
            <div className="text-[11px] text-[#667085] mb-1">Tags</div>
            <div className="flex flex-wrap gap-1 mb-2">
              {(contact.tags || []).map(t => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-[#f2f4f7] px-2 py-0.5 text-[12px]">
                  {t}
                  <button type="button" aria-label={`Remove ${t}`} onClick={() => dispatch({ type: 'remove_tag', contact_id: contact.id, tag: t })} className="text-[#98a2b3] hover:text-[#101828]">×</button>
                </span>
              ))}
              {!(contact.tags || []).length && <span className="text-[#98a2b3]">No tags</span>}
            </div>
            <div className="flex gap-1">
              <input value={tagDraft} onChange={e => setTagDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addTag() }}
                placeholder="Add tag" className="flex-1 min-w-0 rounded-md border border-[#d0d5dd] px-2 py-1 outline-none focus:border-[#155eef] bg-white text-[#101828]" />
              <button type="button" onClick={addTag} className="px-2 rounded-md border border-[#d0d5dd] hover:bg-[#f9fafb]">Add</button>
            </div>
          </div>
        </aside>
      )}
    </div>
  )
}
