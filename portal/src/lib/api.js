import * as apiCache from './apiCache'
import { clearSnapshots } from './homeSnapshot'
import { downscaleImage } from './downscaleImage'
import { saveNativeSession, isNativeApp } from './nativeSession'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'
// Where the owner's iPhone Shortcut posts texts (Admin > Hub shows it).
export const HUB_TEXT_URL = API_URL + '/hub-text'
// Second backend service — prospects-documents (Render). Hosts the Online
// Join admin + public API. Same Supabase JWT works as the auth header.
const PROSPECTS_API_URL = import.meta.env.VITE_PROSPECTS_API_URL || 'https://prospects-documents.onrender.com'

let authToken = null
let refreshToken = null

// In-flight request counter for the global progress bar. Subscribers receive
// the current count after every change.
let pendingCount = 0
const pendingListeners = new Set()

function notifyPending() {
  for (const fn of pendingListeners) {
    try { fn(pendingCount) } catch {}
  }
}

export function onPendingChange(fn) {
  pendingListeners.add(fn)
  // Fire once so a fresh subscriber sees the current state.
  try { fn(pendingCount) } catch {}
  return () => pendingListeners.delete(fn)
}

export function getPendingCount() {
  return pendingCount
}

function incrementPending() {
  pendingCount++
  notifyPending()
}
function decrementPending() {
  pendingCount = Math.max(0, pendingCount - 1)
  notifyPending()
}

// Restore tokens from localStorage (for new tabs like Reporting)
try {
  const storedToken = localStorage.getItem('wcs_token')
  if (storedToken) authToken = storedToken
  const storedRefresh = localStorage.getItem('wcs_refresh_token')
  if (storedRefresh) refreshToken = storedRefresh
} catch {}

export function setToken(token, refresh) {
  authToken = token
  try { localStorage.setItem('wcs_token', token) } catch {}
  if (refresh !== undefined) {
    refreshToken = refresh
    try {
      if (refresh) localStorage.setItem('wcs_refresh_token', refresh)
      else localStorage.removeItem('wcs_refresh_token')
    } catch {}
  }
  // In the native app, also keep the tokens outside the web view (see
  // nativeSession.js) so iOS clearing web storage cannot sign anyone out.
  saveNativeSession()
  // Sync the new access token to the Electron main process so its vault
  // calls and tour-notifier keep working past the original 1hr expiry.
  try {
    if (typeof window !== 'undefined' && window.wcsElectron?.onTokenRefreshed) {
      window.wcsElectron.onTokenRefreshed(token)
    }
  } catch {}
}

export function getToken() {
  return authToken
}

const IMPERSONATE_KEY = 'wcs_impersonate_id'
export function getImpersonateId() {
  try { return localStorage.getItem(IMPERSONATE_KEY) } catch { return null }
}
export function setImpersonateId(id) {
  try {
    if (id) localStorage.setItem(IMPERSONATE_KEY, id)
    else localStorage.removeItem(IMPERSONATE_KEY)
  } catch {}
}

export function clearToken() {
  authToken = null
  refreshToken = null
  try {
    localStorage.removeItem('wcs_token')
    localStorage.removeItem('wcs_refresh_token')
  } catch {}
  saveNativeSession()
  try { localStorage.removeItem(IMPERSONATE_KEY) } catch {}
  // Drop any cached responses from the previous session so the next user
  // doesn't see leftover data.
  apiCache.clear()
  clearSnapshots()
}

// Listeners for auth expiry (refresh failed) so the UI can redirect to login
const authExpiredListeners = new Set()
export function onAuthExpired(fn) {
  authExpiredListeners.add(fn)
  return () => authExpiredListeners.delete(fn)
}

// A request that could not reach the server, or got a gateway/cold-start page
// back. Carries no 401, so retryPolicy treats it as transient (no status at
// all reads as "fetch itself failed") and the session is kept.
function networkError(status) {
  const err = new Error("Can't reach the server — check your connection and try again")
  err.httpStatus = status
  err.network = true
  return err
}

// Dedupe concurrent refreshes — when many parallel requests 401, only one
// refresh call should hit the server; the rest await the same promise.
let refreshInFlight = null

async function attemptRefresh() {
  if (refreshInFlight) return refreshInFlight

  // Re-read from localStorage in case another tab rotated the refresh token.
  // Supabase invalidates refresh tokens on use, so a stale in-memory copy
  // would fail and bounce the user to login unnecessarily.
  let latestRefresh = refreshToken
  try {
    const stored = localStorage.getItem('wcs_refresh_token')
    if (stored) latestRefresh = stored
  } catch {}
  if (!latestRefresh) return null

  // Returns the new access token, null when the server says the session is
  // dead (400/401: the refresh token is invalid or revoked), or throws when the
  // refresh could not be tried at all (no signal, server waking up, 5xx). Only
  // null signs the user out: staff stay signed in until they sign out, so a
  // dropped connection must never cost them their session.
  refreshInFlight = (async () => {
    try {
      let res
      try {
        res = await fetch(API_URL + '/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: latestRefresh }),
        })
      } catch {
        throw networkError()
      }
      if (res.status === 400 || res.status === 401) return null
      if (!res.ok) throw networkError(res.status)
      let data
      try { data = await res.json() } catch { throw networkError(res.status) }
      if (!data?.token) throw networkError(res.status)
      setToken(data.token, data.refresh_token)
      return data.token
    } finally {
      refreshInFlight = null
    }
  })()

  return refreshInFlight
}

export async function api(path, options = {}) {
  // Cache opt-in. When `cache: true` and the endpoint is configured in
  // apiCache.TTL_BY_PATH, we serve any existing entry immediately
  // (stale-while-revalidate). If it's still fresh, skip the network entirely.
  // If it's stale, we kick off the network refresh below and replace on
  // resolve — but for v1 we keep this synchronous-from-the-caller's-view:
  // we await the fresh result and let the cached value be used by the
  // optional progressive-render path in useCancellableFetch.
  // Mutating requests (POST/PUT/PATCH/DELETE) never cache.
  const method = (options.method || 'GET').toUpperCase()
  const wantsCache = options.cache === true && method === 'GET' && apiCache.isCacheable(path)
  if (wantsCache) {
    const hit = apiCache.get(path)
    if (hit && hit.fresh) return hit.value
  }

  const doFetch = () => fetchWithAuthAndRetry(path, options)
  // `silent: true` (background refreshes) skips the top progress bar, so a
  // poll every few seconds doesn't flash it.
  const silent = options.silent === true
  if (!silent) incrementPending()
  try {
    const result = await doFetch()
    if (wantsCache) apiCache.set(path, result)
    return result
  } finally {
    if (!silent) decrementPending()
  }
}

// Internal: the actual network logic (auth header, refresh-on-401, JSON
// parse). Extracted so api() can wrap it with caching + progress counting
// without duplicating the auth flow.
async function fetchWithAuthAndRetry(path, options) {
  const isFormDataBody = typeof FormData !== 'undefined' && options.body instanceof FormData
  const headers = { ...options.headers }
  if (!isFormDataBody) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json'
  }
  if (authToken) {
    headers['Authorization'] = 'Bearer ' + authToken
  }
  const impersonateId = getImpersonateId()
  if (impersonateId) headers['X-Impersonate-Staff-Id'] = impersonateId
  // Admin › Activity shows "WCS Staff app" for requests from the native app.
  if (isNativeApp()) headers['X-WCS-Client'] = 'app'

  // Drop our custom options before passing to fetch.
  const { cache: _cache, silent: _silent, ...restOptions } = options
  const fetchOptions = { ...restOptions, headers }
  if (options.signal) fetchOptions.signal = options.signal

  let res
  try {
    res = await fetch(API_URL + path, fetchOptions)
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    throw networkError()
  }
  let data
  try {
    data = await res.json()
  } catch {
    // A body that is not JSON is usually a proxy or cold-start page rather than
    // the API, so it carries the transport code and stays retryable.
    const err = new Error('Server error — please try again')
    err.httpStatus = res.status
    throw err
  }

  // 401 handling: try refresh + retry once. Sign out only when the server
  // rejects the refresh token; if the refresh could not be tried (offline),
  // attemptRefresh throws and the session is kept for the next attempt.
  // Skip auth endpoints themselves so we never loop.
  const isAuthEndpoint = path === '/auth/login' || path === '/auth/refresh' || path === '/auth/kiosk'
  if (res.status === 401 && authToken && !isAuthEndpoint) {
    const newToken = await attemptRefresh()
    if (newToken) {
      const retryHeaders = { ...headers, Authorization: 'Bearer ' + newToken }
      const retryRes = await fetch(API_URL + path, { ...fetchOptions, headers: retryHeaders })
      let retryData
      try {
        retryData = await retryRes.json()
      } catch {
        throw new Error('Server error — please try again')
      }
      if (!retryRes.ok) {
        const retryErr = new Error(retryData.error || 'Request failed')
        // Preserve extra fields (e.g. { unknown: [...] } from validation errors)
        // without clobbering properties the Error already has (e.g. `message`).
        if (retryData && typeof retryData === 'object') {
          for (const k of Object.keys(retryData)) {
            if (!(k in retryErr)) retryErr[k] = retryData[k]
          }
        }
        throw retryErr
      }
      return retryData
    }
    clearToken()
    authExpiredListeners.forEach(fn => fn())
    const expired = new Error('Session expired — please sign in again')
    // 401 so the retry policy leaves it alone. Retrying a dead session would
    // spin three times and still land the user on the login screen, slower.
    expired.httpStatus = 401
    throw expired
  }

  if (!res.ok) {
    const err = new Error(data.error || 'Request failed')
    // Preserve extra fields (e.g. { unknown: [...] } from validation errors)
    // so callers can surface them without re-parsing the response. Never
    // overwrite a property the Error already has (esp. `message`, which
    // callers like PayrollReport.jsx regex-match against data.error).
    if (data && typeof data === 'object') {
      for (const k of Object.keys(data)) {
        if (!(k in err)) err[k] = data[k]
      }
    }
    // Named httpStatus, not status, so it cannot be clobbered by a `status`
    // field in the response body — the loop above copies those in. Retry logic
    // needs the real transport code, not whatever the payload called itself.
    err.httpStatus = res.status
    throw err
  }

  return data
}

/**
 * Same fetch shape as `api()` but targets the prospects-documents service.
 * No refresh-retry here — admin endpoints are infrequent; a 401 just bubbles.
 */
export async function prospectsApi(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers }
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken
  const res = await fetch(PROSPECTS_API_URL + path, { ...options, headers })
  let data
  try { data = await res.json() } catch { throw new Error('Server error — please try again') }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data
}

// ---- Online Join admin (prospects-documents) -----------------------------
export const onlineJoin = {
  // Locations
  listLocations: () => prospectsApi('/api/admin/online-join/locations'),
  getLocation: (id) => prospectsApi(`/api/admin/online-join/locations/${id}`),
  createLocation: (body) => prospectsApi('/api/admin/online-join/locations', { method: 'POST', body: JSON.stringify(body) }),
  updateLocation: (id, body) => prospectsApi(`/api/admin/online-join/locations/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deactivateLocation: (id) => prospectsApi(`/api/admin/online-join/locations/${id}`, { method: 'DELETE' }),
  uploadLocationPhoto: (id, dataUrl) => prospectsApi(`/api/admin/online-join/locations/${id}/photo`, { method: 'POST', body: JSON.stringify({ data_url: dataUrl }) }),
  removeLocationPhoto: (id) => prospectsApi(`/api/admin/online-join/locations/${id}/photo`, { method: 'DELETE' }),

  // Membership types (parent of plans)
  listTypes: (location) => prospectsApi('/api/admin/online-join/types' + (location ? `?location=${encodeURIComponent(location)}` : '')),
  getType: (id) => prospectsApi(`/api/admin/online-join/types/${id}`),
  createType: (body) => prospectsApi('/api/admin/online-join/types', { method: 'POST', body: JSON.stringify(body) }),
  updateType: (id, patch) => prospectsApi(`/api/admin/online-join/types/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deactivateType: (id) => prospectsApi(`/api/admin/online-join/types/${id}`, { method: 'DELETE' }),

  // Plans
  listPlans: (location, type) => prospectsApi('/api/admin/online-join/plans' + (() => {
    const qs = new URLSearchParams()
    if (location) qs.set('location', location)
    if (type) qs.set('type', type)
    const s = qs.toString()
    return s ? `?${s}` : ''
  })()),
  listPlansByType: (typeId) => prospectsApi('/api/admin/online-join/plans' + (typeId ? `?type=${encodeURIComponent(typeId)}` : '')),
  getPlan: (id) => prospectsApi(`/api/admin/online-join/plans/${id}`),
  createPlan: (body) => prospectsApi('/api/admin/online-join/plans', { method: 'POST', body: JSON.stringify(body) }),
  updatePlan: (id, body) => prospectsApi(`/api/admin/online-join/plans/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deactivatePlan: (id) => prospectsApi(`/api/admin/online-join/plans/${id}`, { method: 'DELETE' }),

  // Age rules
  listAgeRules: () => prospectsApi('/api/admin/online-join/age-rules'),
  getAgeRule: (id) => prospectsApi(`/api/admin/online-join/age-rules/${id}`),
  createAgeRule: (body) => prospectsApi('/api/admin/online-join/age-rules', { method: 'POST', body: JSON.stringify(body) }),
  updateAgeRule: (id, body) => prospectsApi(`/api/admin/online-join/age-rules/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteAgeRule: (id) => prospectsApi(`/api/admin/online-join/age-rules/${id}`, { method: 'DELETE' }),

  // Copy
  listCopy: () => prospectsApi('/api/admin/online-join/copy'),
  updateCopy: (key, copy_value) => prospectsApi(`/api/admin/online-join/copy/${encodeURIComponent(key)}`, { method: 'PATCH', body: JSON.stringify({ copy_value }) }),

  // Signups (read-only)
  listSignups: (params = {}) => {
    const qs = new URLSearchParams(params).toString()
    return prospectsApi('/api/admin/online-join/signups' + (qs ? '?' + qs : ''))
  },
  getSignup: (id) => prospectsApi(`/api/admin/online-join/signups/${id}`),
  listDuesAdjustments: () => prospectsApi('/api/admin/online-join/dues-adjustments'),
  retryDuesAdjustment: (id) => prospectsApi(`/api/admin/online-join/dues-adjustments/${id}/retry`, { method: 'POST' }),

  // ABC plan discovery (used by Plans editor "Pull from ABC")
  abcPlans: (clubNumber) => prospectsApi(`/api/admin/online-join/abc-plans/${encodeURIComponent(clubNumber)}`),
  abcPlanDetails: (clubNumber, planId) => prospectsApi(`/api/admin/online-join/abc-plans/${encodeURIComponent(clubNumber)}/${encodeURIComponent(planId)}`),

  invalidateCache: () => prospectsApi('/api/admin/online-join/cache/invalidate', { method: 'POST' }),
}

// ---- VIP Referrals admin (prospects-documents) ---------------------------
export const vipReferrals = {
  listSubmissions: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v != null && v !== '')
    ).toString()
    return prospectsApi('/api/admin/vip-referrals/submissions' + (qs ? `?${qs}` : ''))
  },
  getSubmission: (id) => prospectsApi(`/api/admin/vip-referrals/submissions/${id}`),
  retryRecipient: (id) => prospectsApi(`/api/admin/vip-referrals/recipients/${id}/retry`, { method: 'POST' }),
  listConfig: () => prospectsApi('/api/admin/vip-referrals/config'),
  updateConfig: (slug, body) => prospectsApi(`/api/admin/vip-referrals/config/${encodeURIComponent(slug)}`, { method: 'PATCH', body: JSON.stringify(body) }),
}

