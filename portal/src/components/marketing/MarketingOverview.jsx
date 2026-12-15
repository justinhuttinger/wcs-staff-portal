import { useEffect, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { PageHeader, Stat, ErrorNote, PaceBar, cardCls, fmtMoney } from './ui'

const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const fmtDate = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'No date')

export default function MarketingOverview({ go, userName }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { marketingHub.overview().then(setData).catch(e => setError(e.message)) }, [])

  const s = data?.spend
  const monthLabel = data ? new Date(data.month + '-01T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : ''
  const left = data ? data.budget - s.total : null

  return (
    <div>
      <PageHeader title={`Hi ${userName || 'there'}`} sub={monthLabel ? `Marketing at a glance for ${monthLabel}` : 'Loading…'} />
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

          <div className="grid lg:grid-cols-3 gap-4">
            <Panel title="Next two weeks" action="Open calendar" onAction={() => go('calendar')}>
              {data.upcoming.length === 0 && <Empty>Nothing on the calendar.</Empty>}
              {data.upcoming.map(e => (
                <Row key={e.id + e.occurrence} title={e.title} meta={`${fmtDay(e.starts_at)} · ${e.kind.replace(/_/g, ' ')}`} color={e.color} />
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
              ['reporting', 'Reporting', 'Spend, results, pacing'],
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
function Row({ title, meta, color, flag }) {
  return (
    <div className="py-2 flex items-start gap-2">
      <span className="mt-1.5 w-2 h-2 rounded-full shrink-0" style={{ background: color || (flag ? '#C8102E' : '#a1a1aa') }} />
      <div className="min-w-0">
        <p className="text-sm text-text-primary truncate">{title}</p>
        <p className="text-xs text-text-muted capitalize">{meta}</p>
      </div>
    </div>
  )
}
const Empty = ({ children }) => <p className="text-xs text-text-muted py-2">{children}</p>
