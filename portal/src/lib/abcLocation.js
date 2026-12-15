// The person's chosen ABC location: which club's ABC Financial link the ABC
// tile opens when the portal is used in a plain browser rather than the Portal
// app. Set on the Profile page.
//
// Stored like the other UI prefs: localStorage as the mirror, synced to the
// user_ui_preferences row by lib/uiPrefs.js so it follows the person to any
// computer. An empty string means "my primary location".

export const ABC_LOCATION_KEY = 'wcs-abc-location'

/** Fired on <window> when the choice changes, so the tile and the sync react. */
export const ABC_LOCATION_EVENT = 'wcs-abc-location-change'

const MAX_LEN = 100

function normalize(v) {
  return typeof v === 'string' ? v.trim().slice(0, MAX_LEN) : ''
}

/** Read the saved choice. Never throws; '' when unset. */
export function getAbcLocation() {
  try {
    return normalize(localStorage.getItem(ABC_LOCATION_KEY))
  } catch {
    return ''
  }
}

/** Persist the choice and notify listeners. Returns what was stored. */
export function setAbcLocation(name) {
  const next = normalize(name)
  try {
    if (next) localStorage.setItem(ABC_LOCATION_KEY, next)
    else localStorage.removeItem(ABC_LOCATION_KEY)
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent(ABC_LOCATION_EVENT, { detail: next }))
  } catch {}
  return next
}