// ---- Paychex Training admin (prospects-documents) ------------------------

export async function login(email, password) {
  const data = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  setToken(data.token, data.refresh_token)
  return data
}

// Best-effort server logout (clears wcs_session cookie + revokes Supabase
// session). Always clears local state, even if the network call fails.
// Fire-and-forget on the server side so the UI doesn't wait.
export function logout() {
  const token = authToken
  try {
    fetch(API_URL + '/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    }).catch(() => {})
  } catch {}
  clearToken()
}

export async function changePassword(newPassword) {
  const data = await api('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ new_password: newPassword }),
  })
  // Changing the password revokes the session that authorized the request, so
  // the server signs back in and returns a fresh session. Adopt it before any
  // follow-up call (getMe etc.) fires with the now-dead token.
  if (data?.token) setToken(data.token, data.refresh_token)
  return data
}

export async function resetPassword(email) {
  return api('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

// Finish a reset from the emailed link. The token comes out of the URL hash;
// the server verifies it with Supabase and sets the password.
export async function completePasswordReset(accessToken, newPassword) {
  return api('/auth/reset-password/complete', {
    method: 'POST',
    body: JSON.stringify({ access_token: accessToken, new_password: newPassword }),
  })
}

export async function getMe() {
  return api('/auth/me')
}

// Per-user portal UI preferences (appearance + pinned shortcuts). See
// lib/uiPrefs.js for the sync layer that keeps these and localStorage in step.
export async function getUiPreferences() {
  return api('/ui-preferences')
}

export async function saveUiPreferences(prefs) {
  return api('/ui-preferences', { method: 'PUT', body: JSON.stringify({ prefs }) })
}

// Home-screen backgrounds. The bucket is private, so every url here is a
// short-lived signed URL: fetch, use, discard. Never persist one.
export async function listBackgrounds() {
  return api('/backgrounds')
}

export async function uploadBackground(file) {
  const fd = new FormData(); fd.append('file', file)
  return api('/backgrounds', { method: 'POST', body: fd })
}

export async function deleteBackground(id) {
  return api('/backgrounds/' + encodeURIComponent(id), { method: 'DELETE' })
}

export async function uploadSharedBackground(file) {
  const fd = new FormData(); fd.append('file', file)
  return api('/backgrounds/shared', { method: 'POST', body: fd })
}

export async function deleteSharedBackground(id) {
  return api('/backgrounds/shared/' + encodeURIComponent(id), { method: 'DELETE' })
}

// Per-user "What's New" read state (highest changelog entry id seen).
export async function getChangelogSeen() {
  return api('/changelog/seen')
}
export async function setChangelogSeen(last_seen_id) {
  return api('/changelog/seen', { method: 'POST', body: JSON.stringify({ last_seen_id }) })
}

// Admin - Staff
export async function getStaff() {
  return api('/admin/staff')
}

export async function createStaff(data) {
  return api('/admin/staff', { method: 'POST', body: JSON.stringify(data) })
}

export async function startImpersonation(staffId) {
  return api('/admin/impersonate/' + staffId, { method: 'POST' })
}

export async function updateStaff(id, data) {
  return api('/admin/staff/' + id, { method: 'PUT', body: JSON.stringify(data) })
}

export async function deleteStaff(id) {
  return api('/admin/staff/' + id, { method: 'DELETE' })
}

export async function setStaffActive(id, isActive) {
  return api('/admin/staff/' + id + '/active', {
    method: 'PUT',
    body: JSON.stringify({ is_active: isActive }),
  })
}

// Admin - Bulk Import
export async function downloadStaffTemplate() {
  const headers = {}
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken
  const res = await fetch(API_URL + '/admin/staff/template', { headers })
  if (!res.ok) throw new Error('Failed to download template')
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'wcs-staff-import-template.xlsx'
  a.click()
  URL.revokeObjectURL(url)
}

// Admin - Activity log CSV export (same filters as /audit-log).
export async function downloadActivityCsv(params = {}) {
  const headers = {}
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== ''))
  const res = await fetch(API_URL + '/audit-log/export.csv?' + qs.toString(), { headers })
  if (!res.ok) throw new Error('Failed to export activity')
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'activity-' + new Date().toISOString().slice(0, 10) + '.csv'
  a.click()
  URL.revokeObjectURL(url)
}

// Admin - ABC Employee Roster export. Returns one .xlsx with a tab per
// location for managers to mark who is still employed and who isn't.
export async function downloadEmployeeRoster({ activeOnly = false, clubs = null } = {}) {
  const headers = {}
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken
  const params = new URLSearchParams()
  if (activeOnly) params.set('active-only', '1')
  if (clubs && clubs.length) params.set('clubs', clubs.join(','))
  const qs = params.toString()
  const url = `${API_URL}/admin/exports/abc-employee-roster.xlsx${qs ? '?' + qs : ''}`
  const res = await fetch(url, { headers })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(text || `Failed to download employee roster (HTTP ${res.status})`)
  }
  const blob = await res.blob()
  const blobUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = 'abc-employee-roster.xlsx'
  a.click()
  URL.revokeObjectURL(blobUrl)
}

// 12-Month Trends Excel export. `locationSlug` is 'all' or comma-separated
// slugs (matches LocationMultiSelect value shape). `endMonth` is YYYY-MM or
// null (server defaults to current month).
export async function downloadTrends12moReport({ locationSlug = 'all', endMonth = null } = {}) {
  const headers = {}
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken
  const params = new URLSearchParams()
  if (locationSlug && locationSlug !== 'all') params.set('location_slug', locationSlug)
  if (endMonth) params.set('end_month', endMonth)
  const qs = params.toString()
  const url = `${API_URL}/admin/exports/trends-12mo.xlsx${qs ? '?' + qs : ''}`
  const res = await fetch(url, { headers })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    let msg = text
    try { msg = JSON.parse(text).error || text } catch { /* leave text */ }
    throw new Error(msg || `Failed to generate trends report (HTTP ${res.status})`)
  }
  const blob = await res.blob()
  const blobUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = blobUrl
  const monthLabel = endMonth || new Date().toISOString().slice(0, 7)
  a.download = `WCS-Trends-12mo-${monthLabel}.xlsx`
  a.click()
  URL.revokeObjectURL(blobUrl)
}

export async function importStaff(file) {
  const headers = { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken
  const res = await fetch(API_URL + '/admin/staff/import', {
    method: 'POST',
    headers,
    body: file,
  })
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error(data.error || 'Import failed'), { data })
  return data
}

// Config - Tiles
export async function getTiles(locationId) {
  const qs = locationId ? '?location_id=' + locationId : ''
  return api('/config/tiles' + qs)
}

export async function createTile(data) {
  return api('/config/tiles', { method: 'POST', body: JSON.stringify(data) })
}

export async function updateTile(id, data) {
  return api('/config/tiles/' + id, { method: 'PUT', body: JSON.stringify(data) })
}

export async function deleteTile(id) {
  return api('/config/tiles/' + id, { method: 'DELETE' })
}

// Config - Locations
export async function getLocations() {
  return api('/config/locations')
}

// --- Till-close auto-print -------------------------------------------------
export async function getPrintDevices() {
  return api('/print/devices')
}
export async function updatePrintDevice(installId, data) {
  return api('/print/devices/' + encodeURIComponent(installId), {
    method: 'PUT', body: JSON.stringify(data),
  })
}
export async function testPrintDevice(installId) {
  return api('/print/devices/' + encodeURIComponent(installId) + '/test', { method: 'POST' })
}
export async function getPrintAutomations() {
  return api('/print/automations')
}
export async function updatePrintAutomation(slug, data) {
  return api('/print/automations/' + encodeURIComponent(slug), {
    method: 'PUT', body: JSON.stringify(data),
  })
}

// Day One PT program generator — admin monitor (pt_programs)
export async function getDayOnePrograms(params = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString()
  return api('/admin/day-one-programs' + (qs ? '?' + qs : ''))
}

// Launcher installs (kiosk registry) + one-time location deep links
export async function getKioskInstalls() {
  return api('/launcher/installs')
}

export async function updateKioskInstall(id, data) {
  return api('/launcher/installs/' + id, { method: 'PATCH', body: JSON.stringify(data) })
}

export async function deleteKioskInstall(id) {
  return api('/launcher/installs/' + id, { method: 'DELETE' })
}

export async function getKioskLinks() {
  return api('/launcher/links')
}

export async function createKioskLink(data) {
  return api('/launcher/links', { method: 'POST', body: JSON.stringify(data) })
}

// Config - Role Visibility
export async function updateRoleVisibility(updates) {
  return api('/config/role-visibility', {
    method: 'PUT',
    body: JSON.stringify({ updates }),
  })
}

// Config - RBAC v2 custom roles
export async function getRolesAdmin() {
  return api('/config/roles')
}

export async function createRole(body) {
  return api('/config/roles', { method: 'POST', body: JSON.stringify(body) })
}

export async function renameRole(id, name) {
  return api('/config/roles/' + id, { method: 'PATCH', body: JSON.stringify({ name }) })
}

export async function deleteRole(id) {
  return api('/config/roles/' + id, { method: 'DELETE' })
}

// RBAC v2 — per-person permission overrides
export async function getStaffOverrides(id) {
  return api('/admin/staff/' + id + '/overrides')
}

export async function updateStaffOverrides(id, items) {
  return api('/admin/staff/' + id + '/overrides', {
    method: 'PUT',
    body: JSON.stringify({ items }),
  })
}

// Appointments
export async function getAppointments(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/appointments' + (qs ? '?' + qs : ''))
}

// Tours
export async function getTours(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/tours' + (qs ? '?' + qs : ''), options)
}

// Reports
export async function getMembershipReport(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/membership' + (qs ? '?' + qs : ''), options)
}

// When the sync last refreshed report data (for an "Updated X ago" header stamp).
export async function getDataFreshness(options = {}) {
  return api('/reports/data-freshness', options)
}

export async function getSpeedToLead(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/speed-to-lead' + (qs ? '?' + qs : ''), options)
}

export async function getSpeedToLeadAudit(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/speed-to-lead/audit' + (qs ? '?' + qs : ''), options)
}

// Experimental: raw + business-hours speed per lead, plus both medians.
export async function getSpeedToLeadBusinessAudit(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/speed-to-lead/business-audit' + (qs ? '?' + qs : ''), options)
}

// Per-club staffed window for Business-Hours Speed to Lead (admin only).
export async function getStlBusinessHours() {
  return api('/admin/stl-business-hours')
}

export async function saveStlBusinessHours(locationId, body) {
  return api('/admin/stl-business-hours/' + encodeURIComponent(locationId), { method: 'PUT', body: JSON.stringify(body) })
}

// How many active members pay each price, grouped by club × type × frequency ×
// price. One fetch backs every view — the client pivots and filters it.
export async function getMembershipPriceBreakdown(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/membership-price-breakdown' + (qs ? '?' + qs : ''), options)
}

// Excel export of the price breakdown: a price × club summary sheet plus the
// member-level detail list. `basis` picks which price column groups the summary.
export async function downloadMembershipPriceDetail({ locationSlug = 'all', basis = 'monthly' } = {}) {
  const headers = {}
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken
  const params = new URLSearchParams()
  if (locationSlug && locationSlug !== 'all') params.set('location_slug', locationSlug)
  if (basis) params.set('basis', basis)
  const qs = params.toString()
  const url = `${API_URL}/reports/membership-price-detail.xlsx${qs ? '?' + qs : ''}`
  const res = await fetch(url, { headers })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    let msg = text
    try { msg = JSON.parse(text).error || text } catch { /* leave text */ }
    throw new Error(msg || `Failed to generate price breakdown (HTTP ${res.status})`)
  }
  const blob = await res.blob()
  const blobUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = blobUrl
  const locLabel = !locationSlug || locationSlug === 'all' ? 'All-Clubs' : locationSlug
  a.download = `WCS-Membership-Price-Breakdown-${locLabel}.xlsx`
  a.click()
  // Defer revoke so the browser can start the download before the blob URL is
  // freed (a synchronous revoke races the download in some browsers).
  setTimeout(() => URL.revokeObjectURL(blobUrl), 100)
}

// Same two tables as the .xlsx, written to a new Google Sheet in the user's own
// Drive. Resolves to { url }. Throws with code 'google_not_connected' (HTTP 412)
// when the user hasn't linked their Google account yet.
export async function exportMembershipPriceToSheet({ locationSlug = 'all', basis = 'monthly' } = {}) {
  const params = new URLSearchParams()
  if (locationSlug && locationSlug !== 'all') params.set('location_slug', locationSlug)
  if (basis) params.set('basis', basis)
  const qs = params.toString()
  return api('/reports/membership-price-detail/export-sheet' + (qs ? '?' + qs : ''), {
    method: 'POST',
  })
}

export async function getPTReport(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/pt' + (qs ? '?' + qs : ''), options)
}

export async function getPTRoster(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/pt-roster' + (qs ? '?' + qs : ''), options)
}

export async function getPTProjections(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/pt-projections' + (qs ? '?' + qs : ''), options)
}

export async function getPTNewClients(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/pt-new-clients' + (qs ? '?' + qs : ''), options)
}

export async function getSessionFrequency(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/session-frequency' + (qs ? '?' + qs : ''), options)
}

export async function getDeactivatedPT(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/deactivated-pt' + (qs ? '?' + qs : ''), options)
}

export async function getDeactivatedPTMember({ memberId, locationSlug }, options = {}) {
  const qs = new URLSearchParams({ location_slug: locationSlug }).toString()
  return api(`/reports/deactivated-pt/member/${encodeURIComponent(memberId)}?${qs}`, options)
}

export async function getPTHealth(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/pt-health' + (qs ? '?' + qs : ''), options)
}


export async function getSalespersonStats(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/salesperson-stats' + (qs ? '?' + qs : ''), options)
}

export async function getClubHealthReport(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/club-health' + (qs ? '?' + qs : ''), options)
}

export async function getCancelsReport(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/cancels' + (qs ? '?' + qs : ''), options)
}

export async function getCheckinsReport(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/checkins' + (qs ? '?' + qs : ''), options)
}

export async function getPTSessionsReport(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/pt-sessions' + (qs ? '?' + qs : ''), options)
}

export async function getPTSessionsTrainer(employeeId, params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api(`/reports/pt-sessions/trainer/${encodeURIComponent(employeeId)}` + (qs ? '?' + qs : ''), options)
}

export async function getPayrollReport(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/payroll' + (qs ? '?' + qs : ''), options)
}

export async function exportPayrollToSheet(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/payroll/export-sheet' + (qs ? '?' + qs : ''), {
    method: 'POST',
  })
}

export async function exportL10ToSheet({ title, spec, rows }) {
  return api('/analytics/l10/export-sheet', {
    method: 'POST',
    body: JSON.stringify({ title, spec, rows }),
  })
}

