// Practice CRM > Dashboard (build sheet section 5). Toolbar with the date range
// trigger, then widgets with invented numbers that change with the range.
// Charts grow in on load and again after Apply (ECharts' entry animation).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons'
import { Sk } from './ui'
import DateRangePicker, { labelFor } from './DateRangePicker'
import { presetRange, daysBetween } from './dateRange'
import { STAFF, TIMING, hash } from './crmData'

function useWidth(ref) {
  const [w, setW] = useState(800)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [ref])
  return w
}

// Invented, deterministic numbers for a range.
function numbersFor(sel) {
  const days = Math.max(1, daysBetween(sel.from, sel.to) + 1)
  const h = hash(`${sel.from}:${sel.to}`)
  const j = (n, spread) => n + (h % (spread * 2 + 1)) - spread
  const lead = Math.max(1, Math.round(days * 4.8 + (h % 9)))
  const tour = Math.round(lead * (0.48 + (h % 7) / 100))
  const trial = Math.round(tour * (0.84 + (h % 5) / 100))
  const won = Math.round(trial * (0.88 + (h % 4) / 100))
  return {
    funnel: [
      { name: 'New Lead', n: lead, value: lead * 33, color: '#53B1FD' },
      { name: 'Tour Booked', n: tour, value: tour * 17, color: '#22CCEE' },
      { name: 'Trial Started', n: trial, value: trial * 12, color: '#8098F9' },
      { name: 'Won', n: won, value: won * 8, color: '#A48AFB' },
    ],
    calls: STAFF.slice(0, 3).map((s, i) => ({ name: s, n: Math.max(0, Math.round([3.6, 0.17, 0.04][i] * days + (i === 0 ? j(0, 4) : 0))) })),
    dayOnes: Math.round(days * 1.1 + (h % 5)),
    outgoing: Math.round(days * 3.9 + (h % 11)),
    manual: { phone: h % 7, sms: (h >> 3) % 9 },
    staff: STAFF.map((s, i) => {
      const sold = Math.max(0, Math.round(days * [0.9, 0.6, 0.45, 0.3, 0.2][i] + ((h >> i) % 4)))
      const booked = Math.round(sold * 1.6 + ((h >> (i + 2)) % 5))
      const showed = Math.round(booked * 0.72)
      return { name: s, sold, pif: Math.round(sold * 0.2), monthly: sold - Math.round(sold * 0.2), booked, showed, noShow: booked - showed }
    }),
    sources: [['Website', 41 + (h % 9)], ['Facebook', 27 + (h % 5)], ['Walk-in', 14], ['Referral', 9 + (h % 4)], ['Google', 6]],
  }
}

