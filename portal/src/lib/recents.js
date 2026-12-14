// The last few places someone opened in the portal (tools and reports), for the
// side menu's Recent section. Kept per browser; nothing personal leaves it.
const KEY = 'wcs-recent'
const MAX = 6

export function readRecents() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter(k => typeof k === 'string') : []
  } catch { return [] }
}

export function pushRecent(list, key) {
  if (!key) return list
  return [key, ...list.filter(k => k !== key)].slice(0, MAX)
}

export function saveRecents(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* private mode */ }
}
