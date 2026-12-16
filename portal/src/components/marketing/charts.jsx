// Charts for the Marketing instance. Plain SVG, no library.
//
// Colours come from the Analytics palette (components/analytics/chartPalette),
// in fixed order, so "Meta" is the same blue on every marketing screen. The
// green slot is under 3:1 against white, so every chart here prints its values
// in the tooltip/legend and sits next to a table.
import { useMemo, useRef, useState } from 'react'
import { PALETTE, OTHER_COLOR } from '../analytics/chartPalette'

export const CHANNEL_COLORS = { meta: PALETTE[0], website: PALETTE[1], walkin: PALETTE[2], vip: PALETTE[3], other: OTHER_COLOR }
export const SERIES_COLORS = PALETTE

// Percent change chip. goodWhenUp=false for costs (a falling CPL is good).
export function Delta({ value, goodWhenUp = true, className = '' }) {
  if (value == null || !Number.isFinite(value)) return <span className={`text-[11px] text-text-muted ${className}`}>—</span>
  const up = value > 0
  const good = value === 0 ? null : (up === goodWhenUp)
  const cls = good == null ? 'text-text-muted' : good ? 'text-emerald-700' : 'text-wcs-red'
  return (
    <span className={`text-[11px] font-semibold tabular-nums ${cls} ${className}`} title="vs. the period before">
      {up ? '▲' : value < 0 ? '▼' : ''} {Math.abs(Math.round(value * 100))}%
    </span>
  )
}

export function Legend({ series }) {
  return (
    <div className="flex items-center gap-3 flex-wrap text-[11px] text-text-muted">
      {series.map(s => (
        <span key={s.key} className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-[3px] rounded-full" style={{ background: s.color }} aria-hidden="true" />
          <span className="text-text-primary">{s.label}</span>
          {s.total != null && <span className="tabular-nums">{s.total}</span>}
        </span>
      ))}
    </div>
  )
}

const shortDay = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

