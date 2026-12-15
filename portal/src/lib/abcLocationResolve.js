// Which ABC Financial link the ABC tile opens, and for which club.
//
// Import-free so `node --test` can load it (see abcLocationResolve.test.mjs).
//
// The rule, in order:
//   1. An `abc_url` handed to the page wins. The Portal app (launcher) always
//      passes the machine's own workstation link this way, and so does a
//      browser bookmark set up with one. Those machines are unchanged.
//   2. Otherwise (plain Chrome / Safari), the ABC location an admin set for
//      this person in Admin > Staff. Staff cannot change it themselves.
//   3. Otherwise their primary location.
//   4. A club with no ABC link resolves to no URL, and the kiosk page shows its
//      setup screen exactly as it did before this existed.

const norm = (s) => String(s || '').trim().toLowerCase()

/**
 * @param {object} a
 * @param {string|null} a.paramUrl        ?abc_url= on the page, if any
 * @param {{name:string, abc_url?:string}|null} a.assigned  from /auth/me staff.abc_location
 * @param {Array<{name:string, is_primary?:boolean, abc_url?:string}>} a.staffLocations
 * @param {Array<{name:string, abcUrl?:string}>} a.clubs  live club list (fallback for links)
 * @returns {{ abcUrl: string|null, location: string|null }} the link to open
 *   and the club it belongs to. location is null when the caller should keep
 *   using the portal's own location (case 1, or nothing to go on).
 */
export function resolveAbc({ paramUrl, assigned, staffLocations, clubs } = {}) {
  if (paramUrl) return { abcUrl: paramUrl, location: null }

  const clubUrl = (name) => (clubs || []).find(c => norm(c.name) === norm(name))?.abcUrl || null

  if (assigned && assigned.name) {
    return { abcUrl: assigned.abc_url || clubUrl(assigned.name), location: assigned.name }
  }

  const primary = (staffLocations || []).find(l => l && l.is_primary && l.name)
  if (primary) return { abcUrl: primary.abc_url || clubUrl(primary.name), location: primary.name }

  return { abcUrl: null, location: null }
}

// True inside the Portal app (Electron launcher), which exposes window.wcsElectron.
const inPortalApp = () => typeof window !== 'undefined' && !!window.wcsElectron

/**
 * Where the ABC tile goes.
 *
 * In the Portal app: the in-portal kiosk shim, which shows ABC in a frame and
 * needs the club and the link passed through.
 *
 * In a plain browser the kiosk cannot work: ABC sends X-Frame-Options:
 * SAMEORIGIN, so Chrome refuses to show it inside portal.wcstrength.com. (The
 * Portal app strips that header in launcher/src/main.js, which is why the
 * kiosk works there.) So a browser opens the club's ABC link directly. With no
 * link to open, it still falls back to the kiosk's setup screen.
 */
export function abcTileUrl({ abcUrl, location, portalApp = inPortalApp() } = {}) {
  if (!portalApp && abcUrl) return abcUrl
  const params = new URLSearchParams()
  if (abcUrl) params.set('abc_url', abcUrl)
  if (location) params.set('location', location)
  const qs = params.toString()
  return '/kiosk.html' + (qs ? '?' + qs : '')
}
