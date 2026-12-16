import { Fragment, useEffect, useState } from 'react'
import Icon from '../shell/icons'
import UserMenu from '../UserMenu'
import InstanceSwitcher from '../InstanceSwitcher'
import InstancePicker from '../InstancePicker'
import { availableInstances } from '../../config/instances'
import MarketingNeeds from '../MarketingNeeds'
import ProjectsView from '../projects/ProjectsView'
import MarketingOverview from './MarketingOverview'
import GoogleAdsView from './GoogleAdsView'
import MarketingReporting from './MarketingReporting'
import BudgetView from './BudgetView'
import MarketingCalendar from './MarketingCalendar'
import CopyGenerator from './CopyGenerator'
import IdeasView from './ideas/IdeasView'
import MetaAdsManager from './MetaAdsManager'
import EmailMarketing from './EmailMarketing'
import SocialManager from './social/SocialManager'
import MarketingAdmin, { ADMIN_KEYS } from './MarketingAdmin'
import { REPORT_KEYS } from './MarketingReporting'
import { PageHeader, useHubMeta } from './ui'
import { logEvent } from '../../lib/audit'

// The Marketing instance: the same shell as the Operations portal (dark left
// menu, slim top bar) with only the marketing tools in it. App.jsx renders
// this in place of the whole ops shell when the instance is 'marketing'.
// Sections live in the hash (#m/<section>) so a reload stays put.

