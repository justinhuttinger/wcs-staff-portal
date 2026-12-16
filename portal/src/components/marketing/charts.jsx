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
