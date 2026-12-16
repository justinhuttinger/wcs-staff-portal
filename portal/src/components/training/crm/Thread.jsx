// Message thread + composer shared by Contact Details and Conversations
// (build sheet 8.3 and 8.4). Sending always dispatches the same
// { type: 'send_message', contact_id, body } action.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './icons'
import { Avatar, Menu } from './ui'
import { ME, dayKey, fmtShort, fmtTime } from './crmData'
import { InsertPicker } from './ConvTools'
import { useTyping } from './leadReplies'

function EmptyChat() {
  return (
    <div className="ghl-estate">
      <svg width="184" height="132" viewBox="0 0 184 132" fill="none" aria-hidden="true" style={{ display: 'block', margin: '0 auto 14px' }}>
        <path d="M14 66c0-11 9-20 20-20h46c11 0 20 9 20 20v14c0 11-9 20-20 20H50l-16 24 2-24h-2c-11 0-20-9-20-20V66z" fill="#fff" stroke="#c8d0dc" strokeWidth="2" />
        <path d="M70 26c0-12 10-22 22-22h58c12 0 22 10 22 22v30c0 12-10 22-22 22h-6l4 30-24-30H92c-12 0-22-10-22-22V26z" fill="#fff" stroke="#c8d0dc" strokeWidth="2" />
        <path d="M100 30h44M100 42h44M100 54h28M30 74h30M30 86h16" stroke="#c8d0dc" strokeWidth="2" strokeLinecap="round" />
      </svg>
      Start a new conversation
    </div>
  )
}

export function Messages({ conv, contact, now }) {
  const ref = useRef(null)
  const msgs = conv?.messages || []
  const typing = useTyping().has(contact?.id)
  useLayoutEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight }, [msgs.length, contact?.id, typing])
  if (!msgs.length) return <div className="ghl-msgs" ref={ref}><EmptyChat /></div>
  const today = now ? dayKey(now) : null
  let lastDay = null
  return (
    <div className="ghl-msgs" ref={ref}>
      {msgs.map((m, i) => {
        const d = dayKey(m.at)
        const chip = d !== lastDay ? (d === today ? 'Today' : fmtShort(m.at)) : null
        lastDay = d
        const out = m.dir === 'out'
        return (
          <div key={i} style={{ display: 'contents' }}>
            {chip && <div className="ghl-dchip"><Icon n="I16" size={14} color="#344054" />{chip}</div>}
            <div className={`ghl-mrow${out ? ' out' : ''}`}>
              {!out && <span style={{ position: 'relative' }}><Avatar contact={contact} size={32} font={11} /><span className="ghl-badge"><Icon n="I25" size={14} /></span></span>}
              <div className="ghl-mcol">
                <div className="ghl-bub">{m.body}</div>
                <div className="ghl-mt">{fmtTime(m.at)} <Icon n="I26" size={12} color="#667085" /></div>
              </div>
              {out && <span style={{ position: 'relative' }}><Avatar name={ME.name} text={ME.initials} size={32} font={11} /><span className="ghl-badge"><Icon n="I25" size={14} /></span></span>}
            </div>
          </div>
        )
      })}
      {typing && (
        <div className="ghl-mrow" aria-live="polite">
          <Avatar contact={contact} size={32} font={11} />
          <div className="ghl-mcol"><div className="ghl-bub ghl-typing" aria-label="typing"><i /><i /><i /></div></div>
        </div>
      )}
    </div>
  )
}

const CHANNELS = [{ value: 'sms', label: 'SMS' }, { value: 'email', label: 'Email' }]

export function Composer({ contactId, dispatch, state, contact }) {
  const [picker, setPicker] = useState(null) // 'snippet' | 'link'
  const [draft, setDraft] = useState('')
  const [enterSends, setEnterSends] = useState(true)
  const [channel, setChannel] = useState('sms')
  const [menu, setMenu] = useState(false)
  const ta = useRef(null)
  useEffect(() => { setDraft('') }, [contactId])
  useLayoutEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(140, Math.max(40, el.scrollHeight))}px`
  }, [draft])
  const send = () => {
    if (!contactId || !draft.trim()) return
    dispatch({ type: 'send_message', contact_id: contactId, body: draft })
    setDraft('')
  }
  return (
    <div className="ghl-comp-w">
      <div className="ghl-comp">
        <button type="button" className="ghl-comp-ch" aria-label="Channel" onClick={() => setMenu(v => !v)}>
          <Icon n={channel === 'sms' ? 'I17' : 'I22'} size={16} color="#155eef" /><Icon n="I10" size={12} />
          {menu && <Menu options={CHANNELS} value={channel} width={140} style={{ bottom: 44, left: -1 }} onClose={() => setMenu(false)} onPick={(v) => { setChannel(v); setMenu(false) }} />}
        </button>
        <textarea ref={ta} rows={1} value={draft} placeholder="Type a message" aria-label="Type a message"
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && enterSends) { e.preventDefault(); send() } }} />
        <div className="ghl-comp-r">
          <button type="button" className={`ent${enterSends ? ' on' : ''}`} title={enterSends ? 'Enter sends' : 'Enter adds a new line'} aria-pressed={enterSends} onClick={() => setEnterSends(v => !v)}><Icon n="I61" size={18} /></button>
          {state && <>
            <button type="button" className="ghl-comp-tool" aria-label="Insert snippet" title="Snippets" onClick={() => setPicker(p => (p === 'snippet' ? null : 'snippet'))}><Icon n="snippet" size={18} /></button>
            <button type="button" className="ghl-comp-tool" aria-label="Insert trigger link" title="Trigger Links" onClick={() => setPicker(p => (p === 'link' ? null : 'link'))}><Icon n="link" size={18} /></button>
          </>}
          <button type="button" className="ghl-copi" aria-label="Write with AI"><Icon n="I30" size={16} /></button>
          <button type="button" className="ghl-send" disabled={!draft.trim()} onClick={send} aria-label="Send">
            <span><Icon n="I31" size={16} /></span><span><Icon n="I10" size={12} /></span>
          </button>
        </div>
        {picker && <InsertPicker kind={picker} state={state} contact={contact} onClose={() => setPicker(null)}
          onPick={(text) => { setDraft(d => (d.trim() ? `${d.replace(/\s+$/, '')} ${text}` : text)); setPicker(null); ta.current?.focus() }} />}
      </div>
    </div>
  )
}
