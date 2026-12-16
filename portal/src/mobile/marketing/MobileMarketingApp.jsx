// The Marketing instance inside the mobile app (/mobile.html). MobileApp
// renders this in place of the ops app when the saved instance is
// 'marketing'. Same frame as ops on a phone: a scrolling page over a bottom
// tab bar (the WCS theme's own bar, or the classic one), routes in the hash.
//
// Tabs: Home, Ads (Meta campaigns as cards with on/off), Reports (the
// marketing reports, each with its date and club filters) and Calendar (an
// agenda). Budget, Email, Copy, Projects and the Needs list open the desktop
// screens inside a phone page.
import { Component, useCallback, useEffect, useMemo, useState } from 'react'
import { marketingHub, updateAdsManagerCampaign, updateAdsManagerAdset, updateAdsManagerAd } from '../../lib/api'
import GlobalProgressBar from '../../components/GlobalProgressBar'
import MobileHeader from '../components/MobileHeader'
import BrandTabBar from '../brand/BrandTabBar'
import { AccountMenu } from '../brand/BrandHome'
import { toolGlyph } from '../../lib/toolGlyphs'
import Icon from '../../components/shell/icons'
import MarketingReporting, { REPORT_GROUPS } from '../../components/marketing/MarketingReporting'
import BudgetView from '../../components/marketing/BudgetView'
import EmailMarketing from '../../components/marketing/EmailMarketing'
import SocialManager from '../../components/marketing/social/SocialManager'
import CopyGenerator from '../../components/marketing/CopyGenerator'
import ProjectsView from '../../components/projects/ProjectsView'
import MarketingNeeds from '../../components/MarketingNeeds'
import { StatusDot } from '../../components/marketing/MetaAdsManager'
import MetaBudgets from '../../components/marketing/meta/MetaBudgets'
import { rangeFor, fmtMoney, fmtNum, ymd } from '../../components/marketing/ui'

const TAB_ROUTES = ['home', 'ads', 'reports', 'calendar']
const PAGES = {
  budget: 'Budget',
  email: 'Email',
  social: 'Social',
  copy: 'Copy Generator',
  projects: 'Projects',
  needs: 'Needs List',
}

function activeTabOf(route) {
  const top = route.split('/')[0]
  if (TAB_ROUTES.includes(top)) return top
  return 'home'
}

// Desktop screens call go('reporting/x'), go('ads') and so on. Translate to
// this app's routes; Admin is desktop-only, so it lands on Home.
function toMobileRoute(key) {
  if (!key) return 'home'
  if (key === 'reporting') return 'reports'
  if (key.startsWith('reporting/')) return 'reports/' + key.slice('reporting/'.length)
  if (key.startsWith('ads')) return 'ads'
  if (key.startsWith('admin')) return 'home'
  return key
}

