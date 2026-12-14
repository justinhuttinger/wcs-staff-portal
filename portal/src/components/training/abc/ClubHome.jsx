// Club Home: the page the front desk lands on. Today's check-ins (by hour),
// POS sales, membership numbers, members who need attention at the desk,
// today's classes and the latest sales. Everything is live from the practice
// world, so a check-in or sale made in practice shows here straight away.
// Layout is approximate (no recording of the real Club Home yet); it uses the
// same ABC widgets, type and colours as the copied screens.
import { useMemo, useState } from 'react'
import { clock, fullName, money } from './people'
import { Button } from './ui'
import { CLOSE_HOUR, OPEN_HOUR, TENDER_LABEL, clubHomeStats, hourLabel } from './clubHome'

const ALERT = {
  past_due: (m) => ({ text: `PAST DUE ${money(m.past_due)}`, color: '#FF0000' }),
  frozen: () => ({ text: 'FROZEN', color: '#0000FF' }),
  expired: () => ({ text: 'EXPIRED', color: '#75707D' }),
}

function Widget({ title, action, children, style, bodyStyle }) {
  return (
    <section className="abc-widget" style={style} aria-label={title}>
      <div className="abc-widget-head" style={{ justifyContent: 'space-between' }}>
        <span className="abc-widget-title">{title}</span>
        {action}
      </div>
      <div style={{ flex: 1, minHeight: 0, ...bodyStyle }}>{children}</div>
    </section>
  )
}

function Kpi({ label, value, sub, onClick }) {
  return (
    <section className="abc-widget abc-kpi" aria-label={label}>
      <div className="abc-kpi-label">{label}</div>
      <div className="abc-kpi-value">{onClick ? <a className="abc-link" style={{ textDecoration: 'none', color: 'inherit' }} onClick={onClick}>{value}</a> : value}</div>
      <div className="abc-kpi-sub">{sub}</div>
    </section>
  )
}

// One series (check-ins per hour), one ink, rounded tops on the baseline,
// recessive grid, a tooltip on hover. Hours still to come are left empty.
function HourChart({ hours, nowHour }) {
  const [hot, setHot] = useState(null)
  const W = 720
  const H = 220
  const pad = { l: 36, r: 8, t: 16, b: 28 }
  const max = Math.max(4, ...hours.map(h => h.count))
  const step = max <= 8 ? 2 : max <= 20 ? 5 : 10
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step)
  const slot = (W - pad.l - pad.r) / hours.length
  const bw = Math.min(26, slot - 6)
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / top)
  const bar = (x, v) => {
    const y0 = y(0)
    const y1 = y(v)
    const r = Math.min(4, (y0 - y1) / 2, bw / 2)
    return `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 + r} V${y0} Z`
  }
  return (
    <div style={{ position: 'relative', padding: '0 16px 12px' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Check-ins today by hour" style={{ display: 'block', overflow: 'visible' }}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#CECED9' : '#EEEEEE'} strokeWidth="1" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#75707D">{t}</text>
          </g>
        ))}
        {hours.map((h, i) => {
          const x = pad.l + i * slot + (slot - bw) / 2
          const future = h.hour > nowHour
          return (
            <g key={h.hour} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)}>
              <rect x={pad.l + i * slot} y={pad.t} width={slot} height={H - pad.t - pad.b} fill={hot === i ? '#F5F4F5' : 'transparent'} />
              {!future && h.count > 0 && <path d={bar(x, h.count)} fill={h.hour === nowHour ? '#75707D' : '#231F20'} />}
              {i % 2 === 0 && <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#75707D">{hourLabel(h.hour).replace(' ', '')}</text>}
            </g>
          )
        })}
      </svg>
      {hot != null && (() => {
        const h = hours[hot]
        const left = `${((pad.l + hot * slot + slot / 2) / W) * 100}%`
        const future = h.hour > nowHour
        return (
          <div className="abc-tip" style={{ left }}>
            <b>{hourLabel(h.hour)}</b>
            <span>{future ? 'Not yet' : `${h.count} check-in${h.count === 1 ? '' : 's'}${h.hour === nowHour ? ' so far' : ''}`}</span>
          </div>
        )
      })()}
    </div>
  )
}

// Classes on today's schedule (instructors invented, like the member page).
function classesToday(nowIso) {
  const list = [
    ['05:30 AM', 'Cycle 45', 'Tatum Fox', 'Studio B', 18, 24],
    ['06:00 AM', 'Sets and Reps', 'Darby Knox', 'Studio A', 14, 20],
    ['09:00 AM', 'Mobility Flow', 'Hazel Ortiz', 'Studio A', 9, 20],
    ['12:00 PM', 'Express HIIT', 'Juno Hale', 'Turf', 12, 16],
    ['05:30 PM', 'Cycle 45', 'Fallon Reid', 'Studio B', 22, 24],
    ['06:00 PM', 'Zumba', 'Lyla Grant', 'Studio A', 17, 30],
  ]
  const now = new Date(nowIso)
  const mins = (t) => { const [hm, ap] = t.split(' '); const [h, m] = hm.split(':').map(Number); return ((h % 12) + (ap === 'PM' ? 12 : 0)) * 60 + m }
  const nowMins = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(now)) * 60 + now.getMinutes()
  return list.map(([time, name, who, room, booked, cap]) => ({ time, name, who, room, booked, cap, done: mins(time) + 45 < nowMins }))
}

