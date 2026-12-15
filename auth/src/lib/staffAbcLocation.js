// Each staff member's ABC location: which club's ABC Financial login the ABC
// tile opens for them in a plain browser. Admin-only (Admin > Staff); staff
// cannot change it. NULL means "their primary location".
//
// Stored in staff.abc_location_id (migration 291). Reads tolerate the column
// not existing yet, so this code can ship before the migration is applied: a
// failed read just means "no override", and nobody's sign-in depends on it.
const { supabaseAdmin } = require('../services/supabase')

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Normalize the abc_location_id an admin sent.
 *   undefined          -> undefined (not sent: leave it alone)
 *   null / ''          -> null      (back to their primary location)
 *   a UUID             -> that UUID
 *   anything else      -> { error }
 * Pure, so it is unit-tested.
 */
function parseAbcLocationId(raw) {
  if (raw === undefined) return { value: undefined }
  if (raw === null || raw === '') return { value: null }
  if (typeof raw === 'string' && UUID_RE.test(raw)) return { value: raw.toLowerCase() }
  return { error: 'abc_location_id must be a location id or empty' }
}

/** staff id -> abc_location_id for these staff. Empty map on any failure. */
async function abcLocationIdsFor(staffIds) {
  const out = new Map()
  if (!staffIds?.length) return out
  try {
    const { data, error } = await supabaseAdmin
      .from('staff').select('id, abc_location_id').in('id', staffIds)
    if (error) return out
    for (const r of data || []) if (r.abc_location_id) out.set(r.id, r.abc_location_id)
  } catch {}
  return out
}

/** This person's ABC location as { id, name, abc_url }, or null. Never throws. */
async function abcLocationFor(staffId) {
  try {
    const { data, error } = await supabaseAdmin
      .from('staff').select('abc_location_id, locations:abc_location_id(id, name, abc_url)')
      .eq('id', staffId).maybeSingle()
    if (error || !data?.locations) return null
    const l = data.locations
    return { id: l.id, name: l.name, abc_url: l.abc_url || null }
  } catch {
    return null
  }
}

module.exports = { parseAbcLocationId, abcLocationIdsFor, abcLocationFor }
