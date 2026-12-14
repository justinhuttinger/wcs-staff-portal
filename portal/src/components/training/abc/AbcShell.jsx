// Practice Front Desk frame: a 1:1 copy of the ABC Ignite shell (vendor
// permits internal training copies). Black 64px header with the club logo
// slot + "<number><name>", the 42px tab nav, the page frame (the real app's
// iframe) and the 336px Club Check In panel on the right. Neutral logo only.
import { useState } from 'react'
import './abc.css'
import { ClubLogo, EmployeeAvatar, Glyph } from './icons'
import { CURRENT_EMPLOYEE } from './pos'

export const ABC_TABS = [
  { key: 'home', label: 'Club Home' },
  { key: 'checkin', label: 'Check In' },
  { key: 'members', label: 'Members' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'pos', label: 'Point Of Sale' },
  { key: 'reporting', label: 'Reporting', caret: true },
  { key: 'more', label: 'More' },
]

function HeaderIcon({ name, caret, label, menu }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="abc-hicon" title={label} aria-label={label} style={{ position: 'relative', cursor: menu ? 'pointer' : undefined }}
      onClick={() => menu && setOpen(o => !o)} onMouseLeave={() => setOpen(false)}>
      <Glyph name={name} />
      {caret && <span className="abc-caret" style={{ fontSize: 14, marginLeft: 8 }} />}
      {open && menu && (
        <div className="abc-ddmenu" style={{ top: '100%', color: '#242128' }}>
          {menu.map(([text, fn]) => <a key={text} className="abc-ddmenu-item" onClick={(e) => { e.stopPropagation(); setOpen(false); fn() }}>{text}</a>)}
        </div>
      )}
    </span>
  )
}

export default function AbcShell({ club, active, onNav, panel, children, overlay, onNewAgreement }) {
  return (
    <div className="abc">
      <header className="abc-header">
        <div className="abc-logo"><ClubLogo /></div>
        <div className="abc-club">{club?.number}{club?.name}</div>
        <div className="abc-header-right">
          <HeaderIcon name="lead" caret label="New Agreement" menu={onNewAgreement ? [['New Agreement', onNewAgreement]] : null} />
          <HeaderIcon name="time" label="Time clock" />
          <HeaderIcon name="settings" label="Settings" />
          <HeaderIcon name="help" caret label="Help" />
          <div className="abc-emp">
            <EmployeeAvatar />
            <span className="abc-emp-name">{CURRENT_EMPLOYEE}</span>
            <span className="abc-caret" style={{ fontSize: 14, marginLeft: 8 }} />
          </div>
        </div>
      </header>
      <nav className="abc-nav">
        <ul>
          {ABC_TABS.map(t => (
            <li key={t.key} className={t.key === active ? 'active' : ''}>
              <a role="tab" aria-selected={t.key === active} onClick={() => onNav && onNav(t.key)}>
                {t.label}{t.caret && <span className="abc-caret" />}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="abc-main">{children}</main>
      {panel}
      {overlay}
    </div>
  )
}

export function ComingSoon({ title }) {
  return (
    <div style={{ padding: '8px 39px' }}>
      <div className="abc-crumb" style={{ marginBottom: 8 }}>{title}</div>
      <div className="abc-card" style={{ padding: 24, color: '#75707D' }}>
        Not part of practice yet. Use Club Home, Check In, Members or Point Of Sale.
      </div>
    </div>
  )
}
