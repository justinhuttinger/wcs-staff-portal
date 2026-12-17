// Who is training: small pure helpers for the trainee picker, personal links
// and the practice window address. Tested in who.test.mjs.

const RECENT_KEY = 'wcs-training-recent'
const RECENT_MAX = 6

// People picked recently on this computer, newest first, for one-tap picks
// on a shared manager's computer.
export function loadRecent(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(RECENT_KEY) || '[]')
    return Array.isArray(list) ? list.filter(t => t && t.id && t.name).slice(0, RECENT_MAX) : []
  } catch { return [] }
}

export function addRecent(t, storage = globalThis.localStorage) {
  const next = [{ id: t.id, name: t.name, club_number: t.club_number }, ...loadRecent(storage).filter(x => x.id !== t.id)].slice(0, RECENT_MAX)
  try { storage?.setItem(RECENT_KEY, JSON.stringify(next)) } catch { /* private mode */ }
  return next
}

export function forgetRecent(id, storage = globalThis.localStorage) {
  const next = loadRecent(storage).filter(x => x.id !== id)
  try { storage?.setItem(RECENT_KEY, JSON.stringify(next)) } catch { /* private mode */ }
  return next
}

// Search by any part of the name: "ca ex" finds "Casey Example".
export function filterPeople(people, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return people || []
  return (people || []).filter(p => {
    const name = String(p.name || '').toLowerCase()
    return words.every(w => name.split(/\s+/).some(part => part.startsWith(w)) || name.includes(w))
  })
}

export const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?'

// "Today", "Yesterday", "3 days ago", "Mar 4".
export function ago(iso, now = new Date()) {
  const d = new Date(iso)
  if (!iso || Number.isNaN(+d)) return ''
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate())
  const n = Math.round((day(now) - day(d)) / 86400000)
  if (n <= 0) return 'Today'
  if (n === 1) return 'Yesterday'
  if (n < 7) return `${n} days ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

// The practice window. It carries who is training, so the window records
// their progress (a personal link carries the link itself).
// mission: start that mission as soon as the window opens.
export function practiceWindowUrl(system, { traineeId, link, mission } = {}) {
  const q = new URLSearchParams({ system })
  if (link) q.set('link', link)
  else if (traineeId) q.set('trainee', traineeId)
  if (mission) q.set('mission', mission)
  return `/training.html?${q}`
}

// A trainee's personal link: opens Training as them, no portal sign-in.
export function personalLinkUrl(secret, origin = globalThis.location?.origin || '') {
  return `${origin}/training.html?link=${encodeURIComponent(secret)}`
}

// A window as big as the screen, without the portal around it. Returns null
// when the browser blocks it (the caller shows practice in the page instead).
export function openPracticeWindow(system, who, open = globalThis.open, scr = globalThis.screen) {
  const w = scr?.availWidth || 1920
  const h = scr?.availHeight || 1080
  return open(practiceWindowUrl(system, who), `wcs-practice-${system}`, `popup=yes,left=0,top=0,width=${w},height=${h}`)
}

// Missions still to do first (in order), passed ones apart so they can be
// tucked away.
export function splitMissions(missions) {
  const list = missions || []
  return { todo: list.filter(m => !m.passed), passed: list.filter(m => m.passed) }
}
