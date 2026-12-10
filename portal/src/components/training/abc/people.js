// Small helpers shared by the front desk screens.
export const fullName = (m) => `${m.first_name} ${m.last_name}`
export const initials = (m) => `${m.first_name?.[0] || ''}${m.last_name?.[0] || ''}`
export const money = (n) => `$${Number(n || 0).toFixed(2)}`
export const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export function minutesAgo(iso, now = Date.now()) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000))
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`
}

// Search like the check-in box: digits = barcode (exact), else last name
// (then "last, first" or "first last" also work).
export function searchMembers(members, query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return []
  if (/^\d+$/.test(q)) return members.filter(m => m.barcode === q)
  const parts = q.split(/[\s,]+/).filter(Boolean)
  return members.filter(m => {
    const last = m.last_name.toLowerCase()
    const first = m.first_name.toLowerCase()
    if (parts.length === 1) return last.startsWith(parts[0])
    return parts.every(p => last.startsWith(p) || first.startsWith(p))
  }).sort((a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name))
}

// Avatar colours: stable per member so the feed reads at a glance.
const SWATCHES = ['#5c6bc0', '#26a69a', '#ef6c00', '#8d6e63', '#7e57c2', '#00897b', '#c0ca33', '#d81b60']
export function swatch(id) {
  let h = 0
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return SWATCHES[h % SWATCHES.length]
}