const money = (v) => (v >= 1000 ? `$${(v / 1000).toFixed(v >= 10000 ? 1 : 2).replace(/\.?0+$/, '')}K` : `$${v}`)
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(2)}%` : '0.00%')

function Card({ title, sub, right, children, style, bodyStyle, loading }) {
  return (
    <section className="ghl-card" style={style}>
      <div className="ghl-card-h">
        <span className="ghl-grip"><Icon n="I73" size={[12, 20]} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 className="trunc">{title}</h3>
          {sub && <small>{sub}</small>}
        </div>
        {right}
      </div>
      <div className="ghl-card-b" style={bodyStyle}>
        {loading ? <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}><Sk w="60%" /><Sk w="90%" /><Sk w="40%" /><Sk w="75%" /></div> : children}
      </div>
    </section>
  )
}

function Funnel({ rows, animKey }) {
  const [tip, setTip] = useState(null)
  const max = Math.ceil(Math.max(...rows.map(r => r.n), 1) / 30) * 30
  const ticks = Array.from({ length: 6 }, (_, i) => Math.round((max / 5) * i))
  return (
    <div style={{ position: 'relative' }} onMouseLeave={() => setTip(null)}>
      <button type="button" className="ghl-sel" style={{ marginBottom: 18 }}>
        <span>Membership Pipeline</span><Icon n="I70" size={16} color="#475467" />
      </button>
      <div style={{ display: 'flex', gap: 40 }}>
        <div style={{ flex: 1, minWidth: 0, paddingLeft: 39 }}>
          <div style={{ position: 'relative', height: 26, marginBottom: 14, font: '400 12px/16px var(--inter)', color: '#667085' }}>
            {ticks.map((t, i) => <span key={t} style={{ position: 'absolute', left: `${(i / 5) * 100}%`, transform: 'translateX(-50%)' }}>{t}</span>)}
          </div>
          {rows.map((r, i) => (
            <div key={r.name} style={{ height: 90, marginBottom: 5, background: '#efefef', position: 'relative' }}>
              <div key={animKey} className="ghl-grow" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${(r.n / max) * 100}%`, background: r.color, borderRadius: '0 6px 6px 0', animationDelay: `${i * 60}ms` }}
                onMouseMove={(e) => { const b = e.currentTarget.parentElement.parentElement.getBoundingClientRect(); setTip({ x: e.clientX - b.left + 50, y: e.clientY - b.top + 50, r }) }} />
              <div style={{ position: 'absolute', left: 13, top: 30, font: '500 12px/18px var(--inter)', color: '#101828', pointerEvents: 'none' }}>{r.name}<br />{money(r.value)}</div>
            </div>
          ))}
        </div>
        {[['Cumulative', (r) => pct(r.n, rows[0].n)], ['Next step\nconversion', (r, i) => pct(r.n, i ? rows[i - 1].n : r.n)]].map(([h, f], ci) => (
          <div key={h} style={{ width: 66, flexShrink: 0, marginRight: ci ? 16 : 0 }}>
            <div style={{ height: 40, font: '500 12px/12px var(--inter)', color: '#101828', textAlign: 'center', whiteSpace: 'pre-line', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 6 }}>{h}</div>
            {rows.map((r, i) => (
              <div key={r.name} style={{ height: i === 0 ? 46 : 53, marginTop: i === 0 ? 0 : -7, display: 'grid', placeItems: 'center', background: '#eaecf0', font: '500 12px/16px var(--inter)', color: '#101828',
                clipPath: i === 0 ? 'polygon(0 0, 50% 12%, 100% 0, 100% 85%, 50% 100%, 0 85%)' : 'polygon(0 0, 50% 13%, 100% 0, 100% 87%, 50% 100%, 0 87%)' }}>
                {f(r, i)}
              </div>
            ))}
          </div>
        ))}
      </div>
      {tip && <div className="ghl-chart-tip" style={{ left: tip.x, top: tip.y }}><i style={{ background: tip.r.color }} />{tip.r.name}<br /><span style={{ marginLeft: 16 }}>{money(tip.r.value)}: {tip.r.n}</span></div>}
    </div>
  )
}

function BarChart({ rows, animKey }) {
  const ref = useRef(null)
  const w = useWidth(ref)
  const [tip, setTip] = useState(null)
  const H = 540
  const left = 95; const right = 35; const top = 36; const bottom = 120
  const max = Math.max(20, Math.ceil(Math.max(...rows.map(r => r.n), 1) / 20) * 20)
  const steps = max / 20
  const pw = Math.max(50, w - left - right)
  const ph = H - top - bottom
  const bw = Math.min(40, pw / rows.length / 2)
  return (
    <div ref={ref} style={{ position: 'relative', height: H }} onMouseLeave={() => setTip(null)}>
      <svg width={w} height={H} style={{ display: 'block', font: '12px var(--inter)' }}>
        {Array.from({ length: steps + 1 }, (_, i) => {
          const y = top + ph - (ph / steps) * i
          return (
            <g key={i}>
              <line x1={left} x2={left + pw} y1={y} y2={y} stroke={i ? '#E0E6F1' : '#6E7079'} />
              <text x={left - 8} y={y + 4} textAnchor="end" fill="#6E7079">{i * 20}</text>
            </g>
          )
        })}
        <text transform={`translate(${left - 56} ${top + ph / 2}) rotate(-90)`} textAnchor="middle" fill="#6E7079">Total Call</text>
        {rows.map((r, i) => {
          const cx = left + (pw / rows.length) * (i + 0.5)
          const h = (r.n / max) * ph
          return (
            <g key={r.name}>
              <line x1={left + (pw / rows.length) * (i + 1)} x2={left + (pw / rows.length) * (i + 1)} y1={top + ph} y2={top + ph + 5} stroke="#6E7079" />
              <rect key={animKey} className="ghl-growy" x={cx - bw / 2} y={top + ph - h} width={bw} height={Math.max(h, 0.5)} rx="4" fill="#53B1FD"
                onMouseMove={(e) => { const b = ref.current.getBoundingClientRect(); setTip({ x: e.clientX - b.left + 12, y: e.clientY - b.top + 12, r }) }} />
              <text transform={`translate(${cx + 4} ${top + ph + 16}) rotate(-45)`} textAnchor="end" fill="#6E7079">{r.name.length > 12 ? `${r.name.slice(0, 11)}...` : r.name}</text>
            </g>
          )
        })}
        <line x1={left} x2={left} y1={top} y2={top + ph} stroke="transparent" />
      </svg>
      {tip && <div className="ghl-chart-tip" style={{ left: tip.x, top: tip.y }}>{tip.r.name}<br /><i style={{ background: '#53B1FD' }} />Total Call <b style={{ marginLeft: 16, color: '#464646' }}>{tip.r.n}</b></div>}
    </div>
  )
}