// Multi-line daily trend with a crosshair + tooltip. data: [{ day, [key]: n }],
// series: [{ key, label, color }]. format: value formatter for the axis/tooltip.
export function TrendChart({ data, series, height = 180, width = 800, format = (n) => Math.round(n).toLocaleString(), ariaLabel }) {
  const ref = useRef(null)
  const [hover, setHover] = useState(null)
  const W = width, H = height, pad = { l: 44, r: 12, t: 10, b: 22 }
  const max = useMemo(() => {
    let m = 0
    for (const d of data) for (const s of series) m = Math.max(m, Number(d[s.key]) || 0)
    return niceMax(m)
  }, [data, series])
  if (!data.length) return <p className="text-xs text-text-muted py-6 text-center">No data in this range.</p>
  const x = (i) => pad.l + (data.length === 1 ? (W - pad.l - pad.r) / 2 : (i / (data.length - 1)) * (W - pad.l - pad.r))
  const y = (v) => pad.t + (1 - (Number(v) || 0) / (max || 1)) * (H - pad.t - pad.b)
  const ticks = [0, 0.5, 1].map(f => f * max)
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(3, Math.floor(width / 100))))

  function onMove(e) {
    const r = ref.current.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (data.length - 1))
    setHover(Math.max(0, Math.min(data.length - 1, i)))
  }
  const hd = hover != null ? data[hover] : null

  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={ariaLabel || 'Trend chart'}
        onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="currentColor" className="text-border" strokeWidth="1" />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" className="fill-text-muted" fontSize="10">{format(t)}</text>
          </g>
        ))}
        {data.map((d, i) => ((i % labelEvery === 0 && data.length - 1 - i >= labelEvery / 2) || i === data.length - 1) && (
          <text key={d.day} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} className="fill-text-muted" fontSize="10">{shortDay(d.day)}</text>
        ))}
        {series.map(s => (
          <polyline key={s.key} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
            points={data.map((d, i) => `${x(i)},${y(d[s.key])}`).join(' ')} />
        ))}
        {hd && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="currentColor" className="text-text-muted" strokeWidth="1" strokeDasharray="3 3" />
            {series.map(s => <circle key={s.key} cx={x(hover)} cy={y(hd[s.key])} r="4" fill={s.color} stroke="white" strokeWidth="2" />)}
          </g>
        )}
      </svg>
      {hd && (
        <div className="absolute top-1 pointer-events-none bg-surface border border-border rounded-lg shadow-lg px-3 py-2 text-xs z-10"
          style={{ left: `${Math.min(75, Math.max(2, (x(hover) / W) * 100 - 8))}%` }}>
          <p className="font-semibold text-text-primary mb-1">{shortDay(hd.day)}</p>
          {series.map(s => (
            <p key={s.key} className="flex items-center gap-2 text-text-muted">
              <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: s.color }} aria-hidden="true" />
              <span className="text-text-primary">{s.label}</span>
              <span className="ml-auto tabular-nums font-semibold text-text-primary">{format(Number(hd[s.key]) || 0)}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

function niceMax(m) {
  if (m <= 0) return 1
  const p = Math.pow(10, Math.floor(Math.log10(m)))
  const n = m / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

// Horizontal share bar: one row's parts as a 100% bar with 2px gaps.
export function ShareBar({ parts }) {
  const total = parts.reduce((a, p) => a + (p.value || 0), 0)
  if (!total) return <div className="h-2.5 rounded-full bg-bg" />
  return (
    <div className="flex h-2.5 gap-[2px] rounded-full overflow-hidden" role="img"
      aria-label={parts.map(p => `${p.label} ${p.value}`).join(', ')}>
      {parts.filter(p => p.value > 0).map(p => (
        <div key={p.label} title={`${p.label}: ${p.value} (${Math.round(p.value / total * 100)}%)`} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
      ))}
    </div>
  )
}

// ---------- Donut (share of a whole) ----------
// parts: [{ key, label, value, color }] in a STABLE order (the caller's
// category order, not by size), so a category keeps its colour month to month.
// Slices are separated by a 2px surface gap; the legend beside it prints every
// value and share, so colour is never the only way to tell slices apart.
export function DonutChart({ parts, format = (n) => Math.round(n).toLocaleString(), centerLabel = 'Total', size = 180 }) {
  const [hover, setHover] = useState(null)
  const total = parts.reduce((t, p) => t + Math.max(0, p.value || 0), 0)
  if (!total) return <p className="text-xs text-text-muted py-6 text-center">Nothing spent yet.</p>
  const R = size / 2, r = R * 0.62
  let a0 = -Math.PI / 2
  const arcs = parts.filter(p => p.value > 0).map(p => {
    const sweep = (p.value / total) * Math.PI * 2
    const a1 = a0 + sweep
    const large = sweep > Math.PI ? 1 : 0
    const pt = (rad, ang) => [R + rad * Math.cos(ang), R + rad * Math.sin(ang)]
    const [x0, y0] = pt(R, a0), [x1, y1] = pt(R, a1), [x2, y2] = pt(r, a1), [x3, y3] = pt(r, a0)
    const d = sweep >= Math.PI * 2 - 1e-6
      ? `M ${R} 0 A ${R} ${R} 0 1 1 ${R - 0.01} 0 L ${R - 0.01} ${R - r} A ${r} ${r} 0 1 0 ${R} ${R - r} Z`
      : `M ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${r} ${r} 0 ${large} 0 ${x3} ${y3} Z`
    a0 = a1
    return { ...p, d }
  })
  const shown = hover ? arcs.find(a => a.key === hover) : null
  return (
    <div className="flex items-center gap-5 flex-wrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Share of ${format(total)} by ${parts.map(p => p.label).join(', ')}`} className="shrink-0">
        {arcs.map(a => (
          <path key={a.key} d={a.d} fill={a.color} stroke="var(--color-surface)" strokeWidth="2"
            opacity={hover && hover !== a.key ? 0.45 : 1}
            onMouseEnter={() => setHover(a.key)} onMouseLeave={() => setHover(null)}>
            <title>{`${a.label}: ${format(a.value)} (${Math.round(a.value / total * 100)}%)`}</title>
          </path>
        ))}
        <text x={R} y={R - 4} textAnchor="middle" className="fill-current text-text-muted" style={{ fontSize: 11 }}>{shown ? shown.label : centerLabel}</text>
        <text x={R} y={R + 14} textAnchor="middle" className="fill-current text-text-primary" style={{ fontSize: 15, fontWeight: 700 }}>{format(shown ? shown.value : total)}</text>
      </svg>
      <ul className="flex-1 min-w-[180px] space-y-1.5 text-xs">
        {parts.filter(p => p.value > 0).map(p => (
          <li key={p.key} className={`flex items-center gap-2 rounded px-1 ${hover === p.key ? 'bg-bg' : ''}`}
            onMouseEnter={() => setHover(p.key)} onMouseLeave={() => setHover(null)}>
            <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: p.color }} aria-hidden="true" />
            <span className="text-text-primary truncate">{p.label}</span>
            <span className="ml-auto tabular-nums font-semibold text-text-primary">{format(p.value)}</span>
            <span className="w-10 text-right tabular-nums text-text-muted">{Math.round(p.value / total * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------- Cumulative spend vs. plan (budget pace) ----------
// series: [{ day, cumulative (null after today), plan, amount }].
// Two lines on one axis (same unit): actual cumulative spend, and the straight
// plan line; a dashed projection continues the actual line to month end.
export function PaceChart({ series, projected, budget, format = (n) => Math.round(n).toLocaleString(), height = 200, width = 800 }) {
  const ref = useRef(null)
  const [hover, setHover] = useState(null)
  if (!series?.length) return null
  const W = width, H = height, pad = { l: 52, r: 12, t: 12, b: 22 }
  const lastIdx = series.reduce((m, d, i) => (d.cumulative != null ? i : m), -1)
  const max = niceMax(Math.max(budget || 0, projected || 0, ...series.map(d => d.cumulative || 0)))
  const x = (i) => pad.l + (series.length === 1 ? 0 : (i / (series.length - 1)) * (W - pad.l - pad.r))
  const y = (v) => pad.t + (1 - (Number(v) || 0) / (max || 1)) * (H - pad.t - pad.b)
  const line = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const actualPts = series.slice(0, lastIdx + 1).map((d, i) => [x(i), y(d.cumulative)])
  const planPts = budget ? series.map((d, i) => [x(i), y(d.plan)]) : []
  const projPts = lastIdx >= 0 && lastIdx < series.length - 1 ? [[x(lastIdx), y(series[lastIdx].cumulative)], [x(series.length - 1), y(projected)]] : []
  const ticks = [0, 0.5, 1].map(f => f * max)
  const labelEvery = Math.max(1, Math.ceil(series.length / 8))
  function onMove(e) {
    const r = ref.current.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (series.length - 1))
    setHover(Math.max(0, Math.min(series.length - 1, i)))
  }
  const h = hover != null ? series[hover] : null
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Cumulative spend against the month's plan"
        onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="currentColor" className="text-border" strokeWidth="1" />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" className="fill-current text-text-muted" style={{ fontSize: 10 }}>{format(t)}</text>
          </g>
        ))}
        {series.map((d, i) => {
          const last = series.length - 1
          if (!(i === last || (i % labelEvery === 0 && last - i >= labelEvery * 0.6))) return null
          return (
          <text key={d.day} x={x(i)} y={H - 6} textAnchor={i === last ? 'end' : i === 0 ? 'start' : 'middle'} className="fill-current text-text-muted" style={{ fontSize: 10 }}>{shortDay(d.day)}</text>)
        })}
        {planPts.length > 0 && <path d={line(planPts)} fill="none" stroke={OTHER_COLOR} strokeWidth="2" />}
        {projPts.length > 0 && <path d={line(projPts)} fill="none" stroke={PALETTE[0]} strokeWidth="2" strokeDasharray="5 4" />}
        {actualPts.length > 0 && <path d={line(actualPts)} fill="none" stroke={PALETTE[0]} strokeWidth="2" strokeLinejoin="round" />}
        {actualPts.length > 0 && <circle cx={actualPts[actualPts.length - 1][0]} cy={actualPts[actualPts.length - 1][1]} r="4" fill={PALETTE[0]} stroke="var(--color-surface)" strokeWidth="2" />}
        {h && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="currentColor" className="text-text-muted" strokeWidth="1" strokeDasharray="2 3" />}
      </svg>
      {h && (
        <div className="absolute top-1 right-2 bg-surface border border-border rounded-lg shadow-sm px-2.5 py-1.5 text-[11px] pointer-events-none">
          <div className="font-semibold text-text-primary">{shortDay(h.day)}</div>
          <div className="text-text-muted">Spent that day <b className="text-text-primary tabular-nums">{format(h.amount)}</b></div>
          {h.cumulative != null && <div className="text-text-muted">Spent to date <b className="text-text-primary tabular-nums">{format(h.cumulative)}</b></div>}
          {h.plan != null && <div className="text-text-muted">Plan to date <b className="text-text-primary tabular-nums">{format(h.plan)}</b></div>}
        </div>
      )}
      <div className="mt-1">
        <Legend series={[
          { key: 'a', label: 'Spent to date', color: PALETTE[0] },
          ...(projPts.length ? [{ key: 'p', label: 'Projected at this pace (dashed)', color: PALETTE[0] }] : []),
          ...(budget ? [{ key: 'b', label: 'Even plan', color: OTHER_COLOR }] : []),
        ]} />
      </div>
    </div>
  )
}
