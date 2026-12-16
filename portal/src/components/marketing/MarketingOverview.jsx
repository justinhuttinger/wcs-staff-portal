import { useEffect, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { Stat, ErrorNote, PaceBar, cardCls, fmtMoney, fmtNum } from './ui'
import { LeadTiles } from './LeadsReports'
import { CHANNEL_COLORS, Legend, TrendChart } from './charts'
import Icon from '../shell/icons'
import { greeting } from '../../lib/todayBoard'

function QuickBtn({ icon, label, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-border bg-surface text-sm font-semibold text-text-primary hover:border-wcs-red hover:text-wcs-red transition-colors">
      <Icon name={icon} size={18} />{label}
    </button>
  )
}

const SOURCE_LABEL = { projects: 'Project task', tracker: 'Marketing tracker', needs: 'Request', social: 'Social post' }
const SOURCE_COLOR = { projects: '#2563eb', tracker: '#7c3aed', needs: '#d97706', social: '#db2777' }
const relDay = (iso) => {
  const day = (d) => d.toLocaleDateString('en-CA')
  const d = new Date(iso); const now = new Date()
  if (day(d) <= day(now)) return 'Today'
  if (day(d) === day(new Date(now.getTime() + 86400000))) return 'Tomorrow'
  return fmtDay(iso)
}
const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const fmtDate = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'No date')

