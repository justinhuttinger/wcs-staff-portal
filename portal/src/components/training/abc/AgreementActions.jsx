// The agreement button on a member's page, as in the walkthroughs:
// a prospect's Personal tab has "Convert" -> Convert to Primary Member, and a
// member's Agreement tab (current or former) has "Change Agreement" -> Rewrite,
// which sells them a new agreement in place of the old one. Both open New
// Agreement with the person's details filled in.
import { useState } from 'react'

export const isFormer = (m) => m.status === 'cancelled' || m.status === 'expired'

export default function AgreementActions({ member, tab, act }) {
  const [open, setOpen] = useState(false)
  let label = null
  let items = []
  if (tab === 'Personal' && member.status === 'prospect') { label = 'Convert'; items = [['Convert to Primary Member', 'convert']] }
  if (tab === 'Agreement' && member.status !== 'prospect') { label = 'Change Agreement'; items = [['Rewrite', 'rewrite']] }
  if (!label) return null
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '-8px 0 16px', position: 'relative' }} onMouseLeave={() => setOpen(false)}>
      <button type="button" className="abc-btn primary md" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {label} <span className="abc-caret" style={{ marginLeft: 6 }} />
      </button>
      {open && (
        <div className="abc-ddmenu" role="menu" style={{ top: '100%', right: 0, left: 'auto', minWidth: 220 }}>
          {items.map(([text, kind]) => <a key={kind} role="menuitem" className="abc-ddmenu-item" onClick={() => { setOpen(false); act(kind, member) }}>{text}</a>)}
        </div>
      )}
    </div>
  )
}