export default function MobileMarketingApp({ user, theme, onLogout }) {
  const [route, setRoute] = useState(() => window.location.hash.slice(1) || 'home')
  useEffect(() => {
    const on = () => setRoute(window.location.hash.slice(1) || 'home')
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  useEffect(() => {
    const prev = document.title
    document.title = 'WCS Marketing'
    return () => { document.title = prev }
  }, [])

  const navigate = useCallback((path) => {
    const next = toMobileRoute(path)
    window.location.hash = next
    setRoute(next)
  }, [])

  const tab = activeTabOf(route)
  const isReports = route.startsWith('reports')

  function view() {
    const [top, ...rest] = route.split('/')
    const sub = rest.join('/')
    if (top === 'home' || top === '') return <MarketingHome user={user} navigate={navigate} onLogout={onLogout} />
    if (top === 'ads') return <AdsView />
    if (top === 'reports') return sub ? <ReportPage report={sub} navigate={navigate} /> : <ReportsList navigate={navigate} />
    if (top === 'calendar') return <AgendaView navigate={navigate} />
    if (PAGES[top]) {
      return (
        <Page title={PAGES[top]} onBack={() => navigate('home')}>
          {top === 'budget' && <BudgetView go={navigate} />}
          {top === 'email' && <EmailMarketing go={navigate} />}
          {top === 'social' && <SocialManager compact />}
          {top === 'copy' && <CopyGenerator />}
          {top === 'projects' && (user?.staff?.projects_member
            ? <div className="marketing-embed"><ProjectsView onBack={() => navigate('home')} /></div>
            : <p className="text-sm text-text-muted">Add yourself as a member in Admin → Projects (on a computer) to use the tracker here.</p>)}
          {top === 'needs' && <MarketingNeeds />}
        </Page>
      )
    }
    return (
      <div className="pt-4 px-4">
        <MobileHeader title="Not found" onBack={() => navigate('home')} />
      </div>
    )
  }

  const tabs = [
    { key: 'home', label: 'Home' },
    { key: 'ads', label: 'Ads' },
    { key: 'reports', label: 'Reports' },
    { key: 'calendar', label: 'Calendar' },
  ]

  return (
    <div className="h-screen bg-bg text-text-primary relative flex flex-col overflow-hidden mm-app">
      <GlobalProgressBar />
      <div className={`b-main flex-1 overflow-y-auto relative z-10 pb-20 ${isReports ? 'rpt rpt--m' : ''}`}>
        <ScreenBoundary key={route}>{view()}</ScreenBoundary>
      </div>
      {theme === 'wcs' ? (
        <BrandTabBar tabs={tabs} activeTab={tab} onSelect={(key) => navigate(key)} />
      ) : (
        <nav className="mobile-tabbar fixed bottom-0 left-0 right-0 h-16 bg-surface border-t border-border flex items-center justify-around px-2 z-50" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
          {tabs.map(({ key, label }) => {
            const on = tab === key
            return (
              <button key={key} type="button" onClick={() => navigate(key)} aria-current={on ? 'page' : undefined}
                className={`mobile-tab${on ? ' is-active' : ''} flex flex-col items-center justify-center gap-0.5 flex-1 py-1 ${on ? 'text-wcs-red' : 'text-text-muted'}`}>
                <Icon name={{ home: 'home', ads: 'target', reports: 'reporting', calendar: 'calendar' }[key]} size={24} />
                <span className="text-xs font-medium">{label}</span>
              </button>
            )
          })}
        </nav>
      )}
    </div>
  )
}

// ---------- Shared bits ----------

// One screen that throws must not blank the whole app (tabs included).
// Keyed on the route by the caller, so moving away clears it.
class ScreenBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error) { console.warn('[marketing mobile] screen failed:', error?.message) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="pt-4 px-4">
        <div className="bg-surface border border-border rounded-2xl px-4 py-8 text-center">
          <p className="text-sm font-semibold text-text-primary">This screen didn't load.</p>
          <p className="text-xs text-text-muted mt-1">{String(this.state.error?.message || '')}</p>
        </div>
      </div>
    )
  }
}

function Page({ title, subtitle, onBack, children, right }) {
  return (
    <div className="pt-2">
      <div className="px-4"><MobileHeader title={title} subtitle={subtitle} onBack={onBack} rightAction={right} /></div>
      <div className="mm-embed px-3 pt-3 pb-6 overflow-x-auto">{children}</div>
    </div>
  )
}

function Card({ title, action, onAction, children }) {
  return (
    <section className="b-card">
      <div className="b-card__head">
        <h2 className="b-card__title">{title}</h2>
        {action && <button type="button" className="b-link" onClick={onAction}>{action}</button>}
      </div>
      {children}
    </section>
  )
}

function TileIcon({ label, icon }) {
  const g = toolGlyph(label)
  if (!g) return <span className="b-tile__icon"><Icon name={icon} size={22} /></span>
  return (
    <span className="b-tile__icon has-glyph">
      <svg viewBox="0 0 256 256" fill={g.c} aria-hidden="true">
        {g.p.map(([d, faint], i) => <path key={i} d={d} opacity={faint ? 0.2 : undefined} />)}
      </svg>
    </span>
  )
}

const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const fmtDate = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'No date')
const words = (s) => String(s || '').replace(/_/g, ' ')