export default function ClubHome({ state, onOpenMember, onNav, onFind }) {
  const [now] = useState(() => new Date().toISOString())
  const s = useMemo(() => clubHomeStats(state, now), [state, now])
  const classes = useMemo(() => classesToday(now), [now])
  const date = new Date(now).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' })
  const th = { height: 30, background: '#F5F4F5', fontWeight: 700, display: 'grid', alignItems: 'center', padding: '0 8px' }
  const row = { display: 'grid', alignItems: 'center', padding: '0 8px', minHeight: 40, borderBottom: '1px solid #F0F0F0' }

  return (
    <div className="abc-scroll" style={{ position: 'absolute', inset: 0 }}>
      <div className="abc-home">
        <div className="abc-home-top">
          <div>
            <div className="abc-crumb">Club Home</div>
            <div style={{ color: '#75707D' }}>{date}</div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button kind="secondary" size="sm" onClick={onFind}>Find Member</Button>
            <Button kind="secondary" size="sm" onClick={() => onNav('checkin')}>Check In</Button>
            <Button kind="primary" size="sm" onClick={() => onNav('pos')}>Point Of Sale</Button>
          </div>
        </div>

        <div className="abc-kpis">
          <Kpi label="Check-Ins Today" value={s.checkins} sub={`${s.uniqueVisitors} members${s.peak.count ? ` · busiest ${hourLabel(s.peak.hour)}` : ''}`} />
          <Kpi label="POS Sales Today" value={money(s.salesTotal)} sub={`${s.sales.length} sale${s.sales.length === 1 ? '' : 's'}`} />
          <Kpi label="Active Members" value={s.activeMembers.toLocaleString('en-US')} sub={`${s.newMembers} joined this month`} />
          <Kpi label="Past Due" value={s.pastDueCount} sub={`${money(s.pastDueTotal)} owed`} />
        </div>

        <div className="abc-home-grid">
          <Widget title="Check-Ins by Hour" style={{ gridArea: 'chart' }}
            action={<span style={{ color: '#75707D', fontSize: 12 }}>{hourLabel(OPEN_HOUR)} to {hourLabel(CLOSE_HOUR)}</span>}>
            <HourChart hours={s.hours} nowHour={s.nowHour} />
          </Widget>

          <Widget title="Member Alerts" style={{ gridArea: 'alerts', height: 300 }} bodyStyle={{ display: 'flex', flexDirection: 'column', padding: '0 16px 16px' }}
            action={<span style={{ color: '#75707D', fontSize: 12 }}>{s.alerts.length} members</span>}>
            <div style={{ ...th, gridTemplateColumns: '1fr 150px', flex: 'none' }}><span>Member</span><span>Alert</span></div>
            <div className="abc-scroll" style={{ flex: 1, minHeight: 0 }}>
              {s.alerts.length === 0 && <div style={{ padding: 16, color: '#75707D' }}>No member alerts.</div>}
              {s.alerts.map(m => {
                const a = ALERT[m.status](m)
                return (
                  <div key={m.id} style={{ ...row, gridTemplateColumns: '1fr 150px' }}>
                    <a className="abc-link" style={{ fontWeight: 700 }} onClick={() => onOpenMember(m.id)}>{m.last_name}, {m.first_name}</a>
                    <span style={{ fontWeight: 700, color: a.color }}>{a.text}</span>
                  </div>
                )
              })}
            </div>
          </Widget>

          <Widget title="Recent Sales" style={{ gridArea: 'sales', height: 330 }} bodyStyle={{ display: 'flex', flexDirection: 'column', padding: '0 16px 16px' }}
            action={<a className="abc-link" onClick={() => onNav('pos')}>Point Of Sale</a>}>
            <div style={{ ...th, gridTemplateColumns: '90px 180px 1fr 120px 90px', flex: 'none' }}>
              <span>Time</span><span>Member</span><span>Items</span><span>Paid With</span><span style={{ textAlign: 'right' }}>Total</span>
            </div>
            <div className="abc-scroll" style={{ flex: 1, minHeight: 0 }}>
              {s.sales.length === 0 && <div style={{ padding: 16, color: '#75707D' }}>No sales yet today.</div>}
              {s.sales.map(x => (
                <div key={x.id} style={{ ...row, gridTemplateColumns: '90px 180px 1fr 120px 90px' }}>
                  <span>{clock(x.at)}</span>
                  {x.member
                    ? <a className="abc-link trunc" onClick={() => onOpenMember(x.member.id)}>{fullName(x.member)}</a>
                    : <span style={{ color: '#75707D' }}>Walk In</span>}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 8 }} title={x.items.join(', ')}>{x.items.join(', ')}</span>
                  <span>{TENDER_LABEL[x.tender] || x.tender}</span>
                  <span style={{ textAlign: 'right', fontWeight: 700 }}>{money(x.total)}</span>
                </div>
              ))}
            </div>
          </Widget>

          <Widget title="Today's Classes" style={{ gridArea: 'classes', height: 330 }} bodyStyle={{ display: 'flex', flexDirection: 'column', padding: '0 16px 16px' }}
            action={<a className="abc-link" onClick={() => onNav('calendar')}>Calendar</a>}>
            <div style={{ ...th, gridTemplateColumns: '84px 1fr 64px', flex: 'none' }}><span>Time</span><span>Class</span><span>Booked</span></div>
            <div className="abc-scroll" style={{ flex: 1, minHeight: 0 }}>
              {classes.map(c => (
                <div key={c.time + c.name} style={{ ...row, gridTemplateColumns: '84px 1fr 64px', opacity: c.done ? 0.5 : 1 }}>
                  <span>{c.time}</span>
                  <span><b>{c.name}</b><br /><span style={{ fontSize: 12 }}>{c.who} · {c.room}</span></span>
                  <span>{c.booked}/{c.cap}</span>
                </div>
              ))}
            </div>
          </Widget>
        </div>
      </div>
    </div>
  )
}