function Donut({ rows, animKey }) {
  const total = rows.reduce((s, r) => s + r[1], 0)
  const colors = ['#53B1FD', '#22CCEE', '#8098F9', '#A48AFB', '#FDB022']
  let acc = 0
  const R = 90; const C = 2 * Math.PI * R
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 32, height: '100%' }}>
      <svg width="240" height="240" viewBox="0 0 240 240" key={animKey}>
        {rows.map((r, i) => {
          const len = (r[1] / total) * C
          const el = <circle key={r[0]} cx="120" cy="120" r={R} fill="none" stroke={colors[i]} strokeWidth="36" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 120 120)" />
          acc += len
          return el
        })}
        <text x="120" y="116" textAnchor="middle" style={{ font: '600 24px var(--inter)' }} fill="#101828">{total}</text>
        <text x="120" y="136" textAnchor="middle" style={{ font: '400 12px var(--inter)' }} fill="#667085">Contacts</text>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, font: '400 13px/18px var(--inter)', color: '#344054' }}>
        {rows.map((r, i) => <span key={r[0]} style={{ display: 'flex', alignItems: 'center', gap: 8 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: colors[i] }} />{r[0]} <b style={{ marginLeft: 'auto', paddingLeft: 24 }}>{r[1]}</b></span>)}
      </div>
    </div>
  )
}