// ---- Per-user Google Sheets connection ----
export async function getGoogleSheetsStatus() {
  return api('/google-sheets/status')
}

export async function startGoogleSheetsAuth() {
  return api('/google-sheets/authorize-url', { method: 'POST' })
}

export async function disconnectGoogleSheets() {
  return api('/google-sheets/disconnect', { method: 'POST' })
}

export async function getSyncStatus() {
  return api('/sync-status')
}

export async function isSyncRunning() {
  try {
    const data = await api('/sync-status')
    return data.abc_sync_running || false
  } catch { return false }
}

// Referral Rewards
export async function getReferralRewards({ needsReview = false } = {}) {
  const q = needsReview ? '?needs_review=true' : ''
  return api(`/referral-rewards${q}`)
}

export async function resolveReferralReward(id) {
  return api(`/referral-rewards/${id}/resolve`, { method: 'POST' })
}

// Marketing Tracker
export async function getMarketingEfforts(params = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleaned[k] = v
  }
  const qs = new URLSearchParams(cleaned).toString()
  return api('/marketing-tracker' + (qs ? '?' + qs : ''))
}

export async function createMarketingEffort(data) {
  return api('/marketing-tracker', { method: 'POST', body: JSON.stringify(data) })
}

export async function updateMarketingEffort(id, data) {
  return api('/marketing-tracker/' + id, { method: 'PUT', body: JSON.stringify(data) })
}

export async function deleteMarketingEffort(id) {
  return api('/marketing-tracker/' + id, { method: 'DELETE' })
}

export async function updateMarketingEffortStatus(id, status) {
  return api('/marketing-tracker/' + id + '/status', { method: 'PATCH', body: JSON.stringify({ status }) })
}

// Marketing Needs List
export async function getMarketingNeeds(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/marketing-tracker/needs' + (qs ? '?' + qs : ''))
}
export async function createMarketingNeed(data) {
  return api('/marketing-tracker/needs', { method: 'POST', body: JSON.stringify(data) })
}
export async function updateMarketingNeed(id, data) {
  return api('/marketing-tracker/needs/' + id, { method: 'PATCH', body: JSON.stringify(data) })
}
export async function deleteMarketingNeed(id) {
  return api('/marketing-tracker/needs/' + id, { method: 'DELETE' })
}
export async function getMarketingNeedComments(id) {
  return api('/marketing-tracker/needs/' + id + '/comments')
}
export async function addMarketingNeedComment(id, body) {
  return api('/marketing-tracker/needs/' + id + '/comments', { method: 'POST', body: JSON.stringify({ body }) })
}

// Marketing Research (AI web-search)
export async function getMarketingResearch(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/marketing-tracker/research' + (qs ? '?' + qs : ''))
}
export async function runMarketingResearch(location) {
  return api('/marketing-tracker/research/run', { method: 'POST', body: JSON.stringify({ location }) })
}
export async function updateMarketingResearch(id, status) {
  return api('/marketing-tracker/research/' + id, { method: 'PATCH', body: JSON.stringify({ status }) })
}
export async function deleteMarketingResearch(id) {
  return api('/marketing-tracker/research/' + id, { method: 'DELETE' })
}

export async function getMarketingEffortComments(id) {
  return api('/marketing-tracker/' + id + '/comments')
}

export async function addMarketingEffortComment(id, body) {
  return api('/marketing-tracker/' + id + '/comments', { method: 'POST', body: JSON.stringify({ body }) })
}

export async function getMarketingDriveFolder(folderId) {
  return api('/marketing-tracker/drive-folder?folder_id=' + encodeURIComponent(folderId))
}

export async function uploadMarketingAsset(file) {
  const fd = new FormData()
  fd.append('file', file)
  return api('/marketing-tracker/upload', { method: 'POST', body: fd })
}

// Monthly club memo.
export async function getLiveMemo(club) {
  return api('/memos/live' + (club ? '?club=' + encodeURIComponent(club) : ''))
}
export async function getMemosManage() {
  return api('/memos/manage')
}
export async function saveMainMemo(month, data) {
  return api('/memos/editions/' + month, { method: 'PUT', body: JSON.stringify(data) })
}
export async function saveClubMemo(id, slug, data) {
  return api('/memos/editions/' + id + '/clubs/' + slug, { method: 'PUT', body: JSON.stringify(data) })
}
export async function publishClubMemo(id, slug, data) {
  return api('/memos/editions/' + id + '/clubs/' + slug + '/publish', { method: 'POST', body: JSON.stringify(data) })
}
export async function getClubMemoImagePlan(slug) {
  return api('/memos/clubs/' + slug + '/image-plan')
}
export async function uploadClubMemoImage(slug, key, blob) {
  return api('/memos/clubs/' + slug + '/image?key=' + encodeURIComponent(key), { method: 'POST', body: blob, headers: { 'Content-Type': 'image/png' } })
}
export async function retryClubIpad(slug) {
  return api('/memos/clubs/' + slug + '/ipad-retry', { method: 'POST', body: '{}' })
}
export async function endClubNote(month, slug, noteId) {
  return api('/memos/editions/' + month + '/clubs/' + slug + '/end', { method: 'POST', body: JSON.stringify({ note_id: noteId }) })
}

// GM Event Calendar — events-only, club-scoped view of the Marketing Tracker
// (same rows, type 'event'). Status is set by Marketing, not here.
export async function getEventCalendar() {
  return api('/event-calendar')
}
export async function createCalendarEvent(data) {
  return api('/event-calendar', { method: 'POST', body: JSON.stringify(data) })
}
export async function updateCalendarEvent(id, data) {
  return api('/event-calendar/' + id, { method: 'PUT', body: JSON.stringify(data) })
}
export async function deleteCalendarEvent(id) {
  return api('/event-calendar/' + id, { method: 'DELETE' })
}
export async function getCalendarEventComments(id) {
  return api('/event-calendar/' + id + '/comments')
}
export async function addCalendarEventComment(id, body) {
  return api('/event-calendar/' + id + '/comments', { method: 'POST', body: JSON.stringify({ body }) })
}

// Inventory (experimental)
function inventoryQs(params = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleaned[k] = v
  }
  const qs = new URLSearchParams(cleaned).toString()
  return qs ? '?' + qs : ''
}

export async function getInventoryItems(params = {}) {
  return api('/inventory/items' + inventoryQs(params))
}

export async function getInventoryCategories() {
  return api('/inventory/items/categories')
}

export async function lookupInventoryUpc(code, params = {}) {
  return api('/inventory/upc/' + encodeURIComponent(code) + inventoryQs(params))
}

export async function getInventoryItemMovements(id) {
  return api('/inventory/items/' + id + '/movements')
}

export async function adjustInventoryItem(id, data) {
  return api('/inventory/items/' + id + '/adjust', { method: 'POST', body: JSON.stringify(data) })
}

export async function updateInventoryItem(id, data) {
  return api('/inventory/items/' + id, { method: 'PATCH', body: JSON.stringify(data) })
}

// Reorder levels — per-club, per-category reorder points (read lead+, write manager+).
export async function getReorderLevels(params = {}) {
  return api('/inventory/reorder-levels' + inventoryQs(params))
}

// Set/clear one level. reorder_point null/'' clears it (category untracked).
export async function setReorderLevel({ location_slug, category, reorder_point }) {
  return api('/inventory/reorder-levels', {
    method: 'PUT',
    body: JSON.stringify({ location_slug, category, reorder_point }),
  })
}

// Shopping lists (per-club reorder checklists, lead+).
export async function getShoppingLists(params = {}) {
  return api('/inventory/shopping-lists' + inventoryQs(params))
}

export async function createShoppingList({ location_slug, name }) {
  return api('/inventory/shopping-lists', { method: 'POST', body: JSON.stringify({ location_slug, name }) })
}

export async function getShoppingList(id) {
  return api('/inventory/shopping-lists/' + id)
}

export async function renameShoppingList(id, name) {
  return api('/inventory/shopping-lists/' + id, { method: 'PATCH', body: JSON.stringify({ name }) })
}

export async function deleteShoppingList(id) {
  return api('/inventory/shopping-lists/' + id, { method: 'DELETE' })
}

export async function addShoppingListItem(id, inventory_item_id) {
  return api('/inventory/shopping-lists/' + id + '/items', { method: 'POST', body: JSON.stringify({ inventory_item_id }) })
}

export async function removeShoppingListItem(id, listItemId) {
  return api('/inventory/shopping-lists/' + id + '/items/' + listItemId, { method: 'DELETE' })
}

export async function getInventoryTransactions(params = {}) {
  return api('/inventory/transactions' + inventoryQs(params))
}

export async function getInventorySummary(params = {}) {
  return api('/inventory/summary' + inventoryQs(params))
}

// Till / cash drawer reconciliation (manager+): counted vs expected per club/day.
// params: { location_slug, from, to } (location_slug '' = all the caller may see).
export async function getTillReconciliation(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/till/reconciliation' + (qs ? '?' + qs : ''))
}

// Till cash movements (lead+): money taken out of or put into a drawer, logged
// in the portal instead of rung on the register.
// params: { location_slug, from?, to? } — dates default to today (Pacific).
export async function getTillMovements(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/till/movements' + (qs ? '?' + qs : ''))
}

// body: { location_slug, direction: 'out'|'in', reason, amount, note?, business_date? }
export async function createTillMovement(body) {
  return api('/till/movements', { method: 'POST', body: JSON.stringify(body) })
}

// Voids never delete — the entry stays on the record with who voided it and why.
export async function voidTillMovement(id, voidReason) {
  return api(`/till/movements/${id}/void`, { method: 'POST', body: JSON.stringify({ void_reason: voidReason }) })
}

// Per-club till settings (standard float). Read/write manager+; editor is admin-only.
export async function getTillSettings() {
  return api('/till/settings')
}

export async function setTillFloat(location_slug, standard_float) {
  return api('/till/settings', { method: 'PUT', body: JSON.stringify({ location_slug, standard_float }) })
}

// Transformation Challenge report (seasonal; on/off in Admin -> Challenge Report).
export async function getChallengeSettings() {
  const res = await api('/reports/challenge/settings')
  try { localStorage.setItem(CHALLENGE_ON_KEY, res?.settings?.enabled ? '1' : '0') } catch { /* ignore */ }
  return res
}

// Whether the Challenge report was on last time this device checked, so the
// report list can draw with or without it straight away instead of shifting
// once the setting arrives. null = never checked here.
const CHALLENGE_ON_KEY = 'wcs-challenge-on'
export function lastKnownChallengeOn() {
  try {
    const v = localStorage.getItem(CHALLENGE_ON_KEY)
    return v === '1' ? true : v === '0' ? false : null
  } catch { return null }
}

export async function saveChallengeSettings(settings) {
  try { if (settings && 'enabled' in settings) localStorage.setItem(CHALLENGE_ON_KEY, settings.enabled ? '1' : '0') } catch { /* ignore */ }
  return api('/reports/challenge/settings', { method: 'PUT', body: JSON.stringify(settings) })
}

export async function getChallengeReport({ refresh = false } = {}) {
  return api('/reports/challenge' + (refresh ? '?refresh=1' : ''))
}

// Email Marketing report — GHL email campaign sends + stats (from email_stats).
export async function getEmailMarketingCampaigns(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/email-marketing/campaigns' + (qs ? '?' + qs : ''))
}

// Workflow email performance over a date range, derived from daily snapshots.
export async function getEmailMarketingAutomations(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/email-marketing/automations' + (qs ? '?' + qs : ''))
}

// SMS engagement per automated text (clustered by message-body fingerprint).
export async function getSmsMarketingTemplates(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/sms-marketing/templates' + (qs ? '?' + qs : ''))
}

