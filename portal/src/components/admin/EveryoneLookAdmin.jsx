import { useEffect, useState } from 'react'
import { getAppSettings, saveAppSettings } from '../../lib/api'

// One switch that puts every staff member on the WCS look, whatever they had
// picked in Profile, or hands the choice back to each person. Stored as
// app_config appearance_default_force ('wcs' or ''); lib/uiPrefs.js applies it
// on each person's next load and writes it to their saved preferences.
//
// The switch can also be scheduled: appearance_default_force_at holds an ISO
// time, and from that moment everyone is put on WCS as they next open the
// portal or the app (uiPrefs.js compares it with the clock on each load).

// ISO time -> the value a datetime-local input wants, in this computer's time.
function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fmtWhen(iso) {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
}

export default function EveryoneLookAdmin() {
  const [force, setForce] = useState(null)
  const [forceAt, setForceAt] = useState('') // ISO, '' = nothing scheduled
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    getAppSettings('appearance_default_force')
      .then(s => {
        setForce(s?.appearance_default_force === 'wcs' ? 'wcs' : '')
        const at = s?.appearance_default_force_at || ''
        setForceAt(at)
        setDraft(toLocalInput(at))
      })
      .catch(() => setForce(''))
  }, [])

  async function choose(next) {
    if (next === force) return
    setSaving(true); setMessage(null)
    try {
      await saveAppSettings({ appearance_default_force: next })
      setForce(next)
      setMessage({ type: 'success', text: next ? 'Everyone is on the WCS look from their next load.' : 'Each person picks their own look again.' })
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Save failed.' })
    }
    setSaving(false)
  }

  async function saveSchedule(iso) {
    setSaving(true); setMessage(null)
    try {
      await saveAppSettings({ appearance_default_force_at: iso })
      setForceAt(iso)
      setDraft(toLocalInput(iso))
      setMessage({ type: 'success', text: iso ? `Scheduled: everyone switches to WCS from ${fmtWhen(iso)}.` : 'Schedule cleared.' })
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Save failed.' })
    }
    setSaving(false)
  }

  const scheduledPast = forceAt && Date.now() >= Date.parse(forceAt)

  return (
    <div>
      <h3 className="text-sm font-bold text-text-primary">Everyone's look</h3>
      <p className="text-xs text-text-muted mt-1 mb-4">
        Put every staff member on the WCS look, on desktop and the phone app, including people who
        picked another theme in Profile. While it is on, the theme choice is hidden from Profile.
      </p>
      <div className="flex flex-wrap gap-2">
        {[['', "Each person's own choice"], ['wcs', 'WCS for everyone']].map(([key, label]) => (
          <button
            key={key || 'own'}
            type="button"
            disabled={force === null || saving}
            onClick={() => choose(key)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold border ${force === key ? 'bg-text-primary text-surface border-text-primary' : 'bg-surface text-text-primary border-border hover:border-text-primary'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        <p className="text-xs font-semibold text-text-primary">Or switch everyone at a set time</p>
        <p className="text-xs text-text-muted mt-0.5 mb-2">
          From this date and time (your computer's time zone), everyone is put on WCS the next time they open the portal or the app.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="datetime-local"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            disabled={force === null || saving}
            className="px-3 py-2 rounded-lg text-sm border border-border bg-surface text-text-primary"
            aria-label="Switch everyone to WCS at"
          />
          <button
            type="button"
            disabled={!draft || saving || toLocalInput(forceAt) === draft}
            onClick={() => saveSchedule(new Date(draft).toISOString())}
            className="px-4 py-2 rounded-lg text-sm font-semibold border bg-text-primary text-surface border-text-primary disabled:opacity-40"
          >
            Schedule
          </button>
          {forceAt && (
            <button type="button" disabled={saving} onClick={() => saveSchedule('')}
              className="px-4 py-2 rounded-lg text-sm font-semibold border bg-surface text-text-primary border-border hover:border-text-primary">
              Clear
            </button>
          )}
        </div>
        {forceAt && (
          <p className="text-xs mt-2 text-text-muted">
            {scheduledPast ? 'In effect since ' : 'Scheduled for '}<b className="text-text-primary">{fmtWhen(forceAt)}</b>
            {force === 'wcs' && ' (the switch above is already on, so this changes nothing).'}
          </p>
        )}
      </div>
      {message && <p className={`text-xs mt-2 ${message.type === 'error' ? 'text-red-600' : 'text-green-700'}`}>{message.text}</p>}
    </div>
  )
}
