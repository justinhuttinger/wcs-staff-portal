import { useState } from 'react'
import { useAppearancePrefs } from '../lib/useAppearancePrefs'
import AppearanceControls from './appearance/AppearanceControls'
import BackgroundPicker from './appearance/BackgroundPicker'
import { getBackgroundPrefs, setBackgroundPrefs, usesTopNav } from '../lib/theme'
import { getAbcLocation, setAbcLocation } from '../lib/abcLocation'
import { abcLocationOptions } from '../lib/abcLocationResolve'
import { CLUBS } from '../config/locations'

const SELECT = 'w-full max-w-xs px-3 py-2 bg-bg border border-border rounded-lg text-sm text-text-primary focus:outline-none focus:border-wcs-red'

/**
 * Everyone's own appearance settings. Unlike the admin panel's copy of these
 * controls, this page carries no role gate at all: it changes nothing but how
 * the portal looks to the person reading it.
 *
 * Changes apply the moment they are clicked (setPrefs writes the data-*
 * attributes onto <html> synchronously) and are pushed to the server by the
 * debounced listener in lib/uiPrefs.js. There is no Save button, on purpose.
 */
export default function ProfileView({ user, onBackgroundUrlChange }) {
  const [prefs, patch] = useAppearancePrefs()
  const [bg, setBg] = useState(getBackgroundPrefs)
  const patchBg = (p) => setBg(setBackgroundPrefs(p))
  const [abcLocation, setAbcLocationState] = useState(getAbcLocation)

  const staffLocations = user?.staff?.locations || []
  const primaryName = staffLocations.find(l => l.is_primary)?.name
  const abcOptions = abcLocationOptions({ staffLocations, clubs: CLUBS })
  // A saved choice that is no longer one of their clubs reads as the default,
  // which is also what the ABC tile falls back to.
  const abcValue = abcOptions.some(o => o.name.toLowerCase() === abcLocation.toLowerCase())
    ? abcOptions.find(o => o.name.toLowerCase() === abcLocation.toLowerCase()).name
    : ''
  const abcChosen = abcOptions.find(o => o.name === (abcValue || primaryName))
  // The Portal app passes its own workstation link, which always wins (see
  // lib/abcLocationResolve.js), so the setting only matters in a browser.
  const inPortalApp = typeof window !== 'undefined' && !!window.wcsElectron

  const name = user?.staff?.display_name || user?.staff?.email || ''

  // Press paints a white ground and drops the photo (see App.jsx shellBg), so
  // the control would do nothing there. The pref is still stored, so switching
  // back to another theme restores whatever was chosen.
  const themePaintsBackground = !usesTopNav(prefs.theme)

  return (
    <div className="max-w-3xl mx-auto w-full px-6 py-6 space-y-6">
      <div>
        <h2 className="text-xl font-black text-text-primary">Profile</h2>
        <p className="text-sm text-text-muted mt-1">
          {name ? `Signed in as ${name}. ` : ''}
          These settings are yours alone and follow you to any computer you sign in on.
        </p>
      </div>

      <section className="bg-surface rounded-xl border border-border p-6">
        <h3 className="text-sm font-bold uppercase tracking-wide text-text-muted mb-4">Appearance</h3>
        <AppearanceControls prefs={prefs} onPatch={patch} />
      </section>

      <section className="bg-surface rounded-xl border border-border p-6">
        <h3 className="text-sm font-bold uppercase tracking-wide text-text-muted mb-2">ABC Financial</h3>
        <p className="text-sm text-text-muted mb-4">
          When you use the portal in a web browser (like Chrome), the ABC Financial tile opens this club's ABC login.
          {inPortalApp ? ' On this computer the Portal app uses its own ABC link instead.' : ''}
        </p>
        <label className="block text-sm font-medium text-text-secondary mb-1" htmlFor="abc-location">ABC location</label>
        <select
          id="abc-location"
          className={SELECT}
          value={abcValue}
          onChange={e => setAbcLocationState(setAbcLocation(e.target.value))}
        >
          <option value="">{primaryName ? `My primary location (${primaryName})` : 'My primary location'}</option>
          {abcOptions.map(o => (
            <option key={o.name} value={o.name}>{o.name}</option>
          ))}
        </select>
        {abcChosen && !abcChosen.abcUrl && (
          <p className="text-xs text-text-muted mt-2">
            {abcChosen.name} has no ABC login link set up yet. Ask an admin to add one in Admin › Clubs.
          </p>
        )}
      </section>

      {themePaintsBackground ? (
        <section className="bg-surface rounded-xl border border-border p-6">
          <h3 className="text-sm font-bold uppercase tracking-wide text-text-muted mb-4">Background</h3>
          <BackgroundPicker
            background={bg.background}
            backgroundDim={bg.backgroundDim}
            onPatch={patchBg}
            onBackgroundUrlChange={onBackgroundUrlChange}
            locationLabel={user?.staff?.locations?.find(l => l.is_primary)?.name}
          />
        </section>
      ) : (
        <section className="bg-surface rounded-xl border border-border p-6">
          <h3 className="text-sm font-bold uppercase tracking-wide text-text-muted mb-2">Background</h3>
          <p className="text-sm text-text-muted">
            The Press theme uses a plain white background. Switch to another theme to choose a photo.
          </p>
        </section>
      )}
    </div>
  )
}