export default function Dashboard({ state }) {
  const today = useMemo(() => (state.now ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(state.now)) : new Date().toISOString().slice(0, 10)), [state.now])
  const [applied, setApplied] = useState(() => ({ preset: 'last_month', compare: 'No comparison', ...presetRange('last_month', today) }))
  const [label, setLabel] = useState(null) // draft label while the popover is open
  const [open, setOpen] = useState(null) // popover position
  const [loadKey, setLoadKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const trigger = useRef(null)
  useEffect(() => {
    setLoading(true)
    const t = setTimeout(() => setLoading(false), loadKey ? 500 : TIMING.dashboard)
    return () => clearTimeout(t)
  }, [loadKey])

  const nums = useMemo(() => numbersFor(applied), [applied])
  const unread = (state.conversations || []).filter(c => c.unread).length
  const animKey = `${applied.from}:${applied.to}:${loadKey}`

  const openPicker = () => {
    if (open) { setOpen(null); setLabel(null); return }
    const b = trigger.current.getBoundingClientRect()
    const host = trigger.current.closest('.ghl-main').getBoundingClientRect()
    const left = Math.max(8, Math.min(host.width - 879 - 24, b.left - host.left + b.width / 2 - 454))
    setOpen({ left, top: b.bottom - host.top + 2 })
  }

  const rightSel = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, paddingTop: 4 }}>
      <Icon n="I39" size={16} color="#155eef" />
      <span style={{ position: 'relative' }}><Icon n="I74" size={16} color="#607179" /><i style={{ position: 'absolute', right: -3, top: -3, width: 6, height: 6, borderRadius: '50%', background: '#155eef' }} /></span>
    </div>
  )

  return (
    <>
      <div className="ghl-dash" style={{ top: 50 }}>
        <div className="ghl-dash-in" style={{ paddingTop: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 36 }}>
            <div className="ghl-split">
              <button type="button" className="ghl-btn" style={{ width: 125, justifyContent: 'space-between' }}>Dashboard <Icon n="I10" size={16} /></button>
              <button type="button" className="ghl-btn" style={{ width: 84.8 }}><Icon n="I11" size={16} /> New</button>
            </div>
            <span style={{ flex: 1 }} />
            <button type="button" className="ghl-btn icon" aria-label="Refresh" onClick={() => setLoadKey(k => k + 1)}><Icon n="I71" size={20} /></button>
            <button type="button" className="ghl-btn icon" aria-label="Notes"><Icon n="I37" size={20} /></button>
            <button type="button" ref={trigger} className={`ghl-btn${open ? ' focus' : ''}`} style={{ minWidth: 155.2 }} onClick={openPicker} aria-expanded={!!open}>
              <Icon n="I16" size={16} color="#344054" /> {label || labelFor(applied)} <Icon n="I10" size={16} />
            </button>
            <button type="button" className="ghl-btn">Dashboard summary <Icon n="I39" size={16} /></button>
            <button type="button" className="ghl-btn" style={{ fontWeight: 500 }}><Icon n="I72" size={20} color="#475467" /> Edit dashboard</button>
            <button type="button" className="ghl-btn icon" aria-label="Share"><Icon n="I31" size={20} /></button>
            <button type="button" className="ghl-btn icon" aria-label="More"><Icon n="I26" size={20} /></button>
          </div>
          <div className="ghl-qf">Quick filters <i /></div>

          <div className="ghl-grid">
            <Card title="Funnel" sub="(Status change)" right={rightSel} style={{ height: 632 }} loading={loading}>
              <Funnel rows={nums.funnel} animKey={animKey} />
            </Card>
            <Card title="Total Calls Placed by Call Attendee" style={{ height: 632 }} bodyStyle={{ padding: 0 }} loading={loading}>
              <BarChart rows={nums.calls} animKey={animKey} />
            </Card>
          </div>
          <div className="ghl-grid4" style={{ marginTop: 16 }}>
            {[['Day One Booked', nums.dayOnes, 'Appointments booked'], ['Outgoing Calls', nums.outgoing, 'Calls placed'], ['Total Unread Messages', unread, 'Conversations']].map(([t, v, cap]) => (
              <Card key={t} title={t} style={{ height: 308 }} loading={loading}>
                <div className="ghl-big"><div><b>{v}</b><span>{cap}</span></div></div>
              </Card>
            ))}
            <Card title="Manual Actions" style={{ height: 308 }} loading={loading}>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <button type="button" className="ghl-sel"><span>All</span><Icon n="I70" size={16} color="#475467" /></button>
                <button type="button" className="ghl-sel"><span>All users</span><Icon n="I70" size={16} color="#475467" /></button>
              </div>
              <div className="ghl-ma-row"><span>Phone</span><b>{nums.manual.phone}</b></div>
              <div className="ghl-ma-row"><span>SMS</span><b>{nums.manual.sms}</b></div>
              <div className="ghl-ma-row"><span>Total pending</span><b>{nums.manual.phone + nums.manual.sms}</b></div>
              <button type="button" className="ghl-link" style={{ marginTop: 12 }}>Go to manual actions</button>
            </Card>
          </div>
          <Card title="Membership Sale KPI Breakdown" style={{ marginTop: 16, height: 740 }} loading={loading}>
            <table className="ghl-tbl">
              <thead><tr><th>Sales person</th><th>Memberships sold</th><th>PIF</th><th>Monthly</th><th>Day Ones booked</th><th>Close rate</th></tr></thead>
              <tbody>
                {nums.staff.map(s => <tr key={s.name}><td>{s.name}</td><td>{s.sold}</td><td>{s.pif}</td><td>{s.monthly}</td><td>{s.booked}</td><td>{pct(s.sold, s.booked || 1)}</td></tr>)}
              </tbody>
            </table>
          </Card>
          <Card title="Day One Tracking" style={{ marginTop: 16, height: 740 }} loading={loading}>
            <table className="ghl-tbl">
              <thead><tr><th>Trainer</th><th>Booked</th><th>Showed</th><th>No show</th><th>Show rate</th></tr></thead>
              <tbody>
                {nums.staff.map(s => <tr key={s.name}><td>{s.name}</td><td>{s.booked}</td><td>{s.showed}</td><td>{s.noShow}</td><td>{pct(s.showed, s.booked || 1)}</td></tr>)}
              </tbody>
            </table>
          </Card>
          <div style={{ display: 'grid', gridTemplateColumns: '684fr 964fr', gap: 16, marginTop: 16 }}>
            <Card title="Contacts by source" style={{ height: 416 }} loading={loading}><Donut rows={nums.sources} animKey={animKey} /></Card>
            <Card title="Tasks" style={{ height: 416 }} loading={loading}>
              <div className="ghl-pempty" style={{ paddingTop: 80 }}>
                <div className="ic"><Icon n="I35" size={22} /></div>
                <b>No tasks due</b><span>Tasks assigned to you will appear here.</span>
              </div>
            </Card>
          </div>
        </div>
      </div>
      {open && (
        <DateRangePicker value={applied} today={today} style={{ left: open.left, top: open.top }}
          onDraft={(d) => setLabel(labelFor(d))}
          onCancel={() => { setOpen(null); setLabel(null) }}
          onApply={(d) => { setApplied(d); setOpen(null); setLabel(null); setLoadKey(k => k + 1) }} />
      )}
    </>
  )
}
