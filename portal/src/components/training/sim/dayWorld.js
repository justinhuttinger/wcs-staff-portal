// Free play keeps its world for the day: texts, notes and bookings survive a
// refresh or closing the window, and everything starts fresh the next day
// (or on Reset). Stored in this browser only; nothing goes to the server.
const key = (system) => `wcs-training-world-${system}`
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function loadDayWorld(system, storage = globalThis.localStorage, day = today()) {
  try {
    const saved = JSON.parse(storage?.getItem(key(system)) || 'null')
    if (saved && saved.day === day && saved.state) return saved.state
    storage?.removeItem(key(system))
  } catch { /* corrupt or unavailable: start fresh */ }
  return null
}

export function saveDayWorld(system, state, storage = globalThis.localStorage, day = today()) {
  try { storage?.setItem(key(system), JSON.stringify({ day, state })) } catch { /* full or private mode */ }
}

export function clearDayWorld(system, storage = globalThis.localStorage) {
  try { storage?.removeItem(key(system)) } catch { /* ignore */ }
}
