// Practice CRM frame: a 1:1 copy of the white-labelled GHL app shell (build
// sheet sections 1, 3 and 4). 224px white sidebar (Roboto) with location
// switcher, Search ctrlK, nav, divider, Beta badge and pinned Settings; 93px
// header with page title, sub-tabs and the round action buttons. The agency
// logo and location are neutral placeholders.
import { useEffect } from 'react'
import { Icon, SidebarImg } from './icons'
import { ME } from './crmData'
import './ghl.css'

const img = (name) => () => <SidebarImg name={name} />
const cube = () => <span className="ghl-cube"><Icon n="I02" size={20} /></span>
export const NAV = [
  { key: 'ask_ai', label: 'Ask AI', icon: () => <Icon n="I39" size={20} color="#000" sw={1.8} /> },
  { key: 'dashboard', label: 'Dashboard', icon: img('icon_dashboard') },
  { key: 'conversations', label: 'Conversations', icon: img('icon_conversations') },
  { key: 'calendars', label: 'Calendars', icon: img('icon_calendar') },
  { key: 'contacts', label: 'Contacts', icon: img('icon_contacts') },
  { key: 'opportunities', label: 'Opportunities', icon: img('icon_opportunities') },
  { key: 'abc_agreements', label: 'ABC Agreements', icon: cube },
  { key: 'abc_event_attendances', label: 'ABC Event Attendances', icon: cube },
  { key: 'abc_recurring_services', label: 'ABC Recurring Services', icon: cube },
  { key: 'abc_sales', label: 'ABC Sales', icon: cube },
  { key: 'abc_pt_acquisitions', label: 'ABC PT Acquisitions', icon: cube },
  { key: 'abc_check_ins', label: 'ABC Check-Ins', icon: cube },
  { key: 'day_ones', label: 'Day Ones', icon: cube },
  { key: 'lead_touches', label: 'Lead Touches', icon: cube },
  { key: 'payments', label: 'Payments', icon: img('icon_payments') },
  { key: '-' },
  { key: 'ai_studio', label: 'AI Studio', icon: img('icon_ai_studio2'), beta: true },
  { key: 'ai_agents', label: 'AI Agents', icon: img('aiIcon') },
  { key: 'marketing', label: 'Marketing', icon: img('icon_emailmarketing') },
  { key: 'automation', label: 'Automation', icon: img('icon_automation') },
  { key: 'sites', label: 'Sites', icon: img('sites') },
  { key: 'memberships', label: 'Memberships', icon: img('memberships') },
  { key: 'media', label: 'Media Storage', icon: img('media') },
  { key: 'reputation', label: 'Reputation', icon: img('reputation') },
  { key: 'reporting', label: 'Reporting', icon: img('reporting') },
  { key: 'marketplace', label: 'App Marketplace', icon: img('marketplace') },
  { key: 'mobile', label: 'Mobile App', icon: img('mobile') },
]
export const SETTINGS = { key: 'settings', label: 'Settings', icon: img('icon_settings') }
export const navLabel = (key) => [...NAV, SETTINGS].find(n => n.key === key)?.label || ''

function NavItem({ item, on, onNav }) {
  return (
    <a href="#" id={`sb_${item.key}`} className={`ghl-navi${on ? ' on' : ''}`} onClick={(e) => { e.preventDefault(); onNav(item.key) }} aria-current={on ? 'page' : undefined}>
      {item.icon()}
      <span>{item.label}</span>
      {item.beta && <span className="ghl-beta">Beta</span>}
    </a>
  )
}

