// Keeps the sign-in alive inside the native WCS Staff app (mobile-app/).
//
// The app is a Capacitor shell that loads portal.wcstrength.com/mobile, so the
// session lives in the web view's localStorage like it does in a browser. iOS
// treats that storage as a cache: it can clear it under storage pressure, and
// WebKit's tracking prevention can drop it after 7 days without a visit. Staff
// stay signed in until they tap Sign out, so the tokens are also kept in the
// app's own native storage (UserDefaults / SharedPreferences, through the
// Preferences plugin) and put back into localStorage on launch.
//
// In a plain browser there is no Capacitor bridge and every function here is a
// no-op. Nothing imports @capacitor/core: the native shell injects
// window.Capacitor into the page itself, so the website bundle does not change.

const KEYS = ['wcs_token', 'wcs_refresh_token']

function preferences() {
  try {
    const cap = typeof window !== 'undefined' ? window.Capacitor : null
    if (!cap?.isNativePlatform?.()) return null
    return cap.Plugins?.Preferences || null
  } catch {
    return null
  }
}

export function isNativeApp() {
  return !!preferences()
}

// Copy the current tokens to native storage. Called after every token change.
export function saveNativeSession() {
  const prefs = preferences()
  if (!prefs) return
  for (const key of KEYS) {
    let value = null
    try { value = localStorage.getItem(key) } catch {}
    const op = value ? prefs.set({ key, value }) : prefs.remove({ key })
    Promise.resolve(op).catch(() => {})
  }
}

// Put saved tokens back into localStorage if the web view lost them. Must run
// before api.js reads the tokens, so mobile/main.jsx awaits it at boot. A
// refresh token newer than the native copy always wins: localStorage is only
// filled in where it is empty.
export async function restoreNativeSession() {
  const prefs = preferences()
  if (!prefs) return false
  let restored = false
  for (const key of KEYS) {
    try {
      if (localStorage.getItem(key)) continue
      const { value } = await prefs.get({ key })
      if (value) {
        localStorage.setItem(key, value)
        restored = true
      }
    } catch {}
  }
  return restored
}
