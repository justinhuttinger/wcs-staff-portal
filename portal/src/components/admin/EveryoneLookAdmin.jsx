import { useEffect, useState } from 'react'
import { getAppSettings, saveAppSettings } from '../../lib/api'

// One switch that puts every staff member on the WCS look, whatever they had
// picked in Profile, or hands the choice back to each person. Stored as
// app_config appearance_default_force ('wcs' or ''); lib/uiPrefs.js applies it
// on each person's next load and writes it to their saved preferences.
export default function EveryoneLookAdmin() {
  const [force, setForce] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    getAppSettings('appearance_default_force')
      .then(s => setForce(s?.appearance_default_force === 'wcs' ? 'wcs' : ''))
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
      {message && <p className={`text-xs mt-2 ${message.type === 'error' ? 'text-red-600' : 'text-green-700'}`}>{message.text}</p>}
    </div>
  )
}