function ListRow({ title, meta, color, flag }) {
  return (
    <li className="flex items-start gap-2.5 py-2.5 border-b border-border last:border-0">
      <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${flag ? 'bg-wcs-red' : color ? '' : 'bg-zinc-400'}`} style={color && !flag ? { background: color } : undefined} aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-text-primary truncate">{title}</span>
        <span className="block text-xs text-text-muted capitalize">{meta}</span>
      </span>
    </li>
  )
}

// ---------- Home ----------

const TOOLS = [
  { route: 'ads', label: 'Ads Manager', icon: 'target', desc: 'Meta campaigns, on and off' },
  { route: 'reports', label: 'Reports', icon: 'reporting', desc: 'Leads, spend, email' },
  { route: 'budget', label: 'Budget', icon: 'cash', desc: 'Plan, spend, log a payment' },
  { route: 'social', label: 'Social', icon: 'share', desc: 'Post, approve, assign' },
  { route: 'email', label: 'Email', icon: 'mail', desc: 'Write and send' },
  { route: 'copy', label: 'Copy', icon: 'pen', desc: 'Claude, in our voice' },
  { route: 'calendar', label: 'Calendar', icon: 'calendar', desc: 'Everything coming up' },
  { route: 'projects', label: 'Projects', icon: 'clipboard', desc: 'Tasks and boards' },
  { route: 'needs', label: 'Needs List', icon: 'camera', desc: 'Photo, video, design' },
]

function MarketingHome({ user, navigate, onLogout }) {
  const staff = user?.staff || {}
  const location = (staff.locations || []).find(l => l.is_primary)?.name || ''
  const first = (staff.first_name || staff.display_name || '').split(' ')[0]
  const weekday = new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })
  const [data, setData] = useState(null)
  const [leads, setLeads] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    marketingHub.overview().then(setData).catch(e => setError(e.message))
    marketingHub.overviewLeads().then(setLeads).catch(() => setLeads(false))
  }, [])

  const s = data?.spend
  const left = data ? data.budget - s.total : null
  const ch = Object.fromEntries((leads?.channels || []).map(c => [c.key, c]))
  const leadVal = (k) => (leads === null ? '…' : leads === false || !ch[k] ? '–' : fmtNum(ch[k].leads))
  const kpis = [
    { key: 'spent', label: 'Spent this month', value: data ? fmtMoney(s.total) : error ? '–' : '…', to: 'budget' },
    { key: 'meta', label: 'Meta leads', value: leadVal('meta'), to: 'reports/leads' },
    { key: 'website', label: 'Website leads', value: leadVal('website'), to: 'reports/website' },
    { key: 'walkin', label: 'Walk-in leads', value: leadVal('walkin'), to: 'reports/leads' },
    { key: 'vip', label: 'VIP passes', value: leads === null ? '…' : leads?.vip ? fmtNum(leads.vip.leads) : '–', to: 'reports/vip' },
    { key: 'webjoins', label: 'Web joins', value: leads === null ? '…' : leads?.webJoins ? fmtNum(leads.webJoins.web) : '–', to: 'reports/webjoins' },
  ]

  return (
    <div className="b-home">
      <header className="b-home__bar">
        <img className="b-home__logo" src="/wcs-logo.png" alt="West Coast Strength" />
        <AccountMenu staff={staff} location={location} onLogout={onLogout} current="marketing" />
      </header>

      <div className="b-home__head">
        <div>
          <p className="b-eyebrow">{weekday} · All clubs</p>
          <h1 className="b-display b-home__name">Welcome, {first || 'back'}</h1>
        </div>
      </div>

      <section className="b-kpis" aria-label="This month">
        {kpis.map(k => (
          <button key={k.key} type="button" className="b-kpi" onClick={() => navigate(k.to)}>
            <span className="b-kpi__v">{k.value}</span>
            <span className="b-kpi__l">{k.label}</span>
          </button>
        ))}
      </section>

      {error && <p className="text-xs text-wcs-red mb-3">{error}</p>}

      {data && (
        <Card title="Budget" action="Open" onAction={() => navigate('budget')}>
          <p className="text-sm text-text-primary">
            {data.budget
              ? <>{fmtMoney(s.total)} of {fmtMoney(data.budget)} spent · <span className={left < 0 ? 'text-wcs-red font-semibold' : ''}>{left < 0 ? `${fmtMoney(-left)} over` : `${fmtMoney(left)} left`}</span></>
              : <>{fmtMoney(s.total)} spent so far. No plan set for this month.</>}
          </p>
          {data.budget > 0 && (
            <div className="mt-2 h-2 rounded-full bg-bg overflow-hidden" aria-hidden="true">
              <div className={`h-full rounded-full ${left < 0 ? 'bg-wcs-red' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, (s.total / data.budget) * 100)}%` }} />
            </div>
          )}
          <p className="text-xs text-text-muted mt-2">Meta {data.connections.meta ? fmtMoney(s.meta) : 'not connected'} · Google {data.connections.google ? fmtMoney(s.google) : 'not connected'} · Other {fmtMoney(s.other)}</p>
        </Card>
      )}

      <Card title="Next two weeks" action="Calendar" onAction={() => navigate('calendar')}>
        {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
        {data && data.upcoming.length === 0 && <p className="text-sm text-text-muted">Nothing on the calendar.</p>}
        {data && data.upcoming.length > 0 && (
          <ul>{data.upcoming.slice(0, 6).map(e => <ListRow key={e.id + e.occurrence} title={e.done ? `✓ ${e.title}` : e.title} meta={`${fmtDay(e.starts_at)} · ${({ projects: 'Project task', tracker: 'Marketing tracker', needs: 'Request', social: 'Social post' })[e.source] || words(e.kind)}`} color={e.color} />)}</ul>
        )}
      </Card>

      <Card title="Open requests" action="Needs list" onAction={() => navigate('needs')}>
        {!data && !error && <p className="text-sm text-text-muted">Loading…</p>}
        {data && data.needs.length === 0 && <p className="text-sm text-text-muted">No open requests.</p>}
        {data && data.needs.length > 0 && (
          <ul>{data.needs.slice(0, 6).map(n => <ListRow key={n.id} title={n.title} meta={`${words(n.kind)} · due ${fmtDate(n.due_date)}`} flag={n.priority === 'high'} />)}</ul>
        )}
      </Card>

      <Card title="Tools">
        <div className="b-tiles">
          {TOOLS.map(t => (
            <button key={t.route} type="button" className="b-tile" onClick={() => navigate(t.route)}>
              <TileIcon label={t.label} icon={t.icon} />
              <span className="b-tile__label">{t.label}</span>
              <span className="b-tile__desc">{t.desc}</span>
            </button>
          ))}
        </div>
      </Card>
    </div>
  )
}

// ---------- Ads ----------

const AD_RANGES = [
  { key: 'today', label: 'Today' },
  { key: 'last_7', label: '7 days' },
  { key: 'last_30', label: '30 days' },
  { key: 'this_month', label: 'This month' },
]
const WRITE = { campaign: updateAdsManagerCampaign, adset: updateAdsManagerAdset, ad: updateAdsManagerAd }
const LEVEL_LABEL = { campaign: 'Campaigns', adset: 'Ad sets', ad: 'Ads' }

function Chips({ value, options, onChange }) {
  return (
    <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1" role="tablist">
      {options.map(o => (
        <button key={o.key} type="button" role="tab" aria-selected={value === o.key} onClick={() => onChange(o.key)}
          className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${value === o.key ? 'bg-text-primary text-surface border-text-primary' : 'bg-surface text-text-primary border-border'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Toggle({ on, disabled, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={`${label}: ${on ? 'on' : 'off'}`} disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onChange(!on) }}
      className={`relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-emerald-500' : 'bg-zinc-300'}`}>
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  )
}

