import { useEffect, useState } from 'react'
import { getAppSettings, saveAppSettings } from '../../lib/api'

// Turns the new WCS sign-in page on for everyone, or back off. Until it is on,
// anyone can preview it on their own browser by adding ?login=new to the
// portal address (and ?login=classic to go back).
export default function LoginStyleAdmin() {
  const [style, setStyle] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    getAppSettings('login_style')
      .then(s => setStyle(s?.login_style === 'classic' ? 'classic' : 'new'))
      .catch(() => setStyle('new'))
  }, [])

  async function choose(next) {
    if (next === style) return
    setSaving(true); setMessage(null)
    try {
      await saveAppSettings({ login_style: next })
      setStyle(next)
      setMessage({ type: 'success', text: next === 'new' ? 'The new sign-in page is on for everyone.' : 'Everyone sees the classic sign-in page again.' })
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Save failed.' })
    }
    setSaving(false)
  }

  const preview = window.location.origin + window.location.pathname + '?login=new'
  return (
    <div>
      <h3 className="text-sm font-semibold text-text-primary mb-1">Sign-in page</h3>
      <p className="text-xs text-text-muted mb-4">
        Which sign-in page every staff member sees, on desktop and the phone app. Signed-in staff are not affected.
      </p>
      <div className="flex gap-2 mb-3">
        {[['classic', 'Classic'], ['new', 'New WCS page']].map(([key, label]) => (
          <button
            key={key}
            type="button"
            disabled={style === null || saving}
            onClick={() => choose(key)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold border ${style === key ? 'bg-text-primary text-surface border-text-primary' : 'bg-surface text-text-primary border-border hover:border-text-primary'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-xs text-text-muted">
        Preview it first in a private window: <a className="underline" href={preview} target="_blank" rel="noopener noreferrer">{preview}</a>
      </p>
      {message && <p className={`text-xs mt-2 ${message.type === 'error' ? 'text-red-600' : 'text-green-700'}`}>{message.text}</p>}
    </div>
  )
}
