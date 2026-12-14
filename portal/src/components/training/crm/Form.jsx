// Modal and form pieces shared by the practice Opportunities and Calendars
// screens (GHL's centred white dialog, grey labels, 40px inputs).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons'
import { Avatar, useOutside } from './ui'
import { fullName, searchContacts } from './crmData'

export function GModal({ title, onClose, children, foot, width = 560, left }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <>
      <div className="ghl-mask" onClick={onClose} />
      <div className="gx-mdl" role="dialog" aria-label={title} style={{ width }}>
        <div className="gx-mdl-h">
          <h3>{title}</h3>
          <button type="button" aria-label="Close" onClick={onClose}><Icon n="x" size={20} /></button>
        </div>
        <div className="gx-mdl-b">{children}</div>
        <div className="gx-mdl-f">
          <div className="l">{left}</div>
          <div className="r">{foot}</div>
        </div>
      </div>
    </>
  )
}

export function Field({ label, req, children, half }) {
  return (
    <label className={`gx-fld${half ? ' half' : ''}`}>
      <span className="gx-fld-l">{label}{req && <em> *</em>}</span>
      {children}
    </label>
  )
}

export const Select = ({ value, onChange, options, ...rest }) => (
  <span className="gx-selw">
    <select className="gx-in" value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {options.map(o => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
    </select>
    <Icon n="chevD" size={16} className="gx-selw-ic" />
  </span>
)

// "Search by name, email or phone" picker over the practice contacts.
export function ContactPicker({ contacts, value, onChange, placeholder = 'Search by name, email or phone', autoFocus }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useOutside(ref, () => setOpen(false), open)
  const picked = contacts.find(c => c.id === value)
  const hits = useMemo(() => searchContacts(contacts, q).slice(0, 8), [contacts, q])
  return (
    <div ref={ref} className="gx-cpick">
      {picked && !open ? (
        <button type="button" className="gx-in gx-cpick-v" onClick={() => { setOpen(true); setQ('') }}>
          <Avatar contact={picked} size={22} font={10} />
          <span className="trunc">{fullName(picked)}</span>
          <span className="sub trunc">{picked.email || picked.phone}</span>
        </button>
      ) : (
        <input className="gx-in" placeholder={placeholder} value={q} autoFocus={autoFocus}
          onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true) }} />
      )}
      {open && (
        <div className="gx-cpick-list" role="listbox">
          {hits.length === 0 && <div className="gx-cpick-none">No contacts found</div>}
          {hits.map(c => (
            <button key={c.id} type="button" role="option" className="gx-cpick-o" onClick={() => { onChange(c.id); setOpen(false) }}>
              <Avatar contact={c} size={28} font={11} />
              <span className="t">
                <b className="trunc">{fullName(c)}</b>
                <small className="trunc">{[c.email, c.phone].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