export default function MarketingOverview({ go, userName }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [leads, setLeads] = useState(null)
  const [leadsError, setLeadsError] = useState('')
  useEffect(() => { marketingHub.overview().then(setData).catch(e => setError(e.message)) }, [])
  useEffect(() => { marketingHub.overviewLeads().then(setLeads).catch(e => setLeadsError(e.message)) }, [])

  const s = data?.spend
  const monthLabel = data ? new Date(data.month + '-01T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : ''
  const left = data ? data.budget - s.total : null

  return (
    <div>
      <section className="home-hero mb-8">
        <div className="home-hero__text">
          <p className="home-eyebrow">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} · All clubs</p>
          <h1 className="home-title">Welcome, <em>{userName || 'back'}</em></h1>
          <p className="home-sub">
            {greeting()}{userName ? `, ${userName}` : ''}.{' '}
            {data ? (data.budget
              ? `${fmtMoney(s.total)} of ${fmtMoney(data.budget)} spent in ${monthLabel.split(' ')[0]}${left < 0 ? `, ${fmtMoney(-left)} over plan` : `, ${fmtMoney(left)} left`}.`
              : `${fmtMoney(s.total)} spent in ${monthLabel.split(' ')[0]} so far.`) : 'Loading this month…'}
          </p>
        </div>
        <div className="home-hero__actions">
          <div className="grid grid-cols-2 gap-2">
            <QuickBtn icon="cash" label="Log a payment" onClick={() => go('budget')} />
            <QuickBtn icon="mail" label="New email" onClick={() => go('email')} />
            <QuickBtn icon="target" label="Ads Manager" onClick={() => go('ads')} />
            <QuickBtn icon="reporting" label="Reports" onClick={() => go('reporting')} />
          </div>
        </div>
      </section>
      <ErrorNote error={error} />
      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <Stat label="Spent this month" value={fmtMoney(s.total)} sub={data.budget ? `of ${fmtMoney(data.budget)} planned` : 'No plan set'} />
            <Stat label="Meta ads" value={data.connections.meta ? fmtMoney(s.meta) : '—'} sub={data.connections.meta ? 'Facebook & Instagram' : 'Not connected'} />
            <Stat label="Google ads" value={data.connections.google ? fmtMoney(s.google) : '—'} sub={data.connections.google ? 'Search & PMax' : 'Not connected'} />
            <Stat label="Left to spend" value={data.budget ? fmtMoney(left) : '—'} tone={left != null && left < 0 ? 'bad' : undefined} sub={`Other spend ${fmtMoney(s.other)}`} />
          </div>
          {data.budget > 0 && <div className={`${cardCls} px-4 py-3 mb-4`}><PaceBar actual={s.total} budget={data.budget} /></div>}

          <LeadsBlock leads={leads} error={leadsError} go={go} />

          <div className="grid lg:grid-cols-3 gap-4">
            <Panel title="Next two weeks" action="Open calendar" onAction={() => go('calendar')}>
              {data.upcoming.length === 0 && <Empty>Nothing on the calendar.</Empty>}
              {data.upcoming.map(e => (
                <Row key={e.id + e.occurrence} title={e.title} done={e.done}
                  meta={`${relDay(e.starts_at)} · ${SOURCE_LABEL[e.source] || String(e.kind || '').replace(/_/g, ' ')}`}
                  color={e.color || SOURCE_COLOR[e.source]} />
              ))}
            </Panel>
            <Panel title="Open requests" action="Needs list" onAction={() => go('needs')}>
              {data.needs.length === 0 && <Empty>No open requests.</Empty>}
              {data.needs.map(n => <Row key={n.id} title={n.title} meta={`${n.kind.replace(/_/g, ' ')} · due ${fmtDate(n.due_date)}`} flag={n.priority === 'high'} />)}
            </Panel>
            <Panel title="Project tasks due" action="Projects" onAction={() => go('projects')}>
              {data.tasks.length === 0 && <Empty>No dated tasks open.</Empty>}
              {data.tasks.map(t => <Row key={t.id} title={t.title} meta={`due ${fmtDate(t.due_date)}`} flag={t.priority === 'urgent' || t.priority === 'high'} />)}
            </Panel>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
            {[
              ['ads', 'Ads Manager', 'Meta + Google control'],
              ['budget', 'Log a payment', 'Paid someone? Add it'],
              ['copy', 'Write copy', data.connections.ai ? 'Claude, in our voice' : 'Needs API key'],
              ['email', 'Email', 'Send through GoHighLevel'],
            ].map(([k, label, sub]) => (
              <button key={k} type="button" onClick={() => go(k)} className={`${cardCls} text-left px-4 py-3 hover:border-wcs-red transition-colors`}>
                <span className="block text-sm font-semibold text-text-primary">{label}</span>
                <span className="block text-xs text-text-muted">{sub}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

const LEAD_SERIES = [
  { key: 'meta', label: 'Meta', color: CHANNEL_COLORS.meta },
  { key: 'website', label: 'Website', color: CHANNEL_COLORS.website },
  { key: 'walkin', label: 'Walk-in', color: CHANNEL_COLORS.walkin },
]

// Leads this month by where they came from, against the same days last month.
function LeadsBlock({ leads, error, go }) {
  return (
    <div className="mb-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-bold text-text-primary">Leads this month{leads ? <span className="font-normal text-text-muted"> · {fmtNum(leads.total.leads)} so far, vs the same days last month</span> : null}</h3>
        <button type="button" onClick={() => go('reporting/leads')} className="text-xs font-semibold text-wcs-red hover:underline">Lead reports →</button>
      </div>
      <ErrorNote error={error} />
      {leads?.warnings?.map((w, i) => <p key={i} className="text-xs text-amber-700 mb-1">{w}</p>)}
      {!leads && !error && <p className="text-xs text-text-muted">Loading leads…</p>}
      {leads && (
        <div className="space-y-3">
          <LeadTiles channels={leads.channels} webJoins={leads.webJoins} vip={leads.vip} compact />
          <div className={`${cardCls} p-3`}>
            <TrendChart data={leads.daily} series={LEAD_SERIES} height={150} ariaLabel="Leads per day this month by channel" />
            <div className="mt-1"><Legend series={LEAD_SERIES} /></div>
          </div>
        </div>
      )}
    </div>
  )
}

function Panel({ title, action, onAction, children }) {
  return (
    <div className={`${cardCls} p-4`}>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-bold text-text-primary">{title}</h3>
        <button type="button" onClick={onAction} className="text-xs font-semibold text-wcs-red hover:underline">{action} →</button>
      </div>
      <div className="divide-y divide-border">{children}</div>
    </div>
  )
}
function Row({ title, meta, color, flag, done }) {
  return (
    <div className="py-2 flex items-start gap-2">
      {done
        ? <span className="mt-0.5 w-3.5 h-3.5 -ml-[3px] rounded-full shrink-0 bg-emerald-600 text-white text-[9px] leading-[14px] text-center" aria-label="Done">✓</span>
        : <span className="mt-1.5 w-2 h-2 rounded-full shrink-0" style={{ background: color || (flag ? '#C8102E' : '#a1a1aa') }} />}
      <div className="min-w-0">
        <p className={`text-sm truncate ${done ? 'text-text-muted line-through' : 'text-text-primary'}`}>{title}</p>
        <p className="text-xs text-text-muted capitalize">{meta}</p>
      </div>
    </div>
  )
}
const Empty = ({ children }) => <p className="text-xs text-text-muted py-2">{children}</p>