function AdsView() {
  const [mode, setMode] = useState('campaigns')
  const [rangeKey, setRangeKey] = useState('last_7')
  const [path, setPath] = useState([]) // [{level, id, name}]
  const [showOff, setShowOff] = useState(false)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState('')
  const [reload, setReload] = useState(0)

  const level = path.length === 0 ? 'campaign' : path.length === 1 ? 'adset' : 'ad'
  const range = useMemo(() => rangeFor(rangeKey), [rangeKey])
  const campaign = path[0], adset = path[1]

  useEffect(() => {
    let live = true
    setError('')
    setData(d => (d && d.level === level ? { ...d, loading: true } : null))
    marketingHub.metaRows({ level, start: range.start, end: range.end, compare: '0', campaign_id: campaign?.id, adset_id: adset?.id })
      .then(d => { if (live) setData(d) })
      .catch(e => { if (live) { setError(e.message); setData(null) } })
    return () => { live = false }
  }, [level, range.start, range.end, campaign?.id, adset?.id, reload])

  const rows = useMemo(() => {
    const list = (data?.rows || []).filter(r => showOff || r.effective_status === 'ACTIVE' || r.status === 'ACTIVE' || (r.metrics?.spend || 0) > 0)
    return [...list].sort((a, b) => (b.metrics?.spend || 0) - (a.metrics?.spend || 0))
  }, [data, showOff])
  const hidden = (data?.rows?.length || 0) - rows.length
  const t = data?.totals

  async function setStatus(r, on) {
    setBusy(r.id); setNote('')
    try {
      await WRITE[level](r.id, { status: on ? 'ACTIVE' : 'PAUSED', cascade: false })
      setNote(`${r.name} turned ${on ? 'on' : 'off'}`)
      await marketingHub.metaRefresh().catch(() => {})
      setReload(x => x + 1)
    } catch (e) { setNote(e.message) } finally { setBusy(null) }
  }
  function open(r) {
    if (level === 'campaign') setPath([{ level: 'campaign', id: r.id, name: r.name }])
    else if (level === 'adset') setPath(p => [...p, { level: 'adset', id: r.id, name: r.name }])
  }

  return (
    <Page title={path.length ? path[path.length - 1].name : 'Meta ads'} subtitle={path.length ? LEVEL_LABEL[level] : 'Facebook & Instagram'}
      onBack={path.length ? () => setPath(p => p.slice(0, -1)) : undefined}>
      {path.length === 0 && (
        <div className="mb-2"><Chips value={mode} options={[{ key: 'campaigns', label: 'Campaigns' }, { key: 'budgets', label: 'Budgets' }]} onChange={setMode} /></div>
      )}
      <Chips value={rangeKey} options={AD_RANGES} onChange={setRangeKey} />
      {mode === 'budgets' && path.length === 0 ? (
        <div className="mt-3"><MetaBudgets range={range} rangeLabel={AD_RANGES.find(r => r.key === rangeKey)?.label.toLowerCase()} /></div>
      ) : (<>
      {t && (
        <div className="grid grid-cols-3 gap-2 my-3">
          {[['Spend', fmtMoney(t.spend, 2)], ['Leads', fmtNum(t.leads)], ['Cost / lead', t.cost_per_lead != null ? fmtMoney(t.cost_per_lead, 2) : '—']].map(([l, v]) => (
            <div key={l} className="bg-surface border border-border rounded-xl px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.6px] text-text-muted">{l}</p>
              <p className="text-base font-black text-text-primary tabular-nums">{v}</p>
            </div>
          ))}
        </div>
      )}
      {error && <p className="text-sm text-wcs-red my-3">{error}</p>}
      {note && <p className="text-xs text-text-muted my-2">{note}</p>}
      {!data && !error && <p className="text-sm text-text-muted my-3">Loading…</p>}
      {data && rows.length === 0 && <p className="text-sm text-text-muted my-3">Nothing running or spending in this range.</p>}
      <ul className="space-y-2">
        {rows.map(r => {
          const m = r.metrics || {}
          const budget = r.daily_budget ? `${fmtMoney(r.daily_budget)}/day` : r.lifetime_budget ? `${fmtMoney(r.lifetime_budget)} lifetime` : null
          const canOpen = level !== 'ad'
          return (
            <li key={r.id}>
              <div role={canOpen ? 'button' : undefined} tabIndex={canOpen ? 0 : undefined} onClick={canOpen ? () => open(r) : undefined}
                onKeyDown={canOpen ? (e) => { if (e.key === 'Enter') open(r) } : undefined}
                className={`bg-surface border border-border rounded-2xl p-3.5 ${canOpen ? 'active:border-text-muted' : ''}`}>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-text-primary leading-snug">{r.name}</p>
                    <p className="text-xs text-text-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <StatusDot s={r.effective_status} />{budget && <span>· {budget}</span>}
                    </p>
                  </div>
                  <Toggle on={r.status === 'ACTIVE'} disabled={busy === r.id || r.effective_status === 'ARCHIVED'} label={r.name} onChange={(on) => setStatus(r, on)} />
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3 text-xs">
                  <div><p className="text-text-muted">Spend</p><p className="font-bold text-text-primary tabular-nums">{fmtMoney(m.spend || 0, 2)}</p></div>
                  <div><p className="text-text-muted">Leads</p><p className="font-bold text-text-primary tabular-nums">{fmtNum(m.leads || 0)}</p></div>
                  <div><p className="text-text-muted">Cost / lead</p><p className="font-bold text-text-primary tabular-nums">{m.cost_per_lead != null ? fmtMoney(m.cost_per_lead, 2) : '—'}</p></div>
                </div>
                {canOpen && <p className="text-[11px] font-semibold text-wcs-red mt-2">{level === 'campaign' ? 'Ad sets' : 'Ads'} ›</p>}
              </div>
            </li>
          )
        })}
      </ul>
      {(hidden > 0 || showOff) && (
        <button type="button" className="mt-3 text-xs font-semibold text-text-muted underline" onClick={() => setShowOff(v => !v)}>
          {showOff ? 'Hide ones that are off with no spend' : `Show ${hidden} that are off with no spend`}
        </button>
      )}
      <p className="text-[11px] text-text-muted mt-4">Turning a campaign or ad set off stops everything inside it; turning it back on resumes them. Create and edit campaigns on a computer.</p>
      </>)}
    </Page>
  )
}

