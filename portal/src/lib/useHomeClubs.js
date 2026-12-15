import { useEffect, useState } from 'react'
import { getLocations } from './api'

// Which clubs Home adds up. Corporate and admin get every club; everyone else
// the clubs on their account, primary first. `scope` is 'all' or one club's
// slug, remembered on this device. One club means no switch at all.

const KEY = 'wcs-home-club'
export const clubSlug = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

export function orderClubs(list, primaryId) {
  const seen = new Set()
  const out = []
  for (const l of list || []) {
    if (!l?.name || seen.has(l.name)) continue
    seen.add(l.name)
    out.push({ id: l.id, name: l.name, slug: clubSlug(l.name) })
  }
  out.sort((a, b) => (a.id === primaryId ? -1 : b.id === primaryId ? 1 : a.name.localeCompare(b.name)))
  return out
}

export default function useHomeClubs(user) {
  const staff = user?.staff || {}
  const own = staff.locations || []
  const primary = own.find(l => l.is_primary) || own[0] || null
  const everyClub = staff.role === 'corporate' || staff.role === 'admin'
  const [all, setAll] = useState(null)
  const [scope, setScopeState] = useState(() => {
    try { return localStorage.getItem(KEY) || 'all' } catch { return 'all' }
  })

  useEffect(() => {
    if (!everyClub) return
    let live = true
    getLocations().then(r => { if (live) setAll(r?.locations || []) }).catch(() => { if (live) setAll([]) })
    return () => { live = false }
  }, [everyClub])

  const clubs = orderClubs(everyClub && all && all.length ? all : own, primary?.id)
  const picked = scope !== 'all' ? clubs.find(c => c.slug === scope) : null
  const scopeClubs = clubs.length <= 1 ? clubs : picked ? [picked] : clubs
  const setScope = (v) => {
    setScopeState(v)
    try { localStorage.setItem(KEY, v) } catch { /* private mode */ }
  }

  return {
    clubs,
    primary: clubs[0] || null,
    scope: picked ? picked.slug : 'all',
    setScope,
    scopeClubs,
    multi: scopeClubs.length > 1,
    label: scopeClubs.length > 1 ? (everyClub && clubs.length === scopeClubs.length ? 'All clubs' : 'Your clubs') : (scopeClubs[0]?.name || ''),
    // Wait for corporate's full club list before reading, so the numbers do
    // not flash one club's totals first.
    ready: !everyClub || all !== null,
  }
}
