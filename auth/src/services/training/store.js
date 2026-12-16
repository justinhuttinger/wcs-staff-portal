// auth/src/services/training/store.js
// Supabase reads/writes for the Training tile. The route takes this as an
// injected dependency so its tests run against an in-memory fake.
const { supabaseAdmin } = require('../supabase')
const { loadCatalog } = require('./catalog')

const MISSION_COLS = 'key, system, title, config, sort, is_active'
const CALL_COLS = 'id, staff_id, trainee_id, call_type, difficulty, persona, conversation_id, status, transcript, grade, duration_secs, created_at, graded_at'
const HISTORY_COLS = 'id, mission_key, score, passed, results, status, started_at, submitted_at'

function unwrap({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

// owner = { trainee_id } for a picked trainee (or a personal link), else
// { staff_id } for the signed-in person's own rows from before trainees.
function own(q, owner) {
  return owner.trainee_id ? q.eq('trainee_id', owner.trainee_id) : q.eq('staff_id', owner.staff_id).is('trainee_id', null)
}

const TRAINEE_COLS = 'id, club_number, abc_employee_id, name, link_created_at, last_active_at, created_at'

const store = {
  productCatalog() {
    return loadCatalog(supabaseAdmin)
  },
  async listMissions() {
    return unwrap(await supabaseAdmin.from('training_missions').select(MISSION_COLS)
      .eq('is_active', true).order('sort', { ascending: true }))
  },
  async getMission(key) {
    return unwrap(await supabaseAdmin.from('training_missions').select(MISSION_COLS)
      .eq('key', key).eq('is_active', true).maybeSingle())
  },
  async createAttempt(row) {
    return unwrap(await supabaseAdmin.from('training_attempts').insert(row).select('id, staff_id, trainee_id, mission_key, world, status').single())
  },
  async getAttempt(id) {
    return unwrap(await supabaseAdmin.from('training_attempts').select('id, staff_id, trainee_id, mission_key, world, status').eq('id', id).maybeSingle())
  },
  // Conditional on status='open', so a double submit grades once.
  async gradeAttemptIfOpen(id, patch) {
    const rows = unwrap(await supabaseAdmin.from('training_attempts')
      .update({ ...patch, status: 'graded' })
      .eq('id', id).eq('status', 'open')
      .select('id'))
    return rows && rows.length ? rows[0] : null
  },
  async listAttempts(owner, missionKey) {
    let q = own(supabaseAdmin.from('training_attempts').select(HISTORY_COLS), owner).eq('status', 'graded')
      .order('submitted_at', { ascending: false }).limit(50)
    if (missionKey) q = q.eq('mission_key', missionKey)
    return unwrap(await q)
  },
  // Practice sales calls (voice.js). Only the server writes these.
  async createCall(row) {
    return unwrap(await supabaseAdmin.from('training_calls').insert(row).select(CALL_COLS).single())
  },
  async getCall(id) {
    return unwrap(await supabaseAdmin.from('training_calls').select(CALL_COLS).eq('id', id).maybeSingle())
  },
  async updateCall(id, patch) {
    return unwrap(await supabaseAdmin.from('training_calls').update(patch).eq('id', id).select(CALL_COLS).single())
  },
  async listCalls(owner) {
    return unwrap(await own(supabaseAdmin.from('training_calls').select(CALL_COLS), owner).order('created_at', { ascending: false }).limit(50))
  },
  // Calls started today (UTC day is close enough for a daily cap).
  async callsToday(owner) {
    const since = new Date(); since.setUTCHours(0, 0, 0, 0)
    const { count, error } = await own(supabaseAdmin.from('training_calls').select('id', { count: 'exact', head: true }), owner)
      .gte('created_at', since.toISOString())
    if (error) throw new Error(error.message)
    return count || 0
  },
  async bestByMission(owner) {
    const rows = unwrap(await own(supabaseAdmin.from('training_attempts').select('mission_key, score, passed'), owner)
      .eq('status', 'graded').limit(5000))
    const out = {}
    for (const r of rows || []) {
      const b = out[r.mission_key] || { best_score: 0, attempts: 0, passed: false }
      b.attempts++
      b.best_score = Math.max(b.best_score, r.score || 0)
      b.passed = b.passed || !!r.passed
      out[r.mission_key] = b
    }
    return out
  },

  // ---- Trainees (migration 303) ----
  // Clubs a signed-in person can train people for: every club for the
  // all-locations roles, else the clubs on their staff_locations.
  async clubsFor(staff) {
    const { CLUBS } = require('../../config/clubs')
    const { canSeeAllLocations } = require('../../middleware/role')
    const all = CLUBS.map(c => ({ club_number: String(c.clubNumber), name: c.name, slug: c.slug }))
    if (canSeeAllLocations(staff.role)) return all
    const ids = staff.location_ids || []
    if (!ids.length) return []
    const names = unwrap(await supabaseAdmin.from('locations').select('name').in('id', ids)).map(l => String(l.name || '').toLowerCase())
    return all.filter(c => names.includes(c.slug))
  },
  async employees(clubNumber) {
    return unwrap(await supabaseAdmin.from('abc_employees').select('employee_id, full_name, position')
      .eq('club_number', clubNumber).eq('status', 'active').order('full_name', { ascending: true }).limit(500))
  },
  async employee(clubNumber, employeeId) {
    return unwrap(await supabaseAdmin.from('abc_employees').select('employee_id, full_name, position')
      .eq('club_number', clubNumber).eq('employee_id', employeeId).maybeSingle())
  },
  async listTrainees(clubNumbers) {
    if (!clubNumbers.length) return []
    return unwrap(await supabaseAdmin.from('training_trainees').select(TRAINEE_COLS).in('club_number', clubNumbers).order('name').limit(1000))
  },
  async getTrainee(id) {
    return unwrap(await supabaseAdmin.from('training_trainees').select(TRAINEE_COLS).eq('id', id).maybeSingle())
  },
  async traineeByLinkHash(hash) {
    return unwrap(await supabaseAdmin.from('training_trainees').select(TRAINEE_COLS).eq('link_hash', hash).maybeSingle())
  },
  // The trainee row for an ABC employee, made the first time they're picked.
  async traineeForEmployee(clubNumber, employeeId, name) {
    const found = unwrap(await supabaseAdmin.from('training_trainees').select(TRAINEE_COLS)
      .eq('club_number', clubNumber).eq('abc_employee_id', employeeId).maybeSingle())
    if (found) return found
    const { data, error } = await supabaseAdmin.from('training_trainees')
      .insert({ club_number: clubNumber, abc_employee_id: employeeId, name }).select(TRAINEE_COLS).single()
    if (!error) return data
    // Two devices picked them at once: read the row the other one made.
    return unwrap(await supabaseAdmin.from('training_trainees').select(TRAINEE_COLS)
      .eq('club_number', clubNumber).eq('abc_employee_id', employeeId).single())
  },
  async setTraineeLink(id, hash, byStaffId) {
    return unwrap(await supabaseAdmin.from('training_trainees')
      .update({ link_hash: hash, link_created_at: hash ? new Date().toISOString() : null, link_created_by: hash ? byStaffId : null })
      .eq('id', id).select(TRAINEE_COLS).single())
  },
  async touchTrainee(id) {
    await supabaseAdmin.from('training_trainees').update({ last_active_at: new Date().toISOString() }).eq('id', id)
  },
  // Progress for the Team view: graded attempts and calls per trainee.
  async teamActivity(traineeIds) {
    if (!traineeIds.length) return { attempts: [], calls: [] }
    const [attempts, calls] = await Promise.all([
      supabaseAdmin.from('training_attempts').select('trainee_id, mission_key, score, passed, submitted_at')
        .in('trainee_id', traineeIds).eq('status', 'graded').limit(20000),
      supabaseAdmin.from('training_calls').select('trainee_id, status, grade, created_at')
        .in('trainee_id', traineeIds).limit(20000),
    ])
    return { attempts: unwrap(attempts), calls: unwrap(calls) }
  },
}

module.exports = { store }