// ---------- Reports ----------

// Same look as the ops Reports tab: a search box and a two-column grid of
// tiles, each with an icon, a name and one line on what it shows.
const REPORT_TILE = {
  leads: { icon: 'users', desc: 'Meta, website, walk-in' },
  website: { icon: 'search', desc: 'Pages and campaigns' },
  vip: { icon: 'ticket', desc: 'Passes, redeemed, joined' },
  webjoins: { icon: 'star', desc: 'Joined online' },
  clarity: { icon: 'analytics', desc: 'Sessions, scroll, clicks' },
  spend: { icon: 'cash', desc: 'Spend and results' },
  budget: { icon: 'reporting', desc: 'Plan vs actual' },
  email: { icon: 'mail', desc: 'Opens, clicks, sends' },
  social: { icon: 'share', desc: 'Reach, views, posts' },
  meta: { icon: 'target', desc: 'Facebook & Instagram ads' },
  google: { icon: 'mega', desc: 'Business Profile & Analytics' },
}

function ReportsList({ navigate }) {
  const [search, setSearch] = useState('')
  const term = search.trim().toLowerCase()
  const groups = REPORT_GROUPS
    .map(g => ({ ...g, reports: g.reports.filter(r => !term || r.label.toLowerCase().includes(term) || (REPORT_TILE[r.key]?.desc || '').toLowerCase().includes(term)) }))
    .filter(g => g.reports.length)
  return (
    <div className="pt-2">
      <div className="px-4"><MobileHeader title="Reports" subtitle="Marketing" /></div>
      <div className="rhub px-4 pt-3 pb-6">
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search reports" aria-label="Search reports"
          className="rhub__search w-full px-3 py-2.5 rounded-xl text-base bg-surface border border-border text-text-primary placeholder:text-text-muted" />
        {groups.map(g => (
          <section key={g.title} className="rhub__sec mt-4">
            <h2 className="rhub__h text-[11px] font-bold uppercase tracking-[0.8px] text-text-muted mb-2">{g.title}</h2>
            <div className="grid grid-cols-2 gap-3">
              {g.reports.map(r => (
                <button key={r.key} type="button" onClick={() => navigate('reports/' + r.key)}
                  className="rpt-tile bg-surface rounded-2xl border border-border p-4 text-left active:scale-[0.97] transition-transform">
                  <div className="text-wcs-red mb-2"><Icon name={REPORT_TILE[r.key]?.icon || 'reporting'} size={28} /></div>
                  <p className="rpt-tile__l text-sm font-semibold text-text-primary">{r.label}</p>
                  {REPORT_TILE[r.key]?.desc && <p className="text-xs text-text-muted mt-0.5">{REPORT_TILE[r.key].desc}</p>}
                </button>
              ))}
            </div>
          </section>
        ))}
        {groups.length === 0 && <p className="px-1 py-6 text-sm text-text-muted">No report matches “{search.trim()}”.</p>}
      </div>
    </div>
  )
}