function Sidebar({ active, onNav, onSearch }) {
  return (
    <aside className="ghl-sb" id="sidebar-v2">
      <div className="ghl-logo" aria-label="Practice logo">PC</div>
      <button type="button" className="ghl-loc" id="location-switcher-sidbar-v2">
        <span className="ghl-loc-pin"><Icon n="I00" size={26} /></span>
        <span style={{ minWidth: 0, textAlign: 'left' }}>
          <span className="ghl-loc-name trunc" style={{ display: 'block' }}>Practice Club</span>
          <span className="ghl-loc-city" style={{ display: 'block' }}>Anytown, OR</span>
        </span>
        <span className="ghl-chev"><Icon n="chevUpDown" size={12} /></span>
      </button>
      <button type="button" className="ghl-sopen" id="globalSearchOpener" onClick={onSearch}>
        <Icon n="I01" size={16} color="#4b5563" />
        <span>Search</span>
        <kbd>ctrlK</kbd>
      </button>
      <button type="button" className="ghl-quick" id="quickActions" aria-label="Quick actions"><Icon n="bolt" size={12} /></button>
      <nav className="ghl-nav hl_nav-header">
        {NAV.map((item, i) => (item.key === '-'
          ? <p key={`d${i}`} className="ghl-nav-div" />
          : <NavItem key={item.key} item={item} on={active === item.key} onNav={onNav} />))}
      </nav>
      <div className="ghl-nav-settings hl_nav-settings"><NavItem item={SETTINGS} on={active === 'settings'} onNav={onNav} /></div>
      <button type="button" className="ghl-collapse" aria-label="Collapse sidebar"><Icon n="chevCircleLeft" size={16} /></button>
    </aside>
  )
}

function Header({ title, tabs, activeTab, onTab, whatsNew, short }) {
  return (
    <header className={`ghl-hd hl_header${short ? ' short' : ''}`}>
      {title && (
        <div className="ghl-tt">
          <div className="ghl-title topmenu-navtitle">{title}</div>
          {tabs && (
            <div className="ghl-tabs">
              {tabs.map(t => (
                <button key={t} type="button" className={`ghl-tab${t === activeTab ? ' on' : ''}`} onClick={() => onTab && onTab(t)}>{t}</button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="ghl-hr">
        {whatsNew && (
          <button type="button" className="ghl-wn">
            <Icon n="megaphone" size={16} color="#2970ff" />
            <span>What&apos;s new</span>
            <span className="ghl-wn-pill">Contact updates</span>
            <span className="ghl-wn-dot" />
          </button>
        )}
        <button type="button" className="ghl-portal" id="wcs-portal-handoff">Send to portal</button>
        <button type="button" className="ghl-rb" style={{ background: '#039855', marginLeft: 0 }} aria-label="Phone"><Icon n="I03" size={16} sw={2} /></button>
        <button type="button" className="ghl-rb" style={{ backgroundImage: 'linear-gradient(#6938ef, #27115f)' }} aria-label="Ask AI"><Icon n="I04" size={20} /></button>
        <button type="button" className="ghl-rb" style={{ background: '#45967f' }} aria-label="Changelog"><Icon n="megaphone" size={16} /></button>
        <button type="button" className="ghl-rb" style={{ background: '#ff6600' }} aria-label="Notifications"><Icon n="bell" size={16} /><span className="ghl-rb-dot" /></button>
        <button type="button" className="ghl-rb" style={{ background: '#188bf6' }} aria-label="Help"><Icon n="help" size={18} sw={2.4} /></button>
        <button type="button" className="ghl-rb ghl-me" aria-label="Your profile">{ME.initials}</button>
      </div>
    </header>
  )
}

export default function CrmShell({ active, onNav, onSearch, header = {}, barKey, overlay, children }) {
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); onSearch() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onSearch])
  return (
    <div className="ghl">
      <main className="ghl-main">{children}</main>
      <Header {...header} />
      <Sidebar active={active} onNav={onNav} onSearch={onSearch} />
      {barKey > 0 && <div key={barKey} className="ghl-lbar"><div className="ghl-lbar-fill" /></div>}
      {overlay}
    </div>
  )
}

// What an unbuilt nav item shows: the app's own empty-state look.
export function NotInPractice({ label }) {
  return (
    <div className="ghl-empty">
      <div className="ghl-empty-card">
        <div className="ghl-empty-ic"><Icon n="box" size={22} /></div>
        <b>{label}</b>
        Not part of practice yet. Try Dashboard, Conversations, Contacts, Calendars or Opportunities.
      </div>
    </div>
  )
}