// subs show in the menu under their section; hidden keys are reachable by
// link (a tab inside the page) without a menu line of their own.
const SECTIONS = [
  { key: 'home', label: 'Overview', icon: 'home' },
  { key: 'ads', label: 'Ads Manager', icon: 'target', subs: [{ key: 'ads/meta', label: 'Meta' }, { key: 'ads/google', label: 'Google' }], hidden: ['ads/meta-build'] },
  // Reporting opens its own report sidebar, like Operations reporting.
  { key: 'reporting', label: 'Reporting', icon: 'reporting', hidden: REPORT_KEYS },
  { key: 'budget', label: 'Budget', icon: 'cash' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar' },
  { key: 'social', label: 'Social', icon: 'share' },
  { key: 'email', label: 'Email', icon: 'mail' },
  { key: 'ideas', label: 'Ideas', icon: 'bulb' },
  { key: 'copy', label: 'Copy Generator', icon: 'pen' },
  { key: 'projects', label: 'Projects', icon: 'clipboard' },
  { key: 'needs', label: 'Needs List', icon: 'camera' },
]
// Marketing Admin opens from the Admin button in the top bar, like ops Admin.
const ADMIN = { key: 'admin', label: 'Marketing Admin' }
const ALL_KEYS = [...SECTIONS.flatMap(s => [s.key, ...(s.subs || []).map(x => x.key), ...(s.hidden || [])]), ...ADMIN_KEYS]

function readSection() {
  const m = window.location.hash.match(/^#m\/([\w/-]+)/)
  return m && ALL_KEYS.includes(m[1]) ? m[1] : 'home'
}

export default function MarketingInstance({ user, onSwitchInstance, onSignOut, onProfile }) {
  const [section, setSection] = useState(readSection)
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('wcs-nav-collapsed') === '1' } catch { return false } })
  const [picking, setPicking] = useState(false)
  const meta = useHubMeta()

  useEffect(() => {
    const on = () => setSection(readSection())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  useEffect(() => { logEvent('view.marketing_instance_' + section.replace('/', '_')) }, [section])
  useEffect(() => {
    document.title = 'WCS Marketing'
    return () => { document.title = 'WCS Staff Portal' }
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('shell-collapsed', collapsed)
    try { localStorage.setItem('wcs-nav-collapsed', collapsed ? '1' : '0') } catch { /* private mode */ }
  }, [collapsed])

  const go = (key) => {
    const next = key === 'ads' ? 'ads/meta' : key === 'reporting' ? 'reporting/leads' : key
    history.replaceState(null, '', window.location.pathname + window.location.search + '#m/' + next)
    setSection(next)
    window.scrollTo(0, 0)
  }
  const top = section.split('/')[0]
  const current = top === 'admin' ? ADMIN : SECTIONS.find(s => s.key === top)
  const sub = current?.subs?.find(x => x.key === section)

  return (
    <div className="min-h-screen bg-bg flex flex-col relative has-shell">
      <aside className="shell-side" aria-label="Marketing navigation">
        <div className="shell-brand">
          <img src="/wcs-logo.png" alt="" />
          <span className="shell-brand__text">
            <span className="shell-brand__name">WCS Marketing</span>
            <span className="shell-brand__loc">All clubs</span>
          </span>
        </div>
        <nav className="shell-nav">
          {SECTIONS.map(s => (
            <Fragment key={s.key}>
              <button type="button" onClick={() => go(s.key)} title={s.label}
                aria-current={top === s.key ? 'page' : undefined}
                className={`shell-link${top === s.key && !s.subs?.some(x => x.key === section) ? ' is-active' : ''}`}>
                <Icon name={s.icon} size={19} />
                <span className="shell-link__label">{s.label}</span>
              </button>
              {s.subs && top === s.key && s.subs.map(x => (
                <button key={x.key} type="button" onClick={() => go(x.key)} title={x.label}
                  aria-current={section === x.key ? 'page' : undefined}
                  className={`shell-link shell-link--sub${section === x.key ? ' is-active' : ''}`}>
                  <span className="w-[17px] text-center text-xs" aria-hidden="true">•</span>
                  <span className="shell-link__label">{x.label}</span>
                </button>
              ))}
            </Fragment>
          ))}
        </nav>
        <button type="button" onClick={() => setCollapsed(c => !c)} className="shell-link shell-collapse"
          title={collapsed ? 'Expand menu' : 'Shrink menu'} aria-label={collapsed ? 'Expand menu' : 'Shrink menu'} aria-pressed={collapsed}>
          <Icon name="back" size={17} stroke={2} />
          <span className="shell-link__label">Shrink menu</span>
        </button>
      </aside>

      <header className="shell-top">
        <nav className="shell-crumbs" aria-label="You are here">
          <button type="button" onClick={() => go('home')}>Marketing</button>
          {top !== 'home' && <><span className="shell-crumbs__sep" aria-hidden="true">›</span>
            {sub ? <button type="button" onClick={() => go(current.key)}>{current.label}</button> : <span aria-current="page">{current?.label}</span>}</>}
          {sub && <><span className="shell-crumbs__sep" aria-hidden="true">›</span><span aria-current="page">{sub.label}</span></>}
        </nav>
        <div className="shell-top__right">
          <div className="hidden md:block"><InstanceSwitcher staff={user?.staff} current="marketing" onChange={onSwitchInstance} /></div>
          <button type="button" onClick={() => go('admin')} className="shell-btn" aria-current={top === 'admin' ? 'page' : undefined}>Admin</button>
          <UserMenu name={user?.staff?.display_name || user?.staff?.email} variant="press" onProfile={onProfile} onSignOut={onSignOut}
            onSwitchPortal={availableInstances(user?.staff).length > 1 ? () => setPicking(true) : undefined} />
          {picking && <InstancePicker staff={user?.staff} current="marketing" onClose={() => setPicking(false)}
            onPick={(k) => { setPicking(false); onSwitchInstance(k) }} onSignOut={onSignOut} />}
        </div>
      </header>

      <main className="relative z-10 flex-1 w-full max-w-[1500px] mx-auto px-6 py-6 pb-16">
        {section === 'home' && <MarketingOverview go={go} userName={user?.staff?.first_name || (user?.staff?.display_name || '').split(' ')[0]} />}
        {top === 'ads' && (
          <>
            <PageHeader title={section === 'ads/google' ? 'Google Ads' : 'Meta Ads'}
              sub={section === 'ads/google' ? 'Campaigns, ad groups, keywords and budgets' : 'Facebook and Instagram: results, edits and new campaigns in one place'} />
            {(section === 'ads/meta' || section === 'ads/meta-build') && <MetaAdsManager />}
            {section === 'ads/google' && <GoogleAdsView meta={meta} />}
          </>
        )}
        {top === 'reporting' && <MarketingReporting report={section.split('/')[1]} go={go} />}
        {section === 'budget' && <BudgetView go={go} />}
        {section === 'email' && <EmailMarketing go={go} />}
        {section === 'social' && <SocialManager />}
        {top === 'admin' && <MarketingAdmin section={section} go={go} />}
        {section === 'calendar' && <MarketingCalendar />}
        {section === 'ideas' && <IdeasView go={go} />}
        {section === 'copy' && <CopyGenerator />}
        {section === 'projects' && (user?.staff?.projects_member
          ? <div className="marketing-embed"><ProjectsView onBack={() => go('home')} /></div>
          : <PageHeader title="Projects" sub="Add yourself as a member in Admin → Projects to use the tracker here." />)}
        {section === 'needs' && (
          <>
            <PageHeader title="Needs List" sub="Photo, video, design and print requests, plus the to-dos behind them" />
            <MarketingNeeds />
          </>
        )}
      </main>
    </div>
  )
}