function ReportPage({ report, navigate }) {
  const label = REPORT_GROUPS.flatMap(g => g.reports).find(r => r.key === report)?.label || 'Report'
  return (
    <div className="pt-2">
      <div className="px-4"><MobileHeader title={label} onBack={() => navigate('reports')} /></div>
      <div className="mm-report px-4 pt-2 pb-6 overflow-x-auto">
        <MarketingReporting report={report} go={navigate} mobile />
      </div>
    </div>
  )
}

// ---------- Calendar (agenda) ----------

const AGENDA_RANGES = [
  { key: 14, label: 'Next 2 weeks' },
  { key: 30, label: 'Next 30 days' },
  { key: 90, label: 'Next 90 days' },
]

function AgendaView() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const from = ymd(new Date())
  const to = ymd(new Date(Date.now() + days * 86400000))
  useEffect(() => {
    setData(null); setError('')
    marketingHub.calendar({ from, to }).then(setData).catch(e => setError(e.message))
  }, [from, to])

  const groups = useMemo(() => {
    if (!data) return []
    const items = [
      ...(data.events || []).map(e => ({ ...e, key: 'e' + e.id + (e.occurrence || ''), day: e.occurrence || String(e.starts_at || '').slice(0, 10), src: 'event' })),
      ...(data.overlays || []).map(o => ({ ...o, key: o.source + o.id, day: String(o.starts_at || '').slice(0, 10), src: o.source })),
    ].filter(i => i.day && i.day >= from && i.day <= to)
    items.sort((a, b) => (a.day + (a.starts_at || '')).localeCompare(b.day + (b.starts_at || '')))
    const by = new Map()
    for (const i of items) { if (!by.has(i.day)) by.set(i.day, []); by.get(i.day).push(i) }
    return [...by.entries()]
  }, [data, from, to])

  const srcLabel = { event: null, needs: 'Request', projects: 'Project task', tracker: 'Tracker', google_ads: 'Google Ads' }
  const time = (i) => (i.all_day || !i.starts_at ? 'All day' : new Date(i.starts_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))

  return (
    <Page title="Calendar" subtitle="Marketing">
      <Chips value={days} options={AGENDA_RANGES} onChange={setDays} />
      {error && <p className="text-sm text-wcs-red my-3">{error}</p>}
      {!data && !error && <p className="text-sm text-text-muted my-3">Loading…</p>}
      {data && groups.length === 0 && <p className="text-sm text-text-muted my-3">Nothing on the calendar.</p>}
      <div className="space-y-3 mt-3">
        {groups.map(([day, items]) => (
          <section key={day} className="bg-surface border border-border rounded-2xl px-4 py-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.8px] text-text-muted pt-1.5">
              {day === from ? 'Today · ' : ''}{new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
            </p>
            <ul>
              {items.map(i => (
                <ListRow key={i.key} title={i.title}
                  meta={[time(i), srcLabel[i.src] || words(i.kind), words(i.status), (i.location_slugs || []).join(', ')].filter(Boolean).join(' · ')}
                  color={i.color} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="text-[11px] text-text-muted mt-4">Add and move items on a computer, in Marketing → Calendar.</p>
    </Page>
  )
}
