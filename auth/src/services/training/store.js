// auth/src/services/training/store.js
// Supabase reads/writes for the Training tile. The route takes this as an
// injected dependency so its tests run against an in-memory fake.
const { supabaseAdmin } = require('../supabase')
const { loadCatalog } = require('./catalog')

const MISSION_COLS = 'key, system, title, config, sort, is_active'
const CALL_COLS = 'id, staff_id, call_type, difficulty, persona, conversation_id, status, transcript, grade, duration_secs, created_at, graded_at'
const HISTORY_COLS = 'id, mission_key, score, passed, results, status, started_at, submitted_at'

function unwrap({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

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
    return unwrap(await supabaseAdmin.from('training_attempts').insert(row).select('id, staff_id, mission_key, world, status').single())
  },
  async getAttempt(id) {
    return unwrap(await supabaseAdmin.from('training_attempts').select('id, staff_id, mission_key, world, status').eq('id', id).maybeSingle())
  },
  // Conditional on status='open', so a double submit grades once.
  async gradeAttemptIfOpen(id, staffId, patch) {
    const rows = unwrap(await supabaseAdmin.from('training_attempts')
      .update({ ...patch, status: 'graded' })
      .eq('id', id).eq('staff_id', staffId).eq('status', 'open')
      .select('id'))
    return rows && rows.length ? rows[0] : null
  },
  async listAttempts(staffId, missionKey) {
    let q = supabaseAdmin.from('training_attempts').select(HISTORY_COLS)
      .eq('staff_id', staffId).eq('status', 'graded')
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
  async listCalls(staffId) {
    return unwrap(await supabaseAdmin.from('training_calls').select(CALL_COLS)
      .eq('staff_id', staffId).order('created_at', { ascending: false }).limit(50))
  },
  async bestByMission(staffId) {
    const rows = unwrap(await supabaseAdmin.from('training_attempts').select('mission_key, score, passed')
      .eq('staff_id', staffId).eq('status', 'graded').limit(5000))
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
}

module.exports = { store }
