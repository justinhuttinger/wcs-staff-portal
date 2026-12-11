// Dashboard date range popover (build sheet 5.5): two calendars, a preset
// select, From/To, comparison and Cancel/Apply. The trigger label follows the
// draft preset while open (recorded quirk); Apply commits, Cancel reverts.
import { useRef, useState } from 'react'
import { Icon } from './icons'
import { Menu, useOutside } from './ui'
import { COMPARISONS, PRESETS, cellState, monthGrid, monthLabel, monthOf, pickDay, presetRange, shiftMonth } from './dateRange'

const WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function Calendar({ year, month, range, today, onPick, onShift }) {
  return (
    <div className="ghl-cal">
      <div className="ghl-cal-h">
        <span className="nav l">
          <button type="button" aria-label="Previous year" onClick={() => onShift(-12)}><Icon n="I75" size={18} /></button>
          <button type="button" aria-label="Previous month" onClick={() => onShift(-1)}><Icon n="I06" size={18} /></button>
        </span>
        <button type="button" className="m">{monthLabel(year, month)}</button>
        <span className="nav r">
          <button type="button" aria-label="Next month" onClick={() => onShift(1)}><Icon n="I07" size={18} /></button>
          <button type="button" aria-label="Next year" onClick={() => onShift(12)}><Icon n="I76" size={18} /></button>
        </span>
      </div>
      <div className="ghl-wk">{WEEK.map(d => <span key={d}>{d}</span>)}</div>
      <div className="ghl-days">
        {monthGrid(year, month).map(c => {
          const st = cellState(c.date, range)
          return (
            <div key={c.date} className={`ghl-day${c.outside ? ' out' : ''}${st ? ` ${st}` : ''}${c.date === today ? ' today' : ''}`}>
              <b role="button" tabIndex={-1} onClick={() => onPick(c.date)}>{c.day}</b>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export const labelFor = (sel) => (sel.preset === 'custom' && sel.from
  ? `${sel.from.slice(5).replace('-', '/')} - ${(sel.to || sel.from).slice(5).replace('-', '/')}`
  : PRESETS.find(p => p.key === sel.preset)?.label || 'Custom')

export default function DateRangePicker({ value, today, style, onDraft, onApply, onCancel }) {
  const ref = useRef(null)
  const [draft, setDraft] = useState({ ...value })
  const [view, setView] = useState(() => monthOf(value.from))
  const [menu, setMenu] = useState(null) // 'preset' | 'compare'
  useOutside(ref, onCancel, !menu)

  const update = (next) => { setDraft(next); onDraft(next) }
  const pickPreset = (key) => {
    setMenu(null)
    const r = presetRange(key, today)
    if (!r) { update({ ...draft, preset: 'custom' }); return }
    update({ ...draft, preset: key, ...r })
    setView(monthOf(r.from))
  }
  const pick = (date) => update({ ...draft, preset: 'custom', ...pickDay(draft, date) })
  const shift = (n) => setView(([y, m]) => shiftMonth(y, m, n))
  const [y2, m2] = shiftMonth(view[0], view[1], 1)

  return (
    <div ref={ref} className="ghl-drp" id="reporting_common_datepicker-popover" style={style} role="dialog" aria-label="Select date range">
      <Calendar year={view[0]} month={view[1]} range={draft} today={today} onPick={pick} onShift={shift} />
      <div className="ghl-cal-div" />
      <Calendar year={y2} month={m2} range={draft} today={today} onPick={pick} onShift={shift} />
      <div className="ghl-drs">
        <label>Select date range</label>
        <div style={{ position: 'relative' }}>
          <button type="button" className={`ghl-dsel${menu === 'preset' ? ' open' : ''}`} onClick={() => setMenu(m => (m === 'preset' ? null : 'preset'))}>
            <span>{PRESETS.find(p => p.key === draft.preset)?.label}</span>
            <Icon n="I10" size={16} color="#475467" style={{ transform: menu === 'preset' ? 'rotate(180deg)' : 'none' }} />
          </button>
          {menu === 'preset' && (
            <Menu options={PRESETS.map(p => ({ value: p.key, label: p.label }))} value={draft.preset} onPick={pickPreset} onClose={() => setMenu(null)}
              style={{ left: 0, top: 41 }} width={264} />
          )}
        </div>
        <div className="ghl-ft2">
          <span className="ghl-dis"><Icon n="I16" size={16} color="#d0d5dd" />{draft.from || 'From'}</span>
          <span className="ghl-dis"><Icon n="I16" size={16} color="#d0d5dd" />{draft.to || 'To'}</span>
        </div>
        <label style={{ marginTop: 4 }}>Comparison date range</label>
        <div style={{ position: 'relative' }}>
          <button type="button" className={`ghl-dsel${menu === 'compare' ? ' open' : ''}`} onClick={() => setMenu(m => (m === 'compare' ? null : 'compare'))}>
            <span>{draft.compare || COMPARISONS[0]}</span>
            <Icon n="I10" size={16} color="#475467" />
          </button>
          {menu === 'compare' && (
            <Menu options={COMPARISONS.map(c => ({ value: c, label: c }))} value={draft.compare || COMPARISONS[0]} onClose={() => setMenu(null)}
              onPick={(c) => { setMenu(null); update({ ...draft, compare: c }) }} style={{ left: 0, top: 41 }} width={264} />
          )}
        </div>
        <div className="ghl-drs-ft">
          <button type="button" className="ghl-b4 sec" onClick={onCancel}>Cancel</button>
          <button type="button" className="ghl-b4 pri" disabled={!draft.from} onClick={() => onApply({ ...draft, to: draft.to || draft.from })}>Apply</button>
        </div>
      </div>
    </div>
  )
}
