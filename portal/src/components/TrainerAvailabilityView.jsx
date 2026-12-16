import { useState, useEffect, useMemo } from 'react'
import { getTrainerAvailability, updateTrainerAvailability, updateTrainerPriority } from '../lib/api'
import { CLUBS } from '../config/locations'
import ToolPage from './shell/ToolPage'
import './trainerAvail.css'

const PRIORITY_OPTIONS = [
  { value: 0, label: 'Low' },
  { value: 0.5, label: 'Normal' },
  { value: 1, label: 'High' },
]

const LOCATIONS = CLUBS.map(c => ({ slug: c.slug, label: c.name }))

// Member-facing Day One booking page with this trainer preselected, e.g.
// /dayone/salem?trainer=jane-doe. The page matches ?trainer= against the Day One
// calendar roster by full name (lowercased, non-alphanumerics collapsed) or GHL
// userId. A full name two trainers share would match nobody there, so those
// trainers, and any without a name, get their userId instead.
function nameSlug(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

function dayOneBookingLink(locationSlug, trainer, trainers) {
  const slug = nameSlug(trainer.name)
  const shared = (trainers || []).filter(t => nameSlug(t.name) === slug).length > 1
  const param = slug && !shared ? slug : trainer.userId
  return `https://book.westcoaststrength.com/dayone/${locationSlug}?trainer=${encodeURIComponent(param)}`
}

function CopyLinkButton({ text }) {
  const [copied, setCopied] = useState(false)
  function handleCopy() {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }
  return (
    <button type="button" onClick={handleCopy} className="tp-btn" style={copied ? { color: '#16a34a', borderColor: '#16a34a' } : undefined}>
      {copied ? 'Copied!' : 'Copy'}
    </button>
  )
}

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const DAY_LABELS = { monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri', saturday: 'Sat', sunday: 'Sun' }

// Map numeric day (0=Sun, 1=Mon, ..., 6=Sat) to day name
const NUM_TO_DAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

function parseSchedule(schedule) {
  const result = {}
  for (const day of DAYS) {
    result[day] = { enabled: false, from: '09:00', to: '17:00' }
  }
  if (!schedule) return result

  const rules = Array.isArray(schedule) ? schedule : schedule.rules || schedule.openHours || []
  if (!Array.isArray(rules)) return result

  for (const rule of rules) {
    // Format 1: { type: 'wday', day: 'monday', intervals: [{ from, to }] }
    if (rule.type === 'wday' && rule.day && rule.intervals?.length > 0) {
      result[rule.day] = { enabled: true, from: rule.intervals[0].from || '09:00', to: rule.intervals[0].to || '17:00' }
    }
    // Format 2: { daysOfTheWeek: [1, 2], hours: [{ openHour, openMinute, closeHour, closeMinute }] }
    else if (rule.daysOfTheWeek && rule.hours?.length > 0) {
      const h = rule.hours[0]
      const from = `${String(h.openHour).padStart(2, '0')}:${String(h.openMinute || 0).padStart(2, '0')}`
      const to = `${String(h.closeHour).padStart(2, '0')}:${String(h.closeMinute || 0).padStart(2, '0')}`
      for (const dayNum of rule.daysOfTheWeek) {
        const dayName = NUM_TO_DAY[dayNum]
        if (dayName) result[dayName] = { enabled: true, from, to }
      }
    }
    // Format 3: { dOW: ['monday'], hours: [...] }
    else if (rule.dOW && rule.hours?.length > 0) {
      const h = rule.hours[0]
      const from = `${String(h.openHour).padStart(2, '0')}:${String(h.openMinute || 0).padStart(2, '0')}`
      const to = `${String(h.closeHour).padStart(2, '0')}:${String(h.closeMinute || 0).padStart(2, '0')}`
      for (const day of rule.dOW) {
        if (day) result[day.toLowerCase()] = { enabled: true, from, to }
      }
    }
  }
  return result
}

function buildRules(schedule) {
  const rules = []
  for (const day of DAYS) {
    const s = schedule[day]
    if (s.enabled) {
      rules.push({ type: 'wday', day, intervals: [{ from: s.from, to: s.to }] })
    }
  }
  return rules
}

// "06:00" -> "6a", "14:30" -> "2:30p"
function shortTime(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number)
  if (Number.isNaN(h)) return hhmm || ''
  const suffix = h >= 12 ? 'p' : 'a'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`
}

function minutes(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

function weeklyHours(schedule) {
  let total = 0
  for (const day of DAYS) {
    const s = schedule[day]
    if (s.enabled) total += Math.max(0, minutes(s.to) - minutes(s.from))
  }
  const hrs = total / 60
  return Number.isInteger(hrs) ? hrs : Math.round(hrs * 10) / 10
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

function trainerSchedule(trainer) {
  return parseSchedule(trainer.schedule?.rules || trainer.schedule)
}

function PrioritySeg({ value, onChange, disabled }) {
  return (
    <span className="tp-seg ta-seg" onClick={e => e.stopPropagation()}>
      {PRIORITY_OPTIONS.map(opt => (
        <button
          key={opt.value}
          type="button"
          className={value === opt.value ? 'is-on' : ''}
          disabled={disabled}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </span>
  )
}

function PriorityStatus({ status }) {
  if (!status) return null
  if (status.saving) return <span className="ta-msg" style={{ color: 'var(--color-text-muted)' }}>Saving...</span>
  if (status.saved) return <span className="ta-msg ta-ok">Saved</span>
  if (status.error) return <span className="ta-msg ta-err">{status.error}</span>
  return null
}

function TrainerEditor({ trainer, trainers, locationSlug, priority, priorityStatus, onPriorityChange, onUpdated }) {
  const bookingLink = dayOneBookingLink(locationSlug, trainer, trainers)
  const [schedule, setSchedule] = useState(() => trainerSchedule(trainer))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  function toggleDay(day) {
    setSchedule(prev => ({ ...prev, [day]: { ...prev[day], enabled: !prev[day].enabled } }))
    setSaved(false)
  }

  function setTime(day, field, value) {
    setSchedule(prev => ({ ...prev, [day]: { ...prev[day], [field]: value } }))
    setSaved(false)
  }

  function copyMondayToAll() {
    setSchedule(prev => {
      const next = { ...prev }
      for (const day of DAYS) next[day] = { ...prev.monday }
      return next
    })
    setSaved(false)
  }

  async function handleSave() {
    setSaving(true)
    setError('')
    setSaved(false)
    try {
      if (!trainer.scheduleId) {
        setError('No schedule found — set availability in GHL first')
        setSaving(false)
        return
      }
      await updateTrainerAvailability(trainer.scheduleId, {
        location_slug: locationSlug,
        rules: buildRules(schedule),
        timezone: 'America/Los_Angeles',
      })
      setSaved(true)
      if (onUpdated) onUpdated()
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  return (
    <div className="tp-card ta-editor">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="tp-av ta-av-lg">{initials(trainer.name)}</div>
        <div className="min-w-0">
          <div className="font-bold text-base text-text-primary truncate">{trainer.name}</div>
          <div className="text-xs text-text-muted truncate">{trainer.email}</div>
        </div>
      </div>

      <div>
        <div className="tp-lab" style={{ margin: '4px 0 6px' }}>Priority for new Day Ones</div>
        <div className="flex items-center gap-2 flex-wrap">
          <PrioritySeg value={priority} disabled={priorityStatus?.saving} onChange={onPriorityChange} />
          <PriorityStatus status={priorityStatus} />
        </div>
      </div>

      <div className="tp-lab" style={{ marginTop: 4 }}>Weekly hours</div>
      <div className="flex flex-col gap-1.5">
        {DAYS.map(day => {
          const s = schedule[day]
          return (
            <div key={day} className="ta-day-row">
              <button
                type="button"
                role="switch"
                aria-checked={s.enabled}
                aria-label={`${DAY_LABELS[day]} available`}
                className={`ta-tog${s.enabled ? '' : ' is-off'}`}
                onClick={() => toggleDay(day)}
              />
              <b className={s.enabled ? 'text-text-primary' : 'text-text-muted'}>{DAY_LABELS[day]}</b>
              {s.enabled ? (
                <>
                  <input type="time" className="tp-input ta-time" value={s.from} onChange={e => setTime(day, 'from', e.target.value)} aria-label={`${DAY_LABELS[day]} start`} />
                  <span className="text-text-muted">–</span>
                  <input type="time" className="tp-input ta-time" value={s.to} onChange={e => setTime(day, 'to', e.target.value)} aria-label={`${DAY_LABELS[day]} end`} />
                </>
              ) : (
                <span className="text-text-muted">Unavailable</span>
              )}
            </div>
          )
        })}
      </div>

      <div>
        <div className="tp-lab" style={{ margin: '4px 0 6px' }}>Booking link</div>
        <div className="ta-link">
          <a href={bookingLink} target="_blank" rel="noopener noreferrer" title="Day One booking link with this trainer preselected">
            {bookingLink.replace(/^https:\/\//, '')}
          </a>
          <CopyLinkButton text={bookingLink} />
        </div>
      </div>

      {(saved || error) && (
        <div className={`ta-msg ${error ? 'ta-err' : 'ta-ok'}`}>{error || 'Saved'}</div>
      )}
      <div className="flex gap-2">
        <button type="button" className="tp-btn flex-1" onClick={copyMondayToAll}>Copy Mon to all</button>
        <button type="button" className="tp-btn tp-btn--red flex-1" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </div>
  )
}

export default function TrainerAvailabilityView({ user, onBack, location, isAdmin }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const defaultSlug = (location || 'Salem').toLowerCase()
  const [locationSlug, setLocationSlug] = useState(defaultSlug)
  const [loadedSlug, setLoadedSlug] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  // Per-trainer priority overrides + save status, shared by the table and the editor.
  const [priorities, setPriorities] = useState({})
  const [priorityStatus, setPriorityStatus] = useState({})

  // Clubs this user can switch between: admin/corporate see all (isAdmin),
  // managers see the clubs they're assigned to, everyone else stays on
  // their own club.
  const role = user?.staff?.role
  const assignedSlugs = (user?.staff?.locations || []).map(l => (l.name || '').toLowerCase())
  const switchableClubs = isAdmin
    ? LOCATIONS
    : role === 'manager'
      ? LOCATIONS.filter(loc => assignedSlugs.includes(loc.slug))
      : []

  useEffect(() => { loadData() }, [locationSlug])

  async function loadData() {
    setLoading(true)
    setError('')
    try {
      const res = await getTrainerAvailability({ location_slug: locationSlug })
      setData(res)
      setLoadedSlug(locationSlug)
      setPriorities({})
      setPriorityStatus({})
    } catch (err) {
      setError(err.message)
    }
    setLoading(false)
  }

  const trainers = data?.trainers || []
  // Keep showing the current club's data during a refresh (e.g. after Save);
  // only blank the page while a different club is loading.
  const showData = data && !(loading && loadedSlug !== locationSlug)
  const selected = trainers.find(t => t.userId === selectedId) || trainers[0] || null

  const schedules = useMemo(() => {
    const map = {}
    for (const t of trainers) map[t.userId] = trainerSchedule(t)
    return map
  }, [data])

  const coverage = DAYS.map(day => ({
    day,
    count: trainers.filter(t => schedules[t.userId]?.[day]?.enabled).length,
  }))

  function priorityOf(trainer) {
    if (trainer.userId in priorities) return priorities[trainer.userId]
    return typeof trainer.priority === 'number' ? trainer.priority : 0.5
  }

  async function handlePriorityChange(trainer, nextValue) {
    const id = trainer.userId
    const previous = priorityOf(trainer)
    if (nextValue === previous || priorityStatus[id]?.saving) return
    setPriorities(p => ({ ...p, [id]: nextValue }))
    setPriorityStatus(s => ({ ...s, [id]: { saving: true } }))
    try {
      if (!data?.calendarId) throw new Error('No calendar loaded')
      await updateTrainerPriority({
        location_slug: locationSlug,
        calendarId: data.calendarId,
        userId: id,
        priority: nextValue,
      })
      setPriorityStatus(s => ({ ...s, [id]: { saved: true } }))
      setTimeout(() => setPriorityStatus(s => (s[id]?.saved ? { ...s, [id]: {} } : s)), 2000)
    } catch (err) {
      setPriorities(p => ({ ...p, [id]: previous }))
      setPriorityStatus(s => ({ ...s, [id]: { error: err.message } }))
    }
  }

  const clubLabel = LOCATIONS.find(l => l.slug === locationSlug)?.label || location
  const eyebrow = `Day One calendar · ${data?.calendarName || clubLabel || ''}${
    switchableClubs.length <= 1 && data?.calendarName && location ? ` · ${location}` : ''
  }`

  const actions = switchableClubs.length > 1 ? (
    <select
      className="tp-input"
      value={locationSlug}
      onChange={e => setLocationSlug(e.target.value)}
      aria-label="Club"
    >
      {switchableClubs.map(loc => (
        <option key={loc.slug} value={loc.slug}>{loc.label}</option>
      ))}
    </select>
  ) : null

  return (
    <ToolPage eyebrow={eyebrow} title="Trainer availability" actions={actions}>
      {error && <p className="text-sm text-wcs-red mb-4">{error}</p>}
      {loading && !showData && <p className="loading-card mx-auto block my-6">Loading availability...</p>}

      {showData && trainers.length === 0 && (
        <div className="tp-card tp-empty">
          <p>{data.calendarName ? 'No trainers found on this calendar' : 'No "Day One" calendar found at this location'}</p>
          {data.debug && <p className="text-xs mt-2">{data.debug}</p>}
        </div>
      )}

      {showData && trainers.length > 0 && (
        <div className="ta-layout">
          <div className="tp-card overflow-hidden">
            <div className="ta-tablewrap">
              <table className="tp-table ta-table">
                <thead>
                  <tr>
                    <th style={{ width: 230 }}>Trainer</th>
                    {DAYS.map(day => <th key={day} className="ta-day">{DAY_LABELS[day]}</th>)}
                    <th className="n">Hrs/wk</th>
                  </tr>
                </thead>
                <tbody>
                  {trainers.map(trainer => {
                    const sched = schedules[trainer.userId]
                    const isSel = selected?.userId === trainer.userId
                    return (
                      <tr
                        key={trainer.userId}
                        className={`is-click${isSel ? ' is-sel' : ''}`}
                        onClick={() => setSelectedId(trainer.userId)}
                      >
                        <td>
                          <div className="flex items-center gap-2.5">
                            <div className="tp-av">{initials(trainer.name)}</div>
                            <div className="min-w-0">
                              <div className="font-bold truncate">{trainer.name}</div>
                              <div className="flex items-center gap-1.5 mt-1">
                                <PrioritySeg
                                  value={priorityOf(trainer)}
                                  disabled={priorityStatus[trainer.userId]?.saving}
                                  onChange={v => handlePriorityChange(trainer, v)}
                                />
                                {!isSel && <PriorityStatus status={priorityStatus[trainer.userId]} />}
                              </div>
                            </div>
                          </div>
                        </td>
                        {DAYS.map(day => {
                          const s = sched[day]
                          return (
                            <td key={day} className="ta-day">
                              {s.enabled
                                ? <div className="ta-pill">{shortTime(s.from)}–{shortTime(s.to)}</div>
                                : <div className="ta-pill ta-pill--off">Off</div>}
                            </td>
                          )
                        })}
                        <td className="n"><b>{weeklyHours(sched)}</b></td>
                      </tr>
                    )
                  })}
                  <tr className="ta-cov">
                    <td colSpan={9}>
                      <b>Coverage</b>&nbsp;&nbsp;
                      {coverage.map((c, i) => (
                        <span key={c.day}>
                          {i > 0 && ' · '}
                          {c.count <= 1
                            ? <span className="ta-thin"><b>{DAY_LABELS[c.day]} {c.count} — thin</b></span>
                            : `${DAY_LABELS[c.day]} ${c.count}`}
                        </span>
                      ))}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {selected && (
            <TrainerEditor
              key={`${locationSlug}:${selected.userId}`}
              trainer={selected}
              trainers={trainers}
              locationSlug={locationSlug}
              priority={priorityOf(selected)}
              priorityStatus={priorityStatus[selected.userId]}
              onPriorityChange={v => handlePriorityChange(selected, v)}
              onUpdated={loadData}
            />
          )}
        </div>
      )}
    </ToolPage>
  )
}
