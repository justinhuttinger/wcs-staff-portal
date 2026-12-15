// Which ABC Financial link the ABC tile opens, and for which club.
//
// Split out with no imports so `node --test` can load it (see
// abcLocationResolve.test.mjs). The stored preference lives in abcLocation.js.
//
// The rule, in order:
//   1. An `abc_url` handed to the page wins. The Portal app (launcher) always
//      passes the machine's own workstation link this way, and so does a
//      browser bookmark set up with one. Those machines are unchanged.
//   2. Otherwise (plain Chrome / Safari), the person's chosen ABC location from
//      their Profile, if it is still one of their locations.
//   3. Otherwise their primary location.
//   4. A club with no ABC link resolves to no URL, and the kiosk page shows its
//      setup screen exactly as it did before this existed.

const norm = (s) => String(s || '').trim().toLowerCase()

/**
 * The clubs a person may pick from: their own assigned locations, or every
 * active club when they have none assigned (an owner account, say).
 * Each entry is { name, abcUrl }.
 */
export function abcLocationOptions({ staffLocations, clubs } = {}) {
  const byName = new Map((clubs || []).map(c => [norm(c.name), c]))
  const mine = (staffLocations || []).filter(l => l && l.name)
  const source = mine.length
    ? mine.map(l => ({ name: l.name, abcUrl: l.abc_url || byName.get(norm(l.name))?.abcUrl || '' }))
    : (clubs || []).map(c => ({ name: c.name, abcUrl: c.abcUrl || '' }))
  const seen = new Set()
  return source.filter(o => (seen.has(norm(o.name)) ? false : seen.add(norm(o.name))))
}

/**
 * @returns {{ abcUrl: string|null, location: string|null }} the link to open
 *   and the club it belongs to. location is null when the caller should keep
 *   using the portal's own location (case 1).
 */
export function resolveAbc({ paramUrl, choice, staffLocations, clubs } = {}) {
  if (paramUrl) return { abcUrl: paramUrl, location: null }

  const options = abcLocationOptions({ staffLocations, clubs })
  const primaryName = (staffLocations || []).find(l => l && l.is_primary)?.name
  const pick =
    (choice && options.find(o => norm(o.name) === norm(choice))) ||
    (primaryName && options.find(o => norm(o.name) === norm(primaryName))) ||
    null
  if (!pick) return { abcUrl: null, location: null }
  return { abcUrl: pick.abcUrl || null, location: pick.name }
}