export async function setSmsTemplateLabel(key, label, template_keys, prev_label) {
  return api(`/sms-marketing/templates/${encodeURIComponent(key)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      label,
      ...(template_keys ? { template_keys } : {}),
      ...(prev_label ? { prev_label } : {}),
    }),
  })
}

export async function getInventoryInvoices() {
  return api('/inventory/invoices')
}

export async function getInventoryMovements() {
  return api('/inventory/movements')
}

export async function createInventoryInvoice(fields, files) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null && v !== '') fd.append(k, v)
  }
  const list = Array.isArray(files) ? files : (files ? [files] : [])
  for (const f of list) fd.append('files', f)
  return api('/inventory/invoices', { method: 'POST', body: fd })
}

export async function parseInventoryInvoice(invoiceId) {
  return api('/inventory/invoices/' + invoiceId + '/parse', { method: 'POST' })
}

export async function addInventoryInvoiceFiles(invoiceId, files) {
  const fd = new FormData()
  for (const f of (Array.isArray(files) ? files : [files])) fd.append('files', f)
  return api('/inventory/invoices/' + invoiceId + '/files', { method: 'POST', body: fd })
}

export async function previewVendorPriceList(file) {
  const fd = new FormData(); fd.append('file', file)
  return api('/inventory/price-list/preview', { method: 'POST', body: fd })
}

export async function applyVendorPriceList(file, vendor, updateCosts) {
  const fd = new FormData(); fd.append('file', file)
  if (vendor) fd.append('vendor', vendor)
  fd.append('update_costs', updateCosts ? 'true' : 'false')
  return api('/inventory/price-list/apply', { method: 'POST', body: fd })
}

export async function deleteInventoryInvoiceFile(invoiceId, fileId) {
  return api('/inventory/invoices/' + invoiceId + '/files/' + fileId, { method: 'DELETE' })
}

export async function addInventoryInvoiceItem(invoiceId, data) {
  return api('/inventory/invoices/' + invoiceId + '/items', { method: 'POST', body: JSON.stringify(data) })
}

export async function deleteInventoryInvoiceItem(invoiceId, lineId) {
  return api('/inventory/invoices/' + invoiceId + '/items/' + lineId, { method: 'DELETE' })
}

export async function receiveInventoryInvoice(invoiceId) {
  return api('/inventory/invoices/' + invoiceId + '/receive', { method: 'POST' })
}

export async function deleteInventoryInvoice(invoiceId) {
  return api('/inventory/invoices/' + invoiceId, { method: 'DELETE' })
}

export async function startInventorySync(kind = 'all', locationSlug) {
  return api('/inventory/sync', { method: 'POST', body: JSON.stringify({ kind, location_slug: locationSlug }) })
}

export async function getInventorySyncStatus() {
  return api('/inventory/sync-status')
}

export async function getInventoryAudit(params = {}) {
  return api('/inventory/audit' + inventoryQs(params))
}

export async function importInventoryCosts(file) {
  const fd = new FormData()
  fd.append('file', file)
  return api('/inventory/cost-import', { method: 'POST', body: fd })
}

export async function getInventoryEmployeeSpend(params = {}) {
  return api('/inventory/employee-spend' + inventoryQs(params))
}

export async function getInventoryShrinkage(params = {}) {
  return api('/inventory/shrinkage' + inventoryQs(params))
}

export async function getInventoryReceived(params = {}) {
  return api('/inventory/received' + inventoryQs(params))
}

export async function getInventoryCompliance(params = {}) {
  return api('/inventory/compliance' + inventoryQs(params))
}

// Per-day restock/count activity for the compliance drill-down.
// params: { location_slug, from, to } (YYYY-MM-DD).
export async function getInventoryComplianceActivity(params = {}) {
  return api('/inventory/compliance/activity' + inventoryQs(params))
}

// Day One Tracker
export async function getDayOneTrackerAppointments(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/day-one-tracker/appointments' + (qs ? '?' + qs : ''), options)
}

// submitDayOneResult and getDayOneFieldOptions are deliberately gone.
// They POSTed to /day-one-tracker/submit, which writes to GHL custom fields and
// NOT to day_one_appointments. Three separate modals used them and left 27 Day
// Ones with an outcome GHL knew about and the portal did not. Outcomes are now
// recorded through the embedded form (DayOneOutcomeFrame), which writes both.

// Tour Intake (front-desk gym-tour queue)
export async function getTourIntakes(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/tour-intake' + (qs ? '?' + qs : ''))
}

export async function updateTourIntake(id, data) {
  return api('/tour-intake/' + id, {
    method: 'PATCH',
    body: JSON.stringify(data),
  })
}

// --- Standalone Tour Check-In: PUBLIC endpoints (no auth token) ---
async function publicFetch(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) }
  const res = await fetch(API_URL + path, { ...options, headers })
  if (!res.ok) {
    let msg = 'Request failed'
    try { msg = (await res.json()).error || msg } catch {}
    throw new Error(msg)
  }
  return res.json()
}

// Login-free, read-only Help Center for the front desk iPads (help.html?token=...).
export const publicHelpCenter = {
  get: (token) => publicFetch(`/public/help-center/${encodeURIComponent(token)}`),
}

// Admin: the front desk Help Center link.
export const helpCenterFrontDeskLink = {
  get: () => api('/help-center/front-desk-link'),
  regenerate: () => api('/help-center/front-desk-link/regenerate', { method: 'POST' }),
}

// Login-free Group X headcount link (groupx.html?token=...).
export const publicGroupXAttendance = {
  get: (token) => publicFetch(`/public/group-x-attendance/${encodeURIComponent(token)}`),
  save: (token, eventId, headcount, notes) =>
    publicFetch(`/public/group-x-attendance/${encodeURIComponent(token)}/classes/${encodeURIComponent(eventId)}`, {
      method: 'PUT',
      body: JSON.stringify({ headcount, notes }),
    }),
}

export const groupXAttendanceLinks = {
  list: () => api('/admin/group-x-attendance-links'),
  regenerate: (clubNumber) =>
    api(`/admin/group-x-attendance-links/${clubNumber}/regenerate`, { method: 'POST' }),
}

// Login-free childcare check-in link (childcare.html?token=...).
export const publicChildcare = {
  get: (token) => publicFetch(`/public/childcare/${encodeURIComponent(token)}`),
  view: (token) => publicFetch(`/public/childcare-view/${encodeURIComponent(token)}`),
  checkin: (token, body) =>
    publicFetch(`/public/childcare/${encodeURIComponent(token)}/checkin`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  checkout: (token, id, body) =>
    publicFetch(`/public/childcare/${encodeURIComponent(token)}/visits/${encodeURIComponent(id)}/checkout`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
}

export const childcareLinks = {
  list: () => api('/admin/childcare-links'),
  // kind: 'form' (check-in) or 'view' (read-only room board)
  regenerate: (clubNumber, kind) =>
    api(`/admin/childcare-links/${clubNumber}/regenerate?kind=${kind}`, { method: 'POST' }),
}

export const publicTour = {
  get: (token) => publicFetch(`/public/tour/${token}`),
  employees: (token) => publicFetch(`/public/tour/${token}/employees`),
  saveOutcome: (token, id, body) =>
    publicFetch(`/public/tour/${token}/intake/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  subscribe: (token, subscription) =>
    publicFetch(`/public/tour/${token}/subscribe`, {
      method: 'POST',
      body: JSON.stringify({ subscription }),
    }),
  // Extend a lapsed trial from the queue. Prospects only; a real member comes
  // back as an error the UI shows verbatim.
  // What the contact already says about who sent them.
  referral: (token, id) => publicFetch(`/public/tour/${token}/intake/${id}/referral`),
  // Whether this card is somebody who already trains here.
  abcStatus: (token, id) => publicFetch(`/public/tour/${token}/intake/${id}/abc-status`),
  // Take a card off the queue WITHOUT recording a tour. The server has always
  // accepted this; nothing ever called it, so the only way to clear a card was
  // to complete it as a tour.
  dismiss: (token, id) =>
    publicFetch(`/public/tour/${token}/intake/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'cancelled' }),
    }),
  // Backs the "who referred you" picker. Our synced abc_members, not ABC.
  memberSearch: (token, q) =>
    publicFetch(`/public/tour/${token}/member-search?q=${encodeURIComponent(q)}`),
  giveTrialDays: (token, id, days) =>
    publicFetch(`/public/tour/${token}/intake/${id}/trial-days`, {
      method: 'POST',
      body: JSON.stringify({ days }),
    }),
}

// --- Tour Check-In admin (authed) ---
export const tourAdmin = {
  list: () => api('/admin/tour-locations'),
  update: (locationId, body) =>
    api('/admin/tour-locations/' + locationId, { method: 'PUT', body: JSON.stringify(body) }),
  regenerate: (locationId) =>
    api('/admin/tour-locations/' + locationId + '/regenerate-token', { method: 'POST' }),
  searchReferrers: (q) =>
    api('/admin/tour-locations/referrer-search?q=' + encodeURIComponent(q)),
}

// Tour check-in outcomes (Admin -> Tour Check-In -> Outcomes): which clubs see
// each one and how long a pass it hands out.
export const tourOutcomesAdmin = {
  list: () => api('/admin/tour-outcomes'),
  create: (body) => api('/admin/tour-outcomes', { method: 'POST', body: JSON.stringify(body) }),
  update: (outcome, body) =>
    api('/admin/tour-outcomes/' + encodeURIComponent(outcome), { method: 'PUT', body: JSON.stringify(body) }),
  remove: (outcome) => api('/admin/tour-outcomes/' + encodeURIComponent(outcome), { method: 'DELETE' }),
  reorder: (outcomes) =>
    api('/admin/tour-outcomes/reorder', { method: 'PUT', body: JSON.stringify({ outcomes }) }),
}

// Per-club outbound webhook URLs (Admin -> Club Integrations). Consumed by the
// prospects---documents service; see auth/migrations/075_club_integrations.sql.
// Admin -> Clubs: the club list itself (public.clubs). routes/clubsAdmin.js.
export const clubsAdmin = {
  list: () => api('/admin/clubs'),
  create: (body) => api('/admin/clubs', { method: 'POST', body: JSON.stringify(body) }),
  update: (clubNumber, body) =>
    api('/admin/clubs/' + clubNumber, { method: 'PUT', body: JSON.stringify(body) }),
  uploadPhoto: (clubNumber, file) => {
    const fd = new FormData(); fd.append('file', file)
    return api('/admin/clubs/' + clubNumber + '/photo', { method: 'POST', body: fd })
  },
}

export const clubIntegrationsAdmin = {
  list: () => api('/admin/club-integrations'),
  update: (clubNumber, body) =>
    api('/admin/club-integrations/' + clubNumber, { method: 'PUT', body: JSON.stringify(body) }),
}

// WCS Save (member cancel flow) admin. Migrations 211 + 213, routes/saveAdmin.js.
export const saveAdmin = {
  getSettings: () => api('/admin/save/settings'),
  updateSettings: (body) => api('/admin/save/settings', { method: 'PUT', body: JSON.stringify(body) }),
  listReasons: () => api('/admin/save/reasons'),
  createReason: (body) => api('/admin/save/reasons', { method: 'POST', body: JSON.stringify(body) }),
  updateReason: (id, body) => api('/admin/save/reasons/' + id, { method: 'PUT', body: JSON.stringify(body) }),
  deleteReason: (id) => api('/admin/save/reasons/' + id, { method: 'DELETE' }),
  listOffers: () => api('/admin/save/offers'),
  createOffer: (body) => api('/admin/save/offers', { method: 'POST', body: JSON.stringify(body) }),
  updateOffer: (id, body) => api('/admin/save/offers/' + id, { method: 'PUT', body: JSON.stringify(body) }),
  deleteOffer: (id) => api('/admin/save/offers/' + id, { method: 'DELETE' }),
  listRules: () => api('/admin/save/rules'),
  updateRule: (planKind, body) => api('/admin/save/rules/' + planKind, { method: 'PUT', body: JSON.stringify(body) }),
  listRequests: ({ outcome = '', club = '', limit = 100, needs_action = false } = {}) => {
    const qs = new URLSearchParams()
    if (outcome) qs.set('outcome', outcome)
    if (needs_action) qs.set('needs_action', '1')
    if (club) qs.set('club', club)
    if (limit) qs.set('limit', String(limit))
    return api('/admin/save/requests?' + qs.toString())
  },
  getRequest: (id) => api('/admin/save/requests/' + id),
  resolveRequest: (id, note) =>
    api('/admin/save/requests/' + id + '/resolve', { method: 'PUT', body: JSON.stringify({ note }) }),
  stats: (days = 30) => api('/admin/save/stats?days=' + days),
}

// Form Builder
export const forms = {
  list: () => api('/forms'),
  get: (id) => api(`/forms/${id}`),
  create: (body) => api('/forms', { method: 'POST', body: JSON.stringify(body) }),
  update: (id, body) => api(`/forms/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  publish: (id) => api(`/forms/${id}/publish`, { method: 'POST' }),
  archive: (id) => api(`/forms/${id}/archive`, { method: 'POST' }),
  remove: (id) => api(`/forms/${id}`, { method: 'DELETE' }),
  addShare: (id, body) => api(`/forms/${id}/shares`, { method: 'POST', body: JSON.stringify(body) }),
  removeShare: (id, staffId) => api(`/forms/${id}/shares/${staffId}`, { method: 'DELETE' }),
  audit: (id) => api(`/forms/${id}/audit`),
  auditAll: (params = {}) => api(`/forms/audit/all?` + new URLSearchParams(params)),
  submissions: (id, offset = 0) => api(`/forms/${id}/submissions?offset=${offset}`),
  retrySync: (id) => api(`/forms/${id}/retry-sync`, { method: 'POST' }),
  staffDirectory: () => api('/forms/staff-directory'),
}

// Quiz Funnels share the Forms handlers on the backend (mounted at /quizzes),
// plus per-club webhook/tracking endpoints. Literal paths on purpose so
// apiPaths.test.mjs can check each one against the router.
export const quizzes = {
  list: () => api('/quizzes'),
  get: (id) => api(`/quizzes/${id}`),
  create: (body) => api('/quizzes', { method: 'POST', body: JSON.stringify(body) }),
  update: (id, body) => api(`/quizzes/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  publish: (id) => api(`/quizzes/${id}/publish`, { method: 'POST' }),
  archive: (id) => api(`/quizzes/${id}/archive`, { method: 'POST' }),
  remove: (id) => api(`/quizzes/${id}`, { method: 'DELETE' }),
  addShare: (id, body) => api(`/quizzes/${id}/shares`, { method: 'POST', body: JSON.stringify(body) }),
  removeShare: (id, staffId) => api(`/quizzes/${id}/shares/${staffId}`, { method: 'DELETE' }),
  audit: (id) => api(`/quizzes/${id}/audit`),
  auditAll: (params = {}) => api(`/quizzes/audit/all?` + new URLSearchParams(params)),
  submissions: (id, offset = 0, locationId = '') =>
    api(`/quizzes/${id}/submissions?offset=${offset}${locationId ? `&location_id=${encodeURIComponent(locationId)}` : ''}`),
  retrySync: (id) => api(`/quizzes/${id}/retry-sync`, { method: 'POST' }),
  staffDirectory: () => api('/quizzes/staff-directory'),
  clubs: (id) => api(`/quizzes/${id}/clubs`),
  saveClubs: (id, clubs) => api(`/quizzes/${id}/clubs`, { method: 'PUT', body: JSON.stringify({ clubs }) }),
  testWebhook: (id, locationId) => api(`/quizzes/${id}/clubs/${locationId}/test-webhook`, { method: 'POST' }),
  retryWebhook: (id, subId) => api(`/quizzes/${id}/submissions/${subId}/retry-webhook`, { method: 'POST' }),
}

// NPS report — scores, metrics, response rates and the comment feed
export async function npsReport({ startDate, endDate, locationSlug, combine }, options = {}) {
  const params = new URLSearchParams({ start: startDate, end: endDate })
  if (locationSlug && locationSlug !== 'all') params.set('location_slug', locationSlug)
  if (combine) params.set('combine', 'true')
  return api('/reports/nps?' + params.toString(), options)
}

// NPS / member feedback — admin survey management + manual test fire
export const nps = {
  listSurveys: () => api('/nps/surveys'),
  getSurvey: (id) => api(`/nps/surveys/${id}`),
  createSurvey: (body) => api('/nps/surveys', { method: 'POST', body: JSON.stringify(body) }),
  updateSurvey: (id, body) => api(`/nps/surveys/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  removeSurvey: (id) => api(`/nps/surveys/${id}`, { method: 'DELETE' }),
  createQr: (id, clubNumber) => api(`/nps/surveys/${id}/qr`, { method: 'POST', body: JSON.stringify({ club_number: clubNumber }) }),
  rotateQr: (qrId) => api(`/nps/qr/${qrId}/rotate`, { method: 'POST' }),
  listMetrics: () => api('/nps/metrics'),
  createMetric: (body) => api('/nps/metrics', { method: 'POST', body: JSON.stringify(body) }),
  setMetricActive: (id, active) => api(`/nps/metrics/${id}`, { method: 'PATCH', body: JSON.stringify({ active }) }),
  searchMembers: (q) => api(`/nps/members/search?q=${encodeURIComponent(q)}`),
  testFire: (body) => api('/nps/test-fire', { method: 'POST', body: JSON.stringify(body) }),
  sentLog: (date) => api('/nps/sent?date=' + encodeURIComponent(date)),
}

// Lapsed Check-in Tagging — admin exclusions + at-risk dashboard
export const lapsedCheckins = {
  getTypes: () => api('/admin/lapsed-checkins/types'),
  saveTypes: (excluded) => api('/admin/lapsed-checkins/types', { method: 'PUT', body: JSON.stringify({ excluded }) }),
  getDashboard: () => api('/admin/lapsed-checkins/dashboard'),
  getDrilldown: (club, tier) => api(`/admin/lapsed-checkins/dashboard/${encodeURIComponent(club)}/${encodeURIComponent(tier)}`),
}

// Check-in Celebrations: milestone + time-based celebration settings (admin)
export const checkinCelebrations = {
  getSettings: () => api('/admin/checkin-celebrations/settings'),
  saveSettings: (settings) => api('/admin/checkin-celebrations/settings', { method: 'PUT', body: JSON.stringify({ settings }) }),
  getRecent: () => api('/admin/checkin-celebrations/recent'),
}

// Trainer Availability
export async function getTrainerAvailability(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/trainer-availability' + (qs ? '?' + qs : ''))
}

export async function updateTrainerAvailability(calendarId, data) {
  return api('/trainer-availability/' + calendarId, {
    method: 'PUT',
    body: JSON.stringify(data),
  })
}

export async function updateTrainerPriority({ location_slug, calendarId, userId, priority }) {
  return api('/trainer-availability/priority', {
    method: 'PUT',
    body: JSON.stringify({ location_slug, calendarId, userId, priority }),
  })
}

// SMS History
export async function getSMSMessages(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/sms-history/messages' + (qs ? '?' + qs : ''))
}

export async function syncSMSMessages(data = {}) {
  return api('/sms-history/sync', { method: 'POST', body: JSON.stringify(data) })
}

export async function searchSMSHistory(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/sms-history/search' + (qs ? '?' + qs : ''))
}

// Leaderboard
// Today's memberships, Day Ones booked, VIPs and PT sold at one club, each
// with its list (phone Home's KPI boxes).
// Google Calendar on Home: today's events for the signed-in person.
export async function getCalendarToday() {
  return api('/google-calendar/today')
}
export async function getCalendarConnectUrl() {
  return api('/google-calendar/authorize-url', { method: 'POST' })
}

export async function getHomeToday(locationSlug, options = {}) {
  return api('/home/today?location_slug=' + encodeURIComponent(locationSlug), options)
}

// Who is on shift today (Operandio) and, for managers up, trainers' sessions
// from their own Google Calendars. location_slug may be a comma list.
export async function getHomeStaff(locationSlug) {
  return api('/home/staff?location_slug=' + encodeURIComponent(locationSlug))
}

// Today's sales across every club: seller + club, never the member.
export async function getHomeWins(locationSlug = '') {
  return api('/home/today/wins' + (locationSlug ? '?location_slug=' + encodeURIComponent(locationSlug) : ''))
}

export async function getLeaderboard(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/leaderboard' + (qs ? '?' + qs : ''), options)
}

// Meta Ads
export async function getMetaAdsOverview(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/meta-ads/overview' + (qs ? '?' + qs : ''), options)
}

export async function getMetaAdsCampaigns(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/meta-ads/campaigns' + (qs ? '?' + qs : ''), options)
}

export async function getMetaAdsDaily(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/meta-ads/daily' + (qs ? '?' + qs : ''), options)
}

export async function getMetaAdsets(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/meta-ads/adsets' + (qs ? '?' + qs : ''), options)
}

export async function getMetaAds(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/meta-ads/ads' + (qs ? '?' + qs : ''), options)
}

// ---------------------------------------------------------------------------
// Meta Ads Manager (admin-only write API). Separate from the read-only
// /meta-ads reporting endpoints above — these create and edit live ads.
// ---------------------------------------------------------------------------

const MAM = '/meta-ads-manager'

function mamQs(path, params) {
  const clean = Object.fromEntries(
    Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
  )
  const qs = new URLSearchParams(clean).toString()
  return MAM + path + (qs ? '?' + qs : '')
}

export async function getAdsManagerAccount() {
  return api(MAM + '/account')
}

// Club Setup + multi-club launch preview. None of these call Meta: they read
// and write the portal's own per-club presets, and the preview is pure token
// rendering, so they cost nothing against the ad account's rate limit.
export async function getAdsManagerClubs() {
  return api(MAM + '/clubs')
}

export async function saveAdsManagerClub(locationId, body) {
  return api(MAM + '/clubs/' + encodeURIComponent(locationId), { method: 'PUT', body: JSON.stringify(body) })
}

export async function launchAdsManagerToClubs(body) {
  return api(MAM + '/clubs/launch', { method: 'POST', body: JSON.stringify(body) })
}

export async function previewAdsManagerLaunch(body) {
  return api(MAM + '/clubs/preview', { method: 'POST', body: JSON.stringify(body) })
}

export async function getAdsManagerLeadForms(pageId, params = {}) {
  return api(mamQs('/pages/' + encodeURIComponent(pageId) + '/lead-forms', params))
}

export async function getAdsManagerLeadForm(id, pageId) {
  return api(mamQs('/lead-forms/' + encodeURIComponent(id), { page_id: pageId }))
}

export async function createAdsManagerLeadForm(pageId, body) {
  return api(MAM + '/pages/' + encodeURIComponent(pageId) + '/lead-forms', { method: 'POST', body: JSON.stringify(body) })
}

export async function archiveAdsManagerLeadForm(id, pageId) {
  return api(MAM + '/lead-forms/' + encodeURIComponent(id) + '/archive', { method: 'POST', body: JSON.stringify({ page_id: pageId }) })
}

export async function getAdsManagerLeadFormLeads(id, pageId, limit = 50) {
  return api(mamQs('/lead-forms/' + encodeURIComponent(id) + '/leads', { page_id: pageId, limit }))
}

export async function getAdsManagerPagePosts(pageId) {
  return api(MAM + '/pages/' + encodeURIComponent(pageId) + '/posts')
}

export async function searchAdsManagerDetailed(q) {
  return api(MAM + '/targeting/detailed?q=' + encodeURIComponent(q))
}

export async function searchAdsManagerLocales(q) {
  return api(MAM + '/targeting/locales?q=' + encodeURIComponent(q))
}

export async function estimateAdsManagerAudience(body) {
  return api(MAM + '/targeting/estimate', { method: 'POST', body: JSON.stringify(body) })
}

export async function getAdsManagerCampaigns(params = {}) {
  return api(mamQs('/campaigns', params))
}

export async function createAdsManagerCampaign(body) {
  return api(MAM + '/campaigns', { method: 'POST', body: JSON.stringify(body) })
}

export async function updateAdsManagerCampaign(id, body) {
  return api(`${MAM}/campaigns/${id}`, { method: 'PUT', body: JSON.stringify(body) })
}

export async function deleteAdsManagerCampaign(id) {
  return api(`${MAM}/campaigns/${id}`, { method: 'DELETE' })
}

export async function getAdsManagerAdsets(params = {}) {
  return api(mamQs('/adsets', params))
}

export async function getAdsManagerAdset(id) {
  return api(`${MAM}/adsets/${id}`)
}

export async function createAdsManagerAdset(body) {
  return api(MAM + '/adsets', { method: 'POST', body: JSON.stringify(body) })
}

export async function updateAdsManagerAdset(id, body) {
  return api(`${MAM}/adsets/${id}`, { method: 'PUT', body: JSON.stringify(body) })
}

export async function duplicateAdsManagerAdset(id, body) {
  return api(`${MAM}/adsets/${id}/duplicate`, { method: 'POST', body: JSON.stringify(body) })
}

export async function deleteAdsManagerAdset(id) {
  return api(`${MAM}/adsets/${id}`, { method: 'DELETE' })
}

export async function getAdsManagerAds(params = {}) {
  return api(mamQs('/ads', params))
}

export async function getAdsManagerAd(id) {
  return api(`${MAM}/ads/${id}`)
}

// Creates every variant in one call; resolves to { created, failed, results }
// even when some variants fail, so the caller reports per-variant outcomes.
export async function createAdsManagerAds(body) {
  return api(MAM + '/ads', { method: 'POST', body: JSON.stringify(body) })
}

// "One ad, many versions": one creative with several media and copy options,
// one ad. Resolves to { ok, ad_id, creative_id, name }.
export async function createAdsManagerFlexibleAd(body) {
  return api(MAM + '/ads/flexible', { method: 'POST', body: JSON.stringify(body) })
}

export async function updateAdsManagerAd(id, body) {
  return api(`${MAM}/ads/${id}`, { method: 'PUT', body: JSON.stringify(body) })
}

export async function deleteAdsManagerAd(id) {
  return api(`${MAM}/ads/${id}`, { method: 'DELETE' })
}

export async function duplicateAdsManagerAd(id, body) {
  return api(`${MAM}/ads/${id}/duplicate`, { method: 'POST', body: JSON.stringify(body) })
}

export async function uploadAdsManagerImages(files) {
  const fd = new FormData()
  for (const file of files) fd.append('files', file)
  return api(MAM + '/media/image', { method: 'POST', body: fd })
}

export async function uploadAdsManagerVideo(file) {
  const fd = new FormData()
  fd.append('file', file)
  return api(MAM + '/media/video', { method: 'POST', body: fd })
}

export async function getAdsManagerVideoStatus(id) {
  return api(`${MAM}/media/video/${id}`)
}

export async function getAdsManagerImages(params = {}) {
  return api(mamQs('/media/images', params))
}

export async function getAdsManagerVideos(params = {}) {
  return api(mamQs('/media/videos', params))
}

export async function searchAdsManagerLocations(q) {
  return api(mamQs('/targeting/locations', { q }))
}

export async function searchAdsManagerInterests(q) {
  return api(mamQs('/targeting/interests', { q }))
}

export async function getAdsManagerAudiences() {
  return api(MAM + '/targeting/audiences')
}

// Stranded ads: switched on inside a paused campaign or ad set. Harmless
// until the parent is reactivated, at which point they all resume at once.
// The audit is the most expensive query this feature makes, so the server
// caches it. Pass force to pay for a fresh one.
export async function getAdsManagerStrandedAds(force) {
  return api(MAM + '/audit/stranded-ads' + (force ? '?refresh=1' : ''))
}

// Last observed Meta rate-limit budget. Served from cached headers, so this
// costs nothing against the ad account.
export async function getAdsManagerUsage() {
  return api(MAM + '/usage')
}

// Omit ad_ids to sweep every stranded ad; pass a subset to pause just those.
export async function pauseAdsManagerStrandedAds(adIds) {
  return api(MAM + '/audit/stranded-ads/pause', {
    method: 'POST',
    body: JSON.stringify(adIds ? { ad_ids: adIds } : {}),
  })
}

export async function getAdsManagerSavedAudiences() {
  return api(MAM + '/targeting/saved-audiences')
}

export async function previewAdsManagerVariant(body) {
  return api(MAM + '/previews', { method: 'POST', body: JSON.stringify(body) })
}

// FB ROAS — own-calculated from GHL 'sale' tag × $990 LTV ÷ Meta spend
export async function getFbRoas(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/reports/fb-roas' + (qs ? '?' + qs : ''))
}

// Marketing Scoreboard (admin): daily leads / carts / joins per channel.
export async function getMarketingScoreboard({ month, club = 'all' } = {}) {
  const qs = new URLSearchParams({ club, ...(month ? { month } : {}) }).toString()
  return api('/reports/marketing-scoreboard?' + qs)
}

export async function saveMarketingScoreboardGoals(goal) {
  return api('/reports/marketing-scoreboard/goals', { method: 'PUT', body: JSON.stringify(goal) })
}

// Google Business Profile
export async function getGoogleBusinessStatus() {
  return api('/google-business/status')
}

// Meeting-notes automation: connection status (owner Google account + scopes)
// and the OAuth consent URL for the dedicated Docs+Calendar connect flow.
export async function getMeetingNotesStatus() {
  return api('/meeting-notes/status')
}

export async function getMeetingNotesAuthUrl() {
  return api('/meeting-notes/authorize-url', { method: 'POST' })
}

// Hub (owner-only): private task list, categories.
// Projects: the team task tracker (members only; Admin > Projects manages them).
export const projects = {
  tasks: {
    list: (opts = {}) => api('/projects/tasks', opts),
    get: (id) => api(`/projects/tasks/${id}`),
    create: (body) => api('/projects/tasks', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, patch) => api(`/projects/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    thread: (id, opts = {}) => api(`/projects/tasks/${id}/thread`, opts),
    comment: (id, body) => api(`/projects/tasks/${id}/comments`, { method: 'POST', body: JSON.stringify({ body }) }),
    editComment: (id, commentId, body) => api(`/projects/tasks/${id}/comments/${commentId}`, { method: 'PATCH', body: JSON.stringify({ body }) }),
    files: (id) => api(`/projects/tasks/${id}/files`),
    upload: (id, fileList) => {
      const form = new FormData()
      for (const f of fileList) form.append('files', f)
      return api(`/projects/tasks/${id}/files`, { method: 'POST', body: form })
    },
    addLink: (id, link) => api(`/projects/tasks/${id}/links`, { method: 'POST', body: JSON.stringify(link) }),
    removeFile: (id, fileId) => api(`/projects/tasks/${id}/files/${fileId}/remove`, { method: 'POST' }),
  },
  categories: {
    list: () => api('/projects/categories'),
    create: (body) => api('/projects/admin/categories', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, patch) => api(`/projects/admin/categories/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  },
  members: {
    list: () => api('/projects/admin/members'),
    add: (staffId) => api('/projects/admin/members', { method: 'POST', body: JSON.stringify({ staff_id: staffId }) }),
    remove: (staffId) => api(`/projects/admin/members/${staffId}`, { method: 'DELETE' }),
  },
}

export const hub = {
  tasks: {
    list: () => api('/hub/tasks'),
    create: (body) => api('/hub/tasks', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, patch) => api(`/hub/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  },
  contacts: {
    list: () => api('/hub/contacts'),
    create: (body) => api('/hub/contacts', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, patch) => api(`/hub/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    remove: (id) => api(`/hub/contacts/${id}`, { method: 'DELETE' }),
  },
  people: {
    // body: { contact_id } or { name, email, clubs }
    add: (taskId, body) => api(`/hub/tasks/${taskId}/people`, { method: 'POST', body: JSON.stringify(body) }),
    update: (id, patch) => api(`/hub/people/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    remove: (id) => api(`/hub/people/${id}`, { method: 'DELETE' }),
    messages: (id) => api(`/hub/people/${id}/messages`),
    draft: (id, body) => api(`/hub/people/${id}/draft`, { method: 'POST', body: JSON.stringify(body) }),
    send: (id, body) => api(`/hub/people/${id}/send`, { method: 'POST', body: JSON.stringify(body) }),
    seen: (id) => api(`/hub/people/${id}/seen`, { method: 'POST' }),
  },
  checkReplies: () => api('/hub/check-replies', { method: 'POST' }),
  newFeed: () => api('/hub/new'),
  planWeek: () => api('/hub/plan', { method: 'POST' }),
  suggestions: {
    list: () => api('/hub/suggestions'),
    dismiss: (id) => api(`/hub/suggestions/${id}/dismiss`, { method: 'POST' }),
    restore: (id) => api(`/hub/suggestions/${id}/restore`, { method: 'POST' }),
    mute: (id) => api(`/hub/suggestions/${id}/mute`, { method: 'POST' }),
    seen: (id) => api(`/hub/suggestions/${id}/seen`, { method: 'POST' }),
    add: (id, body) => api(`/hub/suggestions/${id}/add`, { method: 'POST', body: JSON.stringify(body) }),
  },
  taskFiles: (taskId) => api(`/hub/tasks/${taskId}/files`),
  textKey: {
    get: () => api('/hub/text-key'),
    reset: () => api('/hub/text-key', { method: 'POST' }),
  },
  openTaskFile: (fid) => api(`/hub/task-files/${fid}/open`),
  drive: {
    status: () => api('/hub/drive'),
    move: () => api('/hub/drive/move', { method: 'POST' }),
  },
  share: {
    submissions: (taskId, club) => api(`/hub/tasks/${taskId}/submissions${club ? `?club=${encodeURIComponent(club)}` : ''}`),
    create: (taskId) => api(`/hub/tasks/${taskId}/share`, { method: 'POST' }),
    remove: (taskId) => api(`/hub/tasks/${taskId}/share`, { method: 'DELETE' }),
  },
  markTicketSeen: (ticketId) => api(`/hub/new/tickets/${ticketId}/seen`, { method: 'POST' }),
  deliverables: {
    list: (taskId) => api(`/hub/tasks/${taskId}/deliverables`),
    create: (taskId, body) => api(`/hub/tasks/${taskId}/deliverables`, { method: 'POST', body: JSON.stringify(body) }),
    update: (id, patch) => api(`/hub/deliverables/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    remove: (id) => api(`/hub/deliverables/${id}`, { method: 'DELETE' }),
    // body: FormData with "file", or { text }
    addItem: (slotId, body) => api(`/hub/slots/${slotId}/items`, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) }),
    removeItem: (id) => api(`/hub/slot-items/${id}`, { method: 'DELETE' }),
    itemUrl: (id) => api(`/hub/slot-items/${id}/url`),
    itemSeen: (id) => api(`/hub/slot-items/${id}/seen`, { method: 'POST' }),
    setSlotOwner: (slotId, personId) => api(`/hub/slots/${slotId}`, { method: 'PATCH', body: JSON.stringify({ person_id: personId || null }) }),
    autoSlotOwner: (slotId) => api(`/hub/slots/${slotId}`, { method: 'PATCH', body: JSON.stringify({ auto: true }) }),
    uploadLink: (personId) => api(`/hub/people/${personId}/upload-link`, { method: 'POST' }),
    tray: (taskId) => api(`/hub/tasks/${taskId}/tray`),
    trayUrl: (id) => api(`/hub/tray/${id}/url`),
    fileTray: (id, slotId) => api(`/hub/tray/${id}/file`, { method: 'POST', body: JSON.stringify({ slotId }) }),
    discardTray: (id) => api(`/hub/tray/${id}`, { method: 'DELETE' }),
    useReplyText: (personId, slotId) => api(`/hub/people/${personId}/use-reply-text`, { method: 'POST', body: JSON.stringify({ slotId }) }),
  },
  categories: {
    list: () => api('/hub/categories'),
    create: (body) => api('/hub/categories', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, patch) => api(`/hub/categories/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  },
}

// Gmail connection for the Hub (the OAuth flow lives under /follow-ups).
export const followUps = {
  status: () => api('/follow-ups/status'),
  authUrl: () => api('/follow-ups/authorize-url', { method: 'POST' }),
}

export async function getGoogleBusinessLocations() {
  return api('/google-business/locations')
}

export async function getGoogleBusinessPerformance(params = {}, options = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/google-business/performance' + (qs ? '?' + qs : ''), options)
}

// Google Analytics 4
export async function getGoogleAnalyticsStatus() {
  return api('/google-analytics/status')
}

function gaQuery(path, params = {}, options = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleaned[k] = v
  }
  const qs = new URLSearchParams(cleaned).toString()
  return api(path + (qs ? '?' + qs : ''), options)
}

export async function getGoogleAnalyticsOverview(params = {}, options = {}) {
  return gaQuery('/google-analytics/overview', params, options)
}

export async function getGoogleAnalyticsSources(params = {}, options = {}) {
  return gaQuery('/google-analytics/sources', params, options)
}

export async function getGoogleAnalyticsPages(params = {}, options = {}) {
  return gaQuery('/google-analytics/pages', params, options)
}

export async function getGoogleAnalyticsDevicesGeo(params = {}, options = {}) {
  return gaQuery('/google-analytics/devices-geo', params, options)
}

export async function getGoogleAnalyticsKeyEvents(params = {}, options = {}) {
  return gaQuery('/google-analytics/key-events', params, options)
}

// Operandio
export async function getOperandioLatest() {
  return api('/operandio/latest')
}

// Revenue
export async function getRevenueSummary(params = {}, options = {}) {
  const qs = new URLSearchParams()
  if (params.start_date) qs.set('start_date', params.start_date)
  if (params.end_date) qs.set('end_date', params.end_date)
  if (params.location_slug) qs.set('location_slug', params.location_slug)
  return api(`/reports/revenue/summary?${qs.toString()}`, options)
}

export async function getRevenueProfitCenterTrend(params = {}, options = {}) {
  const qs = new URLSearchParams()
  if (params.start_date) qs.set('start_date', params.start_date)
  if (params.end_date) qs.set('end_date', params.end_date)
  if (params.location_slug) qs.set('location_slug', params.location_slug)
  if (params.profit_center) qs.set('profit_center', params.profit_center)
  return api(`/reports/revenue/profit-center-trend?${qs.toString()}`, options)
}

// 12-month MTD comparison for one profit center. Each monthly bucket uses the
// same day-of-month as end_date as its cutoff (capped to the last day of the
// month for shorter months).
export async function getRevenueProfitCenterMtdTrend(params = {}, options = {}) {
  const qs = new URLSearchParams()
  if (params.end_date) qs.set('end_date', params.end_date)
  if (params.location_slug) qs.set('location_slug', params.location_slug)
  if (params.profit_center) qs.set('profit_center', params.profit_center)
  return api(`/reports/revenue/profit-center-mtd-trend?${qs.toString()}`, options)
}

// The profit centres folded into their priority categories, against the same
// span a month and a year ago. Mounted under /reports/revenue with every other
// revenue report route -- /revenue is the webhook + upload router, which is a
// different thing entirely and where an earlier version of this call 404'd.
export async function getRevenueAnalysis(params = {}, options = {}) {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, v)
  }
  return api(`/reports/revenue/analysis?${qs.toString()}`, options)
}

export async function getRevenueImports(limit = 20) {
  return api(`/reports/revenue/imports?limit=${limit}`)
}

export async function uploadRevenueCsv(file) {
  const fd = new FormData()
  fd.append('file', file)
  return api('/revenue/upload', { method: 'POST', body: fd })
}

// Media Search
export async function searchMedia({ query, location, kind, limit = 40 }) {
  return api('/media/search', { method: 'POST', body: JSON.stringify({ query, location, kind, limit }) })
}

export async function reindexMedia() {
  return api('/media/reindex', { method: 'POST' })
}

// Fetch a protected thumbnail with the bearer token and return an object URL.
export async function fetchMediaThumbBlob(driveFileId) {
  const res = await fetch(API_URL + '/media/thumbnail/' + encodeURIComponent(driveFileId), {
    headers: authToken ? { Authorization: 'Bearer ' + authToken } : {},
  })
  if (!res.ok) throw new Error('thumb ' + res.status)
  return URL.createObjectURL(await res.blob())
}

// Download the original media file (authed) and trigger a browser save.
export async function downloadMediaFile(driveFileId, filename) {
  const res = await fetch(API_URL + '/media/download/' + encodeURIComponent(driveFileId), {
    headers: authToken ? { Authorization: 'Bearer ' + authToken } : {},
  })
  if (!res.ok) throw new Error('download ' + res.status)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename || 'media'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// Drive Folders
export async function getDriveFolders() {
  return api('/drive-folders')
}
export async function listDriveContents(folderId, { refresh = false } = {}) {
  const params = new URLSearchParams({ folder_id: folderId })
  if (refresh) params.set('refresh', '1')
  return api('/drive-folders/list?' + params.toString())
}
export async function searchDrive(rootId, query) {
  const qs = new URLSearchParams({ root_id: rootId, q: query }).toString()
  return api('/drive-folders/search?' + qs)
}
export async function getDriveFileMeta(fileId) {
  return api('/drive-folders/file?file_id=' + encodeURIComponent(fileId))
}

// Returns a Blob of the file's bytes (Google Workspace files exported to PDF).
// Uses raw fetch so the binary body is preserved.
export async function fetchDriveFileBlob(fileId) {
  const headers = {}
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken
  const res = await fetch(API_URL + '/drive-folders/file-content?file_id=' + encodeURIComponent(fileId), { headers })
  if (!res.ok) {
    let msg = 'Failed to fetch file'
    try { const j = await res.json(); msg = j.error || msg } catch {}
    throw new Error(msg)
  }
  return await res.blob()
}
export async function getDriveFoldersAdmin() {
  return api('/drive-folders/admin')
}
export async function createDriveFolder(payload) {
  return api('/drive-folders', { method: 'POST', body: JSON.stringify(payload) })
}
export async function updateDriveFolder(id, payload) {
  return api('/drive-folders/' + id, { method: 'PUT', body: JSON.stringify(payload) })
}
export async function deleteDriveFolder(id) {
  return api('/drive-folders/' + id, { method: 'DELETE' })
}

export async function getOperandioRange(params = {}, options = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleaned[k] = v
  }
  const qs = new URLSearchParams(cleaned).toString()
  return api('/operandio/range' + (qs ? '?' + qs : ''), options)
}

// Per-job submission/overdue compliance (who's doing jobs, what's not done)
export async function getOperandioJobs(params = {}, options = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleaned[k] = v
  }
  const qs = new URLSearchParams(cleaned).toString()
  return api('/operandio/jobs' + (qs ? '?' + qs : ''), options)
}

// ---- Compliance report (Operandio API sync) ----

function complianceQs(params = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleaned[k] = v
  }
  const qs = new URLSearchParams(cleaned).toString()
  return qs ? '?' + qs : ''
}

export async function getComplianceSummary(params = {}, options = {}) {
  return api('/reports/compliance/summary' + complianceQs(params), options)
}

export async function getComplianceJobs(params = {}, options = {}) {
  return api('/reports/compliance/jobs' + complianceQs(params), options)
}

export async function getComplianceJobSteps(jobId, params = {}, options = {}) {
  return api(`/reports/compliance/jobs/${encodeURIComponent(jobId)}/steps` + complianceQs(params), options)
}

export async function getCompliancePeople(params = {}, options = {}) {
  return api('/reports/compliance/people' + complianceQs(params), options)
}

// ---- Training report (Operandio training sync) ----
//
// Deliberately NOT date-ranged. "Is this person caught up" is a question about
// right now: an assignment that went overdue in August is still overdue today.
// The filters that apply are club, course and status.

// The membership categories in use, for the tick-box filter. Manager-gated,
// unlike the admin mapping endpoint which also carries the unmapped list.
export async function getMembershipCategories(options = {}) {
  return api('/reports/membership-categories', options)
}

export async function getTrainingSummary(params = {}, options = {}) {
  return api('/reports/training/summary' + complianceQs(params), options)
}

export async function getTrainingPeople(params = {}, options = {}) {
  return api('/reports/training/people' + complianceQs(params), options)
}

export async function getTrainingCourses(params = {}, options = {}) {
  return api('/reports/training/courses' + complianceQs(params), options)
}

export async function getTrainingNewHire(params = {}, options = {}) {
  return api('/reports/training/new-hire' + complianceQs(params), options)
}

// Task-level detail for a single job instance (drill-down)
export async function getOperandioJobInstance(params = {}, options = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleaned[k] = v
  }
  const qs = new URLSearchParams(cleaned).toString()
  return api('/operandio/jobs/instance' + (qs ? '?' + qs : ''), options)
}

// Single QA audit with its per-item breakdown (in-house HTML report viewer)
export async function getOperandioQaReport(id, options = {}) {
  return api('/operandio/qa-reports/' + id, options)
}

// Frozen end-of-day KPI snapshots (History view). params: start_date, end_date,
// optional location_slug, kpi_key.
export async function getKpiHistory(params = {}, options = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleaned[k] = v
  }
  const qs = new URLSearchParams(cleaned).toString()
  return api('/reports/kpi-history' + (qs ? '?' + qs : ''), options)
}

// Admin-only: manually compute + store a day's KPI snapshot (default today PT).
export async function runKpiSnapshot(date) {
  return api('/reports/kpi-snapshot/run', {
    method: 'POST',
    body: JSON.stringify(date ? { date } : {}),
  })
}

// QA-Cleaning audit submissions (Cleanliness - Quality Assessment KPI)
export async function getOperandioQaReports(params = {}, options = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleaned[k] = v
  }
  const qs = new URLSearchParams(cleaned).toString()
  return api('/operandio/qa-reports' + (qs ? '?' + qs : ''), options)
}

// Webhook Logs
export async function getWebhookLogs(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/admin/webhook-logs' + (qs ? '?' + qs : ''))
}

// Communication Notes
export async function getCommunicationNotes(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/communication-notes' + (qs ? '?' + qs : ''))
}

export async function createCommunicationNote(data) {
  return api('/communication-notes', { method: 'POST', body: JSON.stringify(data) })
}

export async function updateCommunicationNote(id, data) {
  return api('/communication-notes/' + id, { method: 'PUT', body: JSON.stringify(data) })
}

export async function getCommunicationNoteComments(noteId) {
  return api('/communication-notes/' + noteId + '/comments')
}

export async function addCommunicationNoteComment(noteId, data) {
  return api('/communication-notes/' + noteId + '/comments', { method: 'POST', body: JSON.stringify(data) })
}

// WCS University — admin enrollment (admin-gated, behind UNIVERSITY_ENROLL_ENABLED)
export async function getUniversityUsers() {
  return api('/university/admin/users')
}

export async function enrollUniversityUser(userId, extra = {}) {
  return api('/university/admin/enroll', { method: 'POST', body: JSON.stringify({ user_id: userId, ...extra }) })
}

export async function getUniversityEnrollments() {
  return api('/university/admin/enrollments')
}

// HR Documents
export async function getHRDocuments(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/hr-documents' + (qs ? '?' + qs : ''))
}

export async function createHRDocument(data) {
  return api('/hr-documents', { method: 'POST', body: JSON.stringify(data) })
}

export async function getHRDocument(id) {
  return api('/hr-documents/' + id)
}

export async function acknowledgeHRDocument(id, data) {
  return api('/hr-documents/' + id + '/acknowledge', { method: 'PUT', body: JSON.stringify(data) })
}

export async function uploadHRDocumentToPaychex(id, workerId) {
  return api('/hr-documents/' + id + '/upload-paychex', { method: 'POST', body: JSON.stringify({ workerId }) })
}

// Paychex Workers
export async function getPaychexWorkers(slug, status, { refresh = false } = {}) {
  const params = new URLSearchParams()
  if (slug) params.set('slug', slug)
  if (status) params.set('status', status)
  if (refresh) params.set('refresh', '1')
  const qs = params.toString() ? '?' + params.toString() : ''
  return api('/hr-documents/paychex-workers' + qs)
}

export async function getPaychexWorkerDocuments(workerId, workerName) {
  const qs = workerName ? '?workerName=' + encodeURIComponent(workerName) : ''
  return api('/hr-documents/paychex-workers/' + workerId + '/documents' + qs)
}

export async function getPaychexLocations() {
  return api('/hr-documents/paychex-locations')
}

// Download a portal HR document as a PDF. The server renders it on demand if
// no PDF was stored at creation time.
export async function downloadHRDocumentPdf(docId, filename) {
  const res = await fetch(API_URL + '/hr-documents/' + encodeURIComponent(docId) + '/pdf', {
    headers: authToken ? { Authorization: 'Bearer ' + authToken } : {},
  })
  if (!res.ok) {
    let msg = `Failed to download PDF (HTTP ${res.status})`
    try { const j = await res.json(); msg = j.error || msg } catch {}
    throw new Error(msg)
  }
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename || 'hr-document.pdf'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// Upload a file onto an employee's HR record. `locationSlug` is the club the
// employee was picked from.
export async function uploadHRFile({ file, workerId, employeeName, locationSlug, title }) {
  const form = new FormData()
  form.append('file', file)
  form.append('worker_id', workerId)
  form.append('employee_name', employeeName)
  if (locationSlug) form.append('location_slug', locationSlug)
  if (title) form.append('title', title)
  return api('/hr-documents/files', { method: 'POST', body: form })
}

// The bytes of an uploaded HR file, for viewing in place or saving.
export async function fetchHRFileBlob(fileId) {
  const res = await fetch(API_URL + '/hr-documents/files/' + encodeURIComponent(fileId) + '/download', {
    headers: authToken ? { Authorization: 'Bearer ' + authToken } : {},
  })
  if (!res.ok) {
    let msg = `Failed to load file (HTTP ${res.status})`
    try { const j = await res.json(); msg = j.error || msg } catch {}
    throw new Error(msg)
  }
  return res.blob()
}

export function saveBlobAs(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename || 'hr-file'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// ---- Compensation packages (HR) ------------------------------------------
export async function getCompensationTemplates() {
  return api('/compensation-packages/templates')
}

export async function getCompensationPackages({ workerId, employeeName, locationSlug } = {}) {
  const qs = new URLSearchParams()
  if (workerId) qs.set('worker_id', workerId)
  if (employeeName) qs.set('employee_name', employeeName)
  if (locationSlug) qs.set('location_slug', locationSlug)
  const q = qs.toString()
  return api('/compensation-packages' + (q ? '?' + q : ''))
}

export async function createCompensationPackage(data) {
  return api('/compensation-packages', { method: 'POST', body: JSON.stringify(data) })
}

// The package rendered as it prints: from the unsaved form, or a saved one.
export async function previewCompensationPackage(data) {
  return api('/compensation-packages/preview', { method: 'POST', body: JSON.stringify(data) })
}

export async function getCompensationPackageHtml(id) {
  return api('/compensation-packages/' + encodeURIComponent(id) + '/html')
}

export async function emailCompensationPackage(id, { to, cc, message }) {
  return api('/compensation-packages/' + encodeURIComponent(id) + '/email', {
    method: 'POST', body: JSON.stringify({ to, cc, message }),
  })
}

// Who the Email step starts with: their email from Paychex, and you for CC.
export async function getCompensationPackageRecipient(id) {
  return api('/compensation-packages/' + encodeURIComponent(id) + '/recipient')
}

// The rendered package PDF as a Blob, for saving, printing or viewing.
export async function saveCompensationPackageToPaychex(id) {
  return api('/compensation-packages/' + id + '/paychex', { method: 'POST' })
}

export async function fetchCompensationPackagePdf(id) {
  const res = await fetch(API_URL + '/compensation-packages/' + encodeURIComponent(id) + '/pdf', {
    headers: authToken ? { Authorization: 'Bearer ' + authToken } : {},
  })
  if (!res.ok) {
    let msg = `Failed to load PDF (HTTP ${res.status})`
    try { const j = await res.json(); msg = j.error || msg } catch {}
    throw new Error(msg)
  }
  return res.blob()
}

export async function downloadHRFile(fileId, filename) {
  saveBlobAs(await fetchHRFileBlob(fileId), filename)
}

// Help Center
export async function getHelpCategories() {
  return api('/help-center/categories')
}

export async function createHelpCategory(data) {
  return api('/help-center/categories', { method: 'POST', body: JSON.stringify(data) })
}

export async function updateHelpCategory(id, data) {
  return api('/help-center/categories/' + id, { method: 'PUT', body: JSON.stringify(data) })
}

export async function deleteHelpCategory(id) {
  return api('/help-center/categories/' + id, { method: 'DELETE' })
}

export async function getHelpArticles(categoryId) {
  const qs = categoryId ? '?category_id=' + categoryId : ''
  return api('/help-center/articles' + qs)
}

export async function getHelpArticle(id) {
  return api('/help-center/articles/' + id)
}

export async function createHelpArticle(data) {
  return api('/help-center/articles', { method: 'POST', body: JSON.stringify(data) })
}

export async function updateHelpArticle(id, data) {
  return api('/help-center/articles/' + id, { method: 'PUT', body: JSON.stringify(data) })
}

export async function deleteHelpArticle(id) {
  return api('/help-center/articles/' + id, { method: 'DELETE' })
}

export async function uploadHelpImage(url) {
  return api('/help-center/upload-image', { method: 'POST', body: JSON.stringify({ url }) })
}

// ABC Sync
export async function getABCSyncSummary(runId) {
  const qs = runId ? '?run_id=' + runId : ''
  return api('/abc-sync/summary' + qs)
}

export async function getABCSyncRuns(limit = 20) {
  return api('/abc-sync/runs?limit=' + limit)
}

export async function getABCSyncChangelog(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/abc-sync/changelog?' + qs)
}

export async function getABCSyncUnmatched(params = {}) {
  const qs = new URLSearchParams(params).toString()
  return api('/abc-sync/unmatched?' + qs)
}

export async function triggerABCSync() {
  return api('/abc-sync/trigger', { method: 'POST', body: JSON.stringify({}) })
}

export async function stopABCSync() {
  return api('/abc-sync/stop', { method: 'POST', body: JSON.stringify({}) })
}

export async function stopGHLSync() {
  return api('/abc-sync/stop-ghl', { method: 'POST', body: JSON.stringify({}) })
}

export async function getABCMembershipBreakdown(clubNumber) {
  const qs = clubNumber ? '?club_number=' + clubNumber : ''
  return api('/abc-sync/membership-breakdown' + qs)
}

// Ticketing (the portal's ticket system)
export const ticketing = {
  // Types (the ticket "form builder")
  listTypes: (activeOnly) => api('/ticketing/types' + (activeOnly ? '?active=1' : '')),
  createType: (data) => api('/ticketing/types', { method: 'POST', body: JSON.stringify(data) }),
  updateType: (id, data) => api('/ticketing/types/' + id, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteType: (id) => api('/ticketing/types/' + id, { method: 'DELETE' }),

  assignableStaff: () => api('/ticketing/assignable-staff'),
  // Active staff for the assignee + @mention pickers (open to handlers, not just admins).
  staffDirectory: (q) => api('/ticketing/staff-directory' + (q ? '?q=' + encodeURIComponent(q) : '')),

  // Tickets
  list: ({ status, type_id, q, handling } = {}) => {
    const p = new URLSearchParams()
    if (status) p.set('status', status)
    if (type_id) p.set('type_id', type_id)
    if (q) p.set('q', q)
    if (handling) p.set('handling', '1')
    const qs = p.toString()
    return api('/ticketing' + (qs ? '?' + qs : ''))
  },
  summary: (handling) => api('/ticketing/summary' + (handling ? '?handling=1' : '')),
  board: (days) => api('/ticketing/board' + (days ? '?days=' + days : '')),
  canHandle: () => api('/ticketing/can-handle'),
  // New Hire Form tickets: create the hire in their club's Paychex company.
  sendToPaychex: (id, data) => api('/ticketing/' + id + '/paychex-worker', { method: 'POST', body: JSON.stringify(data) }),
  paychexWorker: (id) => api('/ticketing/' + id + '/paychex-worker'),
  removeFromPaychex: (id) => api('/ticketing/' + id + '/paychex-worker', { method: 'DELETE' }),
  sendFilesToPaychex: (id, attachmentIds) => api('/ticketing/' + id + '/paychex-files', { method: 'POST', body: JSON.stringify({ attachment_ids: attachmentIds }) }),
  get: (id) => api('/ticketing/' + id),
  create: (data) => api('/ticketing', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, patch) => api('/ticketing/' + id, { method: 'PATCH', body: JSON.stringify(patch) }),
  addComment: (id, body) => api('/ticketing/' + id + '/comments', { method: 'POST', body: JSON.stringify({ body }) }),
  // Photos are shrunk here rather than at each call site, so every path that
  // attaches a file (submit form, comment box, desktop or mobile) gets it.
  uploadAttachment: async (id, file, commentId) => {
    const payload = await downscaleImage(file)
    const fd = new FormData()
    fd.append('file', payload)
    if (commentId) fd.append('comment_id', commentId)
    return api('/ticketing/' + id + '/attachments', { method: 'POST', body: fd })
  },
  attachmentUrl: (attachmentId) => api('/ticketing/attachments/' + attachmentId + '/url'),
  // Make one PDF from a zip attachment (zips uploaded now get one automatically).
  combineZip: (attachmentId) => api('/ticketing/attachments/' + attachmentId + '/combine', { method: 'POST' }),
  // Public share link: no login, no expiry, revocable. Handlers/admins only.
  shareAttachment: (attachmentId) => api('/ticketing/attachments/' + attachmentId + '/share', { method: 'POST' }),
  unshareAttachment: (attachmentId) => api('/ticketing/attachments/' + attachmentId + '/share', { method: 'DELETE' }),
}

// Google Chat connection for the ticket bridge. When a staff member assigns or
// @mentions someone, the target gets a Chat DM sent as the actor — which needs
// the actor's Google token to carry the Chat scopes granted here.
export const googleChat = {
  status: () => api('/google-chat/status'),
  authorizeUrl: () => api('/google-chat/authorize-url', { method: 'POST' }),
  disconnect: () => api('/google-chat/disconnect', { method: 'POST' }),
  // The shared sender used for ticket-creation notices (noreply@), admin only.
  systemStatus: () => api('/google-chat/system/status'),
  systemAuthorizeUrl: () => api('/google-chat/system/authorize-url', { method: 'POST' }),
}

// App Settings
export async function getAppSettings(prefix) {
  const qs = prefix ? '?prefix=' + prefix : ''
  return api('/config/app-settings' + qs)
}

export async function saveAppSettings(settings) {
  return api('/config/app-settings', { method: 'PUT', body: JSON.stringify({ settings }) })
}

// Insurance check page: which programs each club shows (admin only).
export async function getInsurancePrograms() {
  return api('/insurance/api/admin')
}

export async function saveInsurancePrograms(clubs) {
  return api('/insurance/api/admin', { method: 'PUT', body: JSON.stringify({ clubs }) })
}

// Custom Fields
export async function getCustomFields(location) {
  const qs = location ? '?location=' + location : ''
  return api('/custom-fields' + qs)
}

// Custom Values (Marketing SMS admin) — GHL sub-account variables.
export async function getCustomValueLocations() {
  return api('/custom-values/locations')
}

export async function getCustomValues(location) {
  return api('/custom-values?location=' + encodeURIComponent(location))
}

export async function updateCustomValue(location, id, { name, value }) {
  return api('/custom-values/' + encodeURIComponent(id) + '?location=' + encodeURIComponent(location), {
    method: 'PUT',
    body: JSON.stringify({ name, value }),
  })
}

// Drip test send. previewDripMessage renders without sending; sendDripTest
// hands the rendered text to the configured GHL inbound webhook.
export async function getDripTestConfig() {
  return api('/custom-values/test-config')
}

export async function saveDripTestConfig(settings) {
  return api('/config/app-settings', { method: 'PUT', body: JSON.stringify({ settings }) })
}

export async function previewDripMessage({ location, text, contact }) {
  return api('/custom-values/preview', { method: 'POST', body: JSON.stringify({ location, text, contact }) })
}

export async function sendDripTest({ location, text, phone, contact, mediaUrl, label }) {
  return api('/custom-values/test-sms', {
    method: 'POST',
    body: JSON.stringify({ location, text, phone, contact, mediaUrl, label }),
  })
}

// Drip media. The image is stored in the portal's public bucket and its URL is
// written into the message's companion custom value; clearing that value is
// what turns the attachment off.
export async function uploadDripMedia({ location, messageKey, messageName, mediaValueId, file }) {
  const fd = new FormData()
  fd.append('file', file)
  fd.append('location', location)
  fd.append('messageKey', messageKey)
  fd.append('messageName', messageName)
  // GHL's list endpoint lags writes, so send the id we already hold rather than
  // making the server look the companion up again.
  if (mediaValueId) fd.append('mediaValueId', mediaValueId)
  return api('/custom-values/media', { method: 'POST', body: fd })
}

export async function clearDripMedia({ location, messageKey, messageName, mediaValueId }) {
  return api('/custom-values/media/clear', {
    method: 'POST',
    body: JSON.stringify({ location, messageKey, messageName, mediaValueId }),
  })
}

// Blog Automation
export const blogAutomation = {
  posts: (location) => api(`/blog-automation/posts${location ? `?location=${encodeURIComponent(location)}` : ''}`),
  status: () => api('/blog-automation/status'),
  run: (location, publish) => api('/blog-automation/run', { method: 'POST', body: JSON.stringify({ location, publish }) }),
  runAll: (publish) => api('/blog-automation/run-all', { method: 'POST', body: JSON.stringify({ publish }) }),
}

// Daily Snapshot
export async function getDailySnapshot({ date, location } = {}) {
  const params = new URLSearchParams()
  if (date) params.set('date', date)
  if (location) params.set('location', location)
  const qs = params.toString()
  return api('/reports/daily-snapshot' + (qs ? '?' + qs : ''))
}

// Monthly POS sales-commission CSV upload (Admin → Payroll Commissions).
export async function previewSalesCommissions(file) {
  const fd = new FormData(); fd.append('file', file)
  return api('/reports/payroll/sales-commissions/preview', { method: 'POST', body: fd })
}

export async function applySalesCommissions(file, period) {
  const fd = new FormData(); fd.append('file', file); fd.append('period', period)
  return api('/reports/payroll/sales-commissions/apply', { method: 'POST', body: fd })
}

// Childcare headcounts (Admin → Reports → Childcare).
export async function getChildcareReport({ start, end, locationSlug } = {}, options = {}) {
  const qs = new URLSearchParams({ start, end })
  if (locationSlug) qs.set('location_slug', locationSlug)
  return api('/reports/childcare?' + qs.toString(), options)
}

// Childcare kiosk check-ins (Analytics -> Childcare -> Kiosk Check-Ins).
export async function getChildcareKioskReport({ start, end, locationSlug } = {}, options = {}) {
  const qs = new URLSearchParams({ start, end })
  if (locationSlug) qs.set('location_slug', locationSlug)
  return api('/reports/childcare/kiosk?' + qs.toString(), options)
}

// Admin-only Render infrastructure status (mobile "Render" tile). Read-only.
export async function getRenderStatus(options = {}) {
  return api('/render-status', options)
}

export async function getRenderServiceLogs(serviceId, options = {}) {
  return api('/render-status/' + encodeURIComponent(serviceId) + '/logs', options)
}

// Workflow Maps (Marketing -> Workflows)
export async function getWorkflowMaps() {
  return api('/workflow-maps')
}

export async function getWorkflowMap(id) {
  return api('/workflow-maps/' + id)
}

export async function createWorkflowMap(data) {
  return api('/workflow-maps', { method: 'POST', body: JSON.stringify(data) })
}

export async function saveWorkflowMap(id, data) {
  return api('/workflow-maps/' + id, { method: 'PUT', body: JSON.stringify(data) })
}

export async function duplicateWorkflowMap(id) {
  return api('/workflow-maps/' + id + '/duplicate', { method: 'POST' })
}

export async function deleteWorkflowMap(id) {
  return api('/workflow-maps/' + id, { method: 'DELETE' })
}

// Workflow Maps: live GHL custom values for linked steps (read only)
export async function getWorkflowGhlValues(links = [], club = '') {
  return api('/workflow-maps/ghl-values?links=' + encodeURIComponent(JSON.stringify(links))
    + (club ? '&club=' + encodeURIComponent(club) : ''))
}

export async function createCustomValue(location, { name, value }) {
  return api('/custom-values?location=' + encodeURIComponent(location), {
    method: 'POST',
    body: JSON.stringify({ name, value }),
  })
}

// ── Workflow Transfer (owner only) ─────────────────────────────────────────
// Full-workflow reads and writes run as the GHL user, so those calls carry the
// GHL session handed over from the Agency Custom JS (see lib/ghlSession).
function ghlSessionHeaders(session) {
  return session ? { 'X-GHL-Session': session } : {}
}

export function getWorkflowTransferClubs() {
  return api('/ghl-workflows/clubs')
}

export function getWorkflowTransferList(club, fresh) {
  return api('/ghl-workflows/clubs/' + encodeURIComponent(club) + '/workflows' + (fresh ? '?fresh=1' : ''))
}

export function checkWorkflowTransferSession(session, club) {
  return api('/ghl-workflows/session-check', { method: 'POST', headers: ghlSessionHeaders(session), body: JSON.stringify({ club }) })
}

export function exportGhlWorkflow(session, club, id) {
  return api('/ghl-workflows/clubs/' + encodeURIComponent(club) + '/workflows/' + encodeURIComponent(id) + '/export', { headers: ghlSessionHeaders(session) })
}

export function previewWorkflowTransfer(payload, targets, batchNames) {
  return api('/ghl-workflows/preview', { method: 'POST', body: JSON.stringify({ payload, targets, batchNames }) })
}

export function getWorkflowFolder(session, club, parentId) {
  return api('/ghl-workflows/clubs/' + encodeURIComponent(club) + '/folder' + (parentId ? '?parentId=' + encodeURIComponent(parentId) : ''), { headers: ghlSessionHeaders(session) })
}

export function prepareWorkflowDrafts(session, club, items, folder) {
  return api('/ghl-workflows/prepare', { method: 'POST', headers: ghlSessionHeaders(session), body: JSON.stringify({ club, items, folder }) })
}

export function pushWorkflowTransfer(session, payload, target) {
  return api('/ghl-workflows/push', { method: 'POST', headers: ghlSessionHeaders(session), body: JSON.stringify({ payload, target }) })
}

export function getWorkflowSnapshots(params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()
  return api('/ghl-workflows/snapshots' + (qs ? '?' + qs : ''))
}

export function getWorkflowSnapshot(id) {
  return api('/ghl-workflows/snapshots/' + encodeURIComponent(id))
}

// Receipt Logbook (digital receipt folder). Photos are shrunk on the phone
// before upload but kept large enough (2400px) that small receipt print stays
// legible for an auditor and for the automatic read.
export const receipts = {
  meta: () => api('/receipts/meta'),
  list: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()
    return api('/receipts' + (qs ? '?' + qs : ''))
  },
  get: (id) => api('/receipts/' + id),
  create: async (files, { locationSlug } = {}) => {
    const fd = new FormData()
    for (const f of files) fd.append('files', await downscaleImage(f, { maxDimension: 2400 }))
    if (locationSlug !== undefined) fd.append('location_slug', locationSlug ?? 'corporate')
    return api('/receipts', { method: 'POST', body: fd })
  },
  addFiles: async (id, files) => {
    const fd = new FormData()
    for (const f of files) fd.append('files', await downscaleImage(f, { maxDimension: 2400 }))
    return api('/receipts/' + id + '/files', { method: 'POST', body: fd })
  },
  removeFile: (id, fileId) => api('/receipts/' + id + '/files/' + fileId, { method: 'DELETE' }),
  extract: (id) => api('/receipts/' + id + '/extract', { method: 'POST' }),
  update: (id, patch) => api('/receipts/' + id, { method: 'PATCH', body: JSON.stringify(patch) }),
  review: (id, reviewed) => api('/receipts/' + id + '/review', { method: 'POST', body: JSON.stringify({ reviewed }) }),
  reimburse: (id, reimbursed) => api('/receipts/' + id + '/reimburse', { method: 'POST', body: JSON.stringify({ reimbursed }) }),
  void: (id, reason) => api('/receipts/' + id + '/void', { method: 'POST', body: JSON.stringify({ reason }) }),
  restore: (id) => api('/receipts/' + id + '/restore', { method: 'POST' }),
  remove: (id) => api('/receipts/' + id, { method: 'DELETE' }),
  exportCsv: async (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()
    const headers = {}
    if (authToken) headers['Authorization'] = 'Bearer ' + authToken
    const impersonateId = getImpersonateId()
    if (impersonateId) headers['X-Impersonate-Staff-Id'] = impersonateId
    const res = await fetch(`${API_URL}/receipts/export.csv${qs ? '?' + qs : ''}`, { headers })
    if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`)
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `receipts-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}

// Marketing instance (owner-only). See auth/src/routes/marketingHub.js.
const mhQs = (params = {}) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()
  return s ? '?' + s : ''
}
const mhJson = (method, body) => ({ method, body: JSON.stringify(body || {}) })
export const marketingHub = {
  meta: () => api('/marketing-hub/meta'),
  overview: () => api('/marketing-hub/overview'),
  // Budget
  budget: (params) => api('/marketing-hub/budget' + mhQs(params)),
  saveBudgetLines: (lines) => api('/marketing-hub/budget/lines', mhJson('PUT', { lines })),
  copyBudget: (from, to) => api('/marketing-hub/budget/copy', mhJson('POST', { from, to })),
  budgetPace: (params) => api('/marketing-hub/budget/pace' + mhQs(params)),
  clarity: (params) => api('/marketing-hub/clarity' + mhQs(params)),
  clarityPull: () => api('/marketing-hub/clarity/pull', { method: 'POST' }),
  deleteBudgetLine: (id) => api('/marketing-hub/budget/lines/' + id, { method: 'DELETE' }),
  createExpense: (data) => api('/marketing-hub/expenses', mhJson('POST', data)),
  updateExpense: (id, data) => api('/marketing-hub/expenses/' + id, mhJson('PATCH', data)),
  deleteExpense: (id) => api('/marketing-hub/expenses/' + id, { method: 'DELETE' }),
  importExpenses: (file, preview) => {
    const fd = new FormData(); fd.append('file', file)
    return api('/marketing-hub/expenses/import' + (preview ? '?preview=1' : ''), { method: 'POST', body: fd })
  },
  uploadReceipt: (id, file) => {
    const fd = new FormData(); fd.append('file', file)
    return api('/marketing-hub/expenses/' + id + '/receipt', { method: 'POST', body: fd })
  },
  receiptUrl: (id) => api('/marketing-hub/expenses/' + id + '/receipt'),
  // Reporting
  reporting: (params) => api('/marketing-hub/reporting' + mhQs(params)),
  // Google Ads
  gadsCampaigns: (params) => api('/marketing-hub/google-ads/campaigns' + mhQs(params)),
  gadsDaily: (params) => api('/marketing-hub/google-ads/daily' + mhQs(params)),
  gadsAdGroups: (id, params) => api('/marketing-hub/google-ads/campaigns/' + id + '/ad-groups' + mhQs(params)),
  gadsKeywords: (id, params) => api('/marketing-hub/google-ads/campaigns/' + id + '/keywords' + mhQs(params)),
  gadsCampaignStatus: (id, status) => api('/marketing-hub/google-ads/campaigns/' + id + '/status', mhJson('POST', { status })),
  gadsAdGroupStatus: (id, status) => api('/marketing-hub/google-ads/ad-groups/' + id + '/status', mhJson('POST', { status })),
  gadsKeywordStatus: (adGroupId, id, status) => api('/marketing-hub/google-ads/keywords/' + adGroupId + '/' + id + '/status', mhJson('POST', { status })),
  gadsBudget: (budget_resource, daily_budget) => api('/marketing-hub/google-ads/budget', mhJson('POST', { budget_resource, daily_budget })),
  // Calendar
  calendar: (params) => api('/marketing-hub/calendar' + mhQs(params)),
  createEvent: (data) => api('/marketing-hub/calendar', mhJson('POST', data)),
  updateEvent: (id, data) => api('/marketing-hub/calendar/' + id, mhJson('PATCH', data)),
  deleteEvent: (id) => api('/marketing-hub/calendar/' + id, { method: 'DELETE' }),
  // Brand voice + copy
  voices: () => api('/marketing-hub/voices'),
  createVoice: (data) => api('/marketing-hub/voices', mhJson('POST', data)),
  updateVoice: (id, data) => api('/marketing-hub/voices/' + id, mhJson('PATCH', data)),
  deleteVoice: (id) => api('/marketing-hub/voices/' + id, { method: 'DELETE' }),
  generateCopy: (data) => api('/marketing-hub/copy/generate', mhJson('POST', data)),
  copyHistory: (params) => api('/marketing-hub/copy/history' + mhQs(params)),
  favoriteCopy: (id, favorite) => api('/marketing-hub/copy/' + id, mhJson('PATCH', { favorite })),
  deleteCopy: (id) => api('/marketing-hub/copy/' + id, { method: 'DELETE' }),
  // Admin: settings + annual budget targets
  settings: () => api('/marketing-hub/settings'),
  saveCategories: (categories) => api('/marketing-hub/settings/categories', mhJson('PUT', { categories })),
  saveSeasonality: (weights) => api('/marketing-hub/settings/seasonality', mhJson('PUT', { weights })),
  targets: (year) => api('/marketing-hub/targets' + mhQs({ year })),
  saveTargets: (year, items) => api('/marketing-hub/targets', mhJson('PUT', { year, items })),
  spreadTargets: (year, replace) => api('/marketing-hub/targets/spread', mhJson('POST', { year, replace })),
  // Leads + web joins
  leads: (params) => api('/marketing-hub/leads' + mhQs(params)),
  overviewLeads: () => api('/marketing-hub/overview/leads'),
  // Meta Ads Manager (read side; writes use the /meta-ads-manager helpers)
  metaRows: (params) => api('/marketing-hub/meta-ads/rows' + mhQs(params)),
  metaDaily: (params) => api('/marketing-hub/meta-ads/daily' + mhQs(params)),
  metaBreakdown: (params) => api('/marketing-hub/meta-ads/breakdown' + mhQs(params)),
  metaRefresh: () => api('/marketing-hub/meta-ads/refresh', { method: 'POST' }),
  // Email sends through GoHighLevel
  emailSends: () => api('/marketing-hub/email/sends'),
  emailSend: (id) => api('/marketing-hub/email/sends/' + id),
  createEmail: (data) => api('/marketing-hub/email/sends', mhJson('POST', data)),
  updateEmail: (id, data) => api('/marketing-hub/email/sends/' + id, mhJson('PATCH', data)),
  duplicateEmail: (id) => api('/marketing-hub/email/sends/' + id + '/duplicate', { method: 'POST' }),
  deleteEmail: (id) => api('/marketing-hub/email/sends/' + id, { method: 'DELETE' }),
  emailTags: (clubs) => api('/marketing-hub/email/tags' + mhQs({ clubs: (clubs || []).join(',') })),
  previewAudience: (audience) => api('/marketing-hub/email/audience/preview', mhJson('POST', { audience })),
  emailFields: () => api('/marketing-hub/email/fields'),
  segments: () => api('/marketing-hub/email/segments'),
  createSegment: (body) => api('/marketing-hub/email/segments', mhJson('POST', body)),
  updateSegment: (id, body) => api('/marketing-hub/email/segments/' + id, mhJson('PUT', body)),
  deleteSegment: (id) => api('/marketing-hub/email/segments/' + id, { method: 'DELETE' }),
  buildAudience: (id) => api('/marketing-hub/email/sends/' + id + '/build', { method: 'POST' }),
  testEmail: (id, club, email) => api('/marketing-hub/email/sends/' + id + '/test', mhJson('POST', { club, email })),
  sendEmail: (id, scheduled_at) => api('/marketing-hub/email/sends/' + id + '/send', mhJson('POST', { scheduled_at })),
  emailAction: (id, action) => api('/marketing-hub/email/sends/' + id + '/' + action, { method: 'POST' }),
  syncEmailStats: (id) => api('/marketing-hub/email/sends/' + id + '/sync-stats', { method: 'POST' }),
}

// Marketing → Social (Facebook + Instagram posting). See auth/src/routes/marketingSocial.js.
export const marketingIdeas = {
  meta: () => api('/marketing-hub/ideas/meta'),
  list: (params) => api('/marketing-hub/ideas' + mhQs(params)),
  update: (id, body) => api(`/marketing-hub/ideas/${id}`, mhJson('PATCH', body)),
  remove: (id) => api(`/marketing-hub/ideas/${id}`, { method: 'DELETE' }),
  make: (id, body) => api(`/marketing-hub/ideas/${id}/make`, mhJson('POST', body)),
  startRun: (brief) => api('/marketing-hub/ideas/runs', mhJson('POST', brief)),
  run: (id) => api(`/marketing-hub/ideas/runs/${id}`),
  runs: () => api('/marketing-hub/ideas/runs'),
  trends: () => api('/marketing-hub/ideas/trends'),
  trendHistory: () => api('/marketing-hub/ideas/trends/history'),
  trendReport: (id) => api(`/marketing-hub/ideas/trends/${id}`),
  startTrends: (focus) => api('/marketing-hub/ideas/trends', mhJson('POST', { focus })),
}

export const marketingSocial = {
  accounts: (fresh) => api('/marketing-hub/social/accounts' + mhQs({ fresh: fresh ? 1 : undefined })),
  analytics: (params) => api('/marketing-hub/social/analytics' + mhQs(params)),
  posts: (params) => api('/marketing-hub/social/posts' + mhQs(params)),
  signMedia: (files) => api('/marketing-hub/social/media/sign', mhJson('POST', { files })),
  createPost: (body) => api('/marketing-hub/social/posts', mhJson('POST', body)),
  updatePost: (id, body) => api(`/marketing-hub/social/posts/${id}`, mhJson('PATCH', body)),
  schedulePost: (id, body) => api(`/marketing-hub/social/posts/${id}/schedule`, mhJson('POST', body)),
  unschedulePost: (id) => api(`/marketing-hub/social/posts/${id}/unschedule`, { method: 'POST' }),
  declinePost: (id, note) => api(`/marketing-hub/social/posts/${id}/decline`, mhJson('POST', { note })),
  retryPost: (id) => api(`/marketing-hub/social/posts/${id}/retry`, { method: 'POST' }),
  postStats: (id) => api(`/marketing-hub/social/posts/${id}/stats`, { method: 'POST' }),
  duplicatePost: (id) => api(`/marketing-hub/social/posts/${id}/duplicate`, { method: 'POST' }),
  deletePost: (id) => api(`/marketing-hub/social/posts/${id}`, { method: 'DELETE' }),
  postUploadLink: (id, body) => api(`/marketing-hub/social/posts/${id}/upload-link`, mhJson('POST', body || {})),
  assignments: () => api('/marketing-hub/social/assignments'),
  createAssignment: (body) => api('/marketing-hub/social/assignments', mhJson('POST', body)),
  updateAssignment: (id, body) => api(`/marketing-hub/social/assignments/${id}`, mhJson('PATCH', body)),
  newAssignmentLink: (id) => api(`/marketing-hub/social/assignments/${id}/new-link`, { method: 'POST' }),
  deleteAssignment: (id) => api(`/marketing-hub/social/assignments/${id}`, { method: 'DELETE' }),
}
