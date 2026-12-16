// Last-seen copies of the Home numbers and today's list, kept on this device
// so Home can draw them the moment it opens and refresh quietly behind them.
// Each copy is tied to today's date and to what was asked for (the clubs), and
// the whole store is wiped on sign-out, so nobody sees someone else's day.

const KEY = 'wcs-home-snap'
const MAX = 20

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function readAll() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch { return {} }
}

export function readSnapshot(id) {
  if (!id) return undefined
  const hit = readAll()[id]
  return hit && hit.date === today() ? hit.value : undefined
}

export function writeSnapshot(id, value) {
  if (!id || value == null) return
  try {
    const all = readAll()
    delete all[id]
    all[id] = { date: today(), value }
    const keys = Object.keys(all)
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) delete all[k]
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch { /* storage full or blocked: Home still works, just not instantly */ }
}

export function clearSnapshots() {
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}
