// auth/src/routes/trainingSim.js
// Training tile API: practice missions in look-alike CRM / front desk screens.
// Spec: docs/superpowers/specs/2026-12-10-training-simulator-design.md
//
// Flow: start an attempt -> server builds a fresh fake world and stores it ->
// the browser runs the practice screen locally -> submit posts the final state
// and action log -> graded here by services/training/checks.js against the
// STORED world. Mission checks never leave the server.
//
// Practice only: nothing here talks to GHL, ABC or Retell. Practice calls
// (/calls) talk to an ElevenLabs voice agent; see services/training/voice.js.
const { Router } = require('express')
const { buildWorld, renderText } = require('../services/training/world')
const { SANDBOXES } = require('../services/training/sandbox')
const { gradeAttempt } = require('../services/training/checks')
const { CALL_TYPES } = require('../services/university/callTypes')
const { OBJECTIONS, PERSONALITIES, DIFFICULTIES, defaultCallType, personaFor, transcriptText } = require('../services/training/voice')

const crypto = require('crypto')
const { roleLevel, ROLE_HIERARCHY } = require('../middleware/role')

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BODY_ITEMS = 2000
// Personal links cost real money per AI call and text, so cap them per day.
const LINK_CALLS_PER_DAY = 20
const LINK_TEXTS_PER_DAY = 300

const hashLink = (secret) => crypto.createHash('sha256').update(String(secret)).digest('hex')
const newLinkSecret = () => crypto.randomBytes(24).toString('base64url')
const isLead = (staff) => !!staff && roleLevel(staff.role) >= ROLE_HIERARCHY.indexOf('lead')
const traineeView = (t) => t && ({ id: t.id, name: t.name, club_number: t.club_number, has_link: !!t.link_created_at, last_active_at: t.last_active_at || null })

// For the mission list: a plain summary (prompts can hold {{placeholders}}
// that only make sense once a world exists).
function listedMission(m) {
  const c = m.config || {}
  return { key: m.key, system: m.system, title: m.title, prompt: c.summary || c.prompt || '', hints: [] }
}

// For a started attempt: prompt + hints filled in from that attempt's world.
function startedMission(m, world) {
  const c = m.config || {}
  return {
    key: m.key, system: m.system, title: m.title,
    prompt: renderText(c.prompt || '', world),
    hints: (c.hints || []).map(h => renderText(h, world)),
  }
}

// Live drink/snack names + prices for front desk worlds. A failure falls back
// to world.js's built-in catalog so a mission always starts.
async function catalogFor(store) {
  if (typeof store.productCatalog !== 'function') return []
  try { return await store.productCatalog() } catch (err) {
    console.error('[training] catalog unavailable:', err.message)
    return []
  }
}

function createTrainingRouter({ store, guards = [], voice = null, sms = null, scripts = null, linkGuard = null }) {
  const router = Router()
  // A personal link (X-Training-Link) stands in for the portal sign-in.
  router.use(async (req, res, next) => {
    const secret = req.get('x-training-link')
    if (!secret) return next()
    try {
      const t = secret.length >= 20 && secret.length <= 80 ? await store.traineeByLinkHash(hashLink(secret)) : null
      if (!t) return res.status(401).json({ error: 'This training link is no longer active. Ask your manager for a new one.', link_invalid: true })
      req.staff = null
      req.trainee = t
      req.viaLink = true
      if (store.touchTrainee) store.touchTrainee(t.id).catch(() => {})
      next()
    } catch (err) { next(err) }
  })
  for (const g of guards) router.use((req, res, next) => (req.viaLink ? next() : g(req, res, next)))
  if (linkGuard) router.use(linkGuard)

  // Signed in: who is training this time (?trainee=), checked against the
  // clubs the signed-in person can reach. Without one, the signed-in person.
  router.use(async (req, res, next) => {
    if (req.viaLink) return next()
    const id = typeof req.query.trainee === 'string' ? req.query.trainee : ''
    if (!id) { req.trainee = null; return next() }
    try {
      if (!UUID_RE.test(id)) return res.status(400).json({ error: 'bad trainee' })
      const [t, clubs] = await Promise.all([store.getTrainee(id), store.clubsFor(req.staff)])
      if (!t || !clubs.some(c => c.club_number === t.club_number)) return res.status(404).json({ error: 'Trainee not found', trainee_invalid: true })
      req.trainee = t
      if (store.touchTrainee) store.touchTrainee(t.id).catch(() => {})
      next()
    } catch (err) { next(err) }
  })
  const owner = (req) => (req.trainee ? { trainee_id: req.trainee.id } : { staff_id: req.staff.id })
  const stamp = (req) => ({ staff_id: req.staff ? req.staff.id : null, trainee_id: req.trainee ? req.trainee.id : null })
  const owns = (req, row) => (req.trainee ? row.trainee_id === req.trainee.id : (row.staff_id === req.staff.id && !row.trainee_id))
  // The person in the persona prompts ("the rep's name").
  const traineePerson = (req) => (req.trainee ? { first_name: String(req.trainee.name || '').split(' ')[0], display_name: req.trainee.name } : req.staff)

  const fail = (res, err) => {
    console.error('[training]', err.message)
    res.status(500).json({ error: 'training request failed' })
  }

  router.get('/missions', async (req, res) => {
    try {
      const [missions, best] = await Promise.all([store.listMissions(), store.bestByMission(owner(req))])
      res.json({
        missions: (missions || []).map(m => ({
          ...listedMission(m),
          best_score: best[m.key]?.best_score ?? null,
          attempts: best[m.key]?.attempts ?? 0,
          passed: !!best[m.key]?.passed,
        })),
      })
    } catch (err) { fail(res, err) }
  })

  router.post('/missions/:key/attempts', async (req, res) => {
    try {
      const mission = await store.getMission(req.params.key)
      if (!mission) return res.status(404).json({ error: 'Mission not found' })
      const catalog = mission.system === 'abc' ? await catalogFor(store) : []
      const world = buildWorld(mission.config?.seed, Math.random, new Date(), { catalog })
      const row = await store.createAttempt({ ...stamp(req), mission_key: mission.key, world })
      res.json({ attempt: { id: row.id, mission: startedMission(mission, world), world } })
    } catch (err) { fail(res, err) }
  })

  // Free-play environment: a fresh rich world, not graded, not stored.
  router.get('/sandbox/:system', async (req, res) => {
    try {
      const seed = Object.prototype.hasOwnProperty.call(SANDBOXES, req.params.system) ? SANDBOXES[req.params.system] : null
      if (!seed) return res.status(404).json({ error: 'Unknown practice environment' })
      const catalog = req.params.system === 'abc' ? await catalogFor(store) : []
      res.json({ world: buildWorld(seed, Math.random, new Date(), { catalog }) })
    } catch (err) { fail(res, err) }
  })

  router.post('/attempts/:id/submit', async (req, res) => {
    try {
      if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Attempt not found' })
      const attempt = await store.getAttempt(req.params.id)
      if (!attempt || !owns(req, attempt)) return res.status(404).json({ error: 'Attempt not found' })
      if (attempt.status !== 'open') return res.status(409).json({ error: 'Already submitted' })
      const mission = await store.getMission(attempt.mission_key)
      if (!mission) return res.status(404).json({ error: 'Mission not found' })

      const finalState = req.body && typeof req.body.final_state === 'object' ? req.body.final_state : null
      const actionLog = Array.isArray(req.body?.action_log) ? req.body.action_log.slice(0, MAX_BODY_ITEMS) : []
      const graded = gradeAttempt(mission.config || {}, attempt.world, finalState, actionLog)

      const saved = await store.gradeAttemptIfOpen(attempt.id, {
        final_state: finalState, action_log: actionLog,
        score: graded.score, passed: graded.passed, results: graded.results,
        submitted_at: new Date().toISOString(),
      })
      if (!saved) return res.status(409).json({ error: 'Already submitted' })
      res.json(graded)
    } catch (err) { fail(res, err) }
  })

  router.get('/attempts', async (req, res) => {
    try {
      const key = typeof req.query.mission === 'string' && req.query.mission ? req.query.mission : null
      const rows = await store.listAttempts(owner(req), key)
      res.json({
        attempts: (rows || []).map(a => ({
          id: a.id, mission_key: a.mission_key, score: a.score, passed: a.passed,
          results: a.results, submitted_at: a.submitted_at,
        })),
      })
    } catch (err) { fail(res, err) }
  })

  // ---- Practice sales calls (ElevenLabs voice agent) ----
  // voice = { client: { agentId, signedUrl(), conversation(id) }, grade(args) }
  // or null when ELEVENLABS_API_KEY / ELEVENLABS_TRAINING_AGENT_ID are unset.
  const callView = (c) => ({
    id: c.id, call_type: c.call_type, difficulty: c.difficulty, status: c.status,
    lead_name: c.persona && c.persona.lead_full_name, objection: c.persona && c.persona.objection_key,
    score: c.grade ? c.grade.overall_score : null, grade: c.grade || null,
    transcript: c.transcript || null, duration_secs: c.duration_secs || null,
    created_at: c.created_at, graded_at: c.graded_at || null,
  })

  router.get('/calls/config', (req, res) => {
    res.json({
      enabled: !!voice,
      sms_replies: !!sms,
      call_types: Object.entries(CALL_TYPES).map(([key, t]) => ({ key, label: t.label })),
      difficulties: DIFFICULTIES,
      objections: Object.keys(OBJECTIONS),
      personalities: Object.keys(PERSONALITIES),
    })
  })

  router.post('/calls/start', async (req, res) => {
    if (!voice) return res.status(503).json({ error: 'Practice calls are not set up yet' })
    try {
      const b = req.body || {}
      const contact = b.contact && typeof b.contact === 'object' ? b.contact : {}
      const persona = personaFor({
        contact: { first_name: contact.first_name, last_name: contact.last_name, source: contact.source, tags: Array.isArray(contact.tags) ? contact.tags.slice(0, 20) : [] },
        callType: b.call_type || defaultCallType(contact), difficulty: b.difficulty, objection: b.objection, personality: b.personality, trainee: traineePerson(req),
      })
      if (req.viaLink && (await store.callsToday(owner(req))) >= LINK_CALLS_PER_DAY) {
        return res.status(429).json({ error: `That's ${LINK_CALLS_PER_DAY} practice calls today. Calls open again tomorrow.` })
      }
      const signedUrl = await voice.client.signedUrl()
      const row = await store.createCall({ ...stamp(req), call_type: persona.call_type, difficulty: persona.difficulty, persona, status: 'started' })
      res.json({ call_id: row.id, signed_url: signedUrl, dynamic_variables: persona, voice_id: persona.voice_id })
    } catch (err) { fail(res, err) }
  })

  router.post('/calls/:id/finish', async (req, res) => {
    if (!voice) return res.status(503).json({ error: 'Practice calls are not set up yet' })
    const { id } = req.params
    const convId = String((req.body && req.body.conversation_id) || '')
    if (!UUID_RE.test(id)) return res.status(400).json({ error: 'bad call id' })
    if (!/^[\w-]{6,80}$/.test(convId)) return res.status(400).json({ error: 'conversation_id required' })
    try {
      const call = await store.getCall(id)
      if (!call || !owns(req, call)) return res.status(404).json({ error: 'call not found' })
      if (call.status === 'graded' || call.status === 'too_short') return res.json(callView(call))
      if (call.conversation_id && call.conversation_id !== convId) return res.status(409).json({ error: 'call already has a conversation' })
      const conv = await voice.client.conversation(convId)
      if (!conv || conv.agent_id !== voice.client.agentId) return res.status(404).json({ error: 'conversation not found' })
      // ElevenLabs finishes the transcript a few seconds after hang-up.
      if (!['done', 'failed'].includes(conv.status)) {
        if (!call.conversation_id) await store.updateCall(id, { conversation_id: convId, status: 'processing' })
        return res.status(202).json({ id, status: 'processing' })
      }
      const transcript = transcriptText(conv.transcript)
      const duration = Math.round(Number(conv.metadata && conv.metadata.call_duration_secs) || 0) || null
      const repTurns = (conv.transcript || []).filter(t => t && t.role === 'user' && String(t.message || '').trim()).length
      if (repTurns < 2 || transcript.length < 120) {
        const done = await store.updateCall(id, { conversation_id: convId, transcript, duration_secs: duration, status: 'too_short', graded_at: new Date().toISOString() })
        return res.json(callView(done))
      }
      const p = call.persona || {}
      const g = await voice.grade({
        transcript, callType: call.call_type, scenario: `Practice GHL lead (${p.lead_source || 'web'})`,
        difficulty: call.difficulty, primaryObjection: p.primary_objection, leadSource: p.lead_source,
      })
      const grade = { overall_score: g.overall_score, stage_scores: g.stage_scores, strengths: g.strengths, improvements: g.improvements, model: g.model }
      const done = await store.updateCall(id, { conversation_id: convId, transcript, duration_secs: duration, grade, status: 'graded', graded_at: new Date().toISOString() })
      res.json(callView(done))
    } catch (err) { fail(res, err) }
  })

  // ---- Practice texts: the lead texts back (free play only, nothing sent) ----
  // sms = { reply({ contact, messages, difficulty, trainee }) -> { reply } } or null.
  router.post('/sms/reply', async (req, res) => {
    if (!sms) return res.status(503).json({ error: 'AI replies are not set up yet' })
    try {
      const b = req.body || {}
      const c = b.contact && typeof b.contact === 'object' ? b.contact : {}
      const contact = { id: String(c.id || '').slice(0, 80), first_name: c.first_name, last_name: c.last_name, source: c.source, tags: Array.isArray(c.tags) ? c.tags.slice(0, 20) : [] }
      const messages = (Array.isArray(b.messages) ? b.messages : []).slice(-30)
        .map(m => ({ dir: m && m.dir === 'in' ? 'in' : 'out', body: String((m && m.body) || '').slice(0, 600) }))
      if (!messages.length || messages[messages.length - 1].dir !== 'out') return res.status(400).json({ error: 'the last message must be yours' })
      if (req.viaLink && !textBudget(req.trainee.id)) return res.json({ reply: null })
      const out = await sms.reply({ contact, messages, difficulty: b.difficulty, trainee: traineePerson(req) })
      res.json({ reply: out.reply || null })
    } catch (err) {
      if (err && err.status === 400) return res.status(400).json({ error: err.message })
      fail(res, err)
    }
  })

  router.get('/calls', async (req, res) => {
    try {
      const rows = await store.listCalls(owner(req))
      res.json({ calls: (rows || []).map(c => ({ ...callView(c), transcript: undefined })) })
    } catch (err) { fail(res, err) }
  })

  // One past call with its full review and transcript (Recent calls → open).
  router.get('/calls/:id', async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'call not found' })
    try {
      const call = await store.getCall(req.params.id)
      if (!call || !owns(req, call)) return res.status(404).json({ error: 'call not found' })
      res.json({ call: callView(call) })
    } catch (err) { fail(res, err) }
  })

  // ---- Who is training ----
  // In-memory daily text-reply budget for personal links (resets on restart,
  // which only ever loosens it).
  const textsByDay = new Map()
  function textBudget(id) {
    const day = new Date().toISOString().slice(0, 10)
    const k = `${day}:${id}`
    const n = (textsByDay.get(k) || 0) + 1
    if (textsByDay.size > 5000) textsByDay.clear()
    textsByDay.set(k, n)
    return n <= LINK_TEXTS_PER_DAY
  }

  // Who's using Training right now, and what this sign-in may do.
  router.get('/me', async (req, res) => {
    try {
      if (req.viaLink) return res.json({ via_link: true, trainee: traineeView(req.trainee), clubs: [], can_manage: false })
      const clubs = await store.clubsFor(req.staff)
      res.json({
        via_link: false, trainee: traineeView(req.trainee),
        signed_in: { id: req.staff.id, name: req.staff.display_name || [req.staff.first_name, req.staff.last_name].filter(Boolean).join(' ') },
        clubs: clubs.map(c => ({ club_number: c.club_number, name: c.name })), can_manage: isLead(req.staff),
      })
    } catch (err) { fail(res, err) }
  })

  const clubAllowed = async (req, clubNumber) => !req.viaLink && (await store.clubsFor(req.staff)).some(c => c.club_number === String(clubNumber))

  // The club's people to pick from: ABC's active employees, plus anyone
  // already training there (so a person who left ABC keeps their history).
  router.get('/people', async (req, res) => {
    try {
      const club = String(req.query.club || '')
      if (!(await clubAllowed(req, club))) return res.status(404).json({ error: 'Club not found' })
      const [emps, trainees] = await Promise.all([store.employees(club), store.listTrainees([club])])
      const byEmp = new Map(trainees.filter(t => t.abc_employee_id).map(t => [t.abc_employee_id, t]))
      // Managers also see who has a personal link, so they can make one from the picker.
      const lead = isLead(req.staff)
      const linkOf = (t) => (lead ? { has_link: !!(t && t.link_created_at) } : {})
      const people = (emps || []).filter(e => e.full_name).map(e => ({
        employee_id: e.employee_id, name: e.full_name, position: e.position || null,
        trainee_id: byEmp.get(e.employee_id)?.id || null, last_active_at: byEmp.get(e.employee_id)?.last_active_at || null,
        ...linkOf(byEmp.get(e.employee_id)),
      }))
      const listed = new Set(people.map(p => p.employee_id))
      for (const t of trainees) {
        if (!t.abc_employee_id || !listed.has(t.abc_employee_id)) people.push({ employee_id: t.abc_employee_id, name: t.name, position: null, trainee_id: t.id, last_active_at: t.last_active_at, not_in_abc: true, ...linkOf(t) })
      }
      people.sort((a, b) => a.name.localeCompare(b.name))
      res.json({ people })
    } catch (err) { fail(res, err) }
  })

  // Pick a person: returns their trainee record (made on first pick).
  router.post('/trainees', async (req, res) => {
    try {
      const b = req.body || {}
      const club = String(b.club_number || '')
      const empId = String(b.employee_id || '').slice(0, 80)
      if (!empId || !(await clubAllowed(req, club))) return res.status(404).json({ error: 'Person not found' })
      const emp = await store.employee(club, empId)
      if (!emp || !emp.full_name) return res.status(404).json({ error: 'Person not found' })
      const t = await store.traineeForEmployee(club, empId, emp.full_name)
      res.json({ trainee: traineeView(t) })
    } catch (err) { fail(res, err) }
  })

  // Team progress for managers: everyone who has trained at the club.
  router.get('/team', async (req, res) => {
    try {
      if (!isLead(req.staff)) return res.status(403).json({ error: 'Managers only' })
      const club = String(req.query.club || '')
      if (!(await clubAllowed(req, club))) return res.status(404).json({ error: 'Club not found' })
      const [trainees, missions] = await Promise.all([store.listTrainees([club]), store.listMissions()])
      const act = await store.teamActivity(trainees.map(t => t.id))
      const total = (missions || []).length
      const rows = trainees.map(t => {
        const mine = act.attempts.filter(a => a.trainee_id === t.id)
        const passed = new Set(mine.filter(a => a.passed).map(a => a.mission_key))
        const calls = act.calls.filter(c => c.trainee_id === t.id && c.status === 'graded' && c.grade)
        const scores = calls.map(c => Number(c.grade.overall_score) || 0)
        const last = [t.last_active_at, ...mine.map(a => a.submitted_at), ...calls.map(c => c.created_at)].filter(Boolean).sort().pop() || null
        return {
          ...traineeView(t),
          missions_passed: passed.size, missions_total: total, attempts: mine.length,
          calls: calls.length, avg_call: scores.length ? Math.round(scores.reduce((x, y) => x + y, 0) / scores.length) : null,
          best_call: scores.length ? Math.max(...scores) : null, last_active_at: last,
        }
      })
      rows.sort((a, b) => String(b.last_active_at || '').localeCompare(String(a.last_active_at || '')))
      res.json({ trainees: rows })
    } catch (err) { fail(res, err) }
  })

  // Personal link: make a new one (the old one stops working) or turn it off.
  // The secret is shown once; only its hash is kept.
  router.post('/trainees/:id/link', async (req, res) => {
    try {
      if (!isLead(req.staff)) return res.status(403).json({ error: 'Managers only' })
      if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Trainee not found' })
      const t = await store.getTrainee(req.params.id)
      if (!t || !(await clubAllowed(req, t.club_number))) return res.status(404).json({ error: 'Trainee not found' })
      if (req.body && req.body.off) {
        const off = await store.setTraineeLink(t.id, null, req.staff.id)
        return res.json({ trainee: traineeView(off), link: null })
      }
      const secret = newLinkSecret()
      const saved = await store.setTraineeLink(t.id, hashLink(secret), req.staff.id)
      res.json({ trainee: traineeView(saved), link: secret })
    } catch (err) { fail(res, err) }
  })

  // ---- Call scripts: the club's own GHL custom values ending in "Script" ----
  // scripts = { forClub(clubNumber) -> [{ name, script }] } or null.
  router.get('/scripts', async (req, res) => {
    try {
      let club = req.trainee ? req.trainee.club_number : String(req.query.club || '')
      if (!req.trainee && !club) club = ((await store.clubsFor(req.staff))[0] || {}).club_number || ''
      if (!scripts || !club) return res.json({ scripts: [] })
      res.json({ club_number: club, scripts: await scripts.forClub(club) })
    } catch (err) {
      console.error('[training] scripts:', err.message)
      res.json({ scripts: [] })
    }
  })

  return router
}

// Real wiring: staff login + the Training tile gate + Supabase store.
function defaultRouter() {
  const authenticate = require('../middleware/auth')
  const { requireTile } = require('../middleware/tile')
  const { store } = require('../services/training/store')
  const { voiceConfig, createElevenLabs } = require('../services/training/voice')
  const cfg = voiceConfig()
  const voice = cfg.enabled
    ? { client: createElevenLabs(cfg), grade: (args) => require('../services/university/grade').gradeTranscript(args) }
    : null
  const sms = require('../services/training/sms').defaultSmsResponder()
  const scripts = require('./callScript').trainingScripts
  return createTrainingRouter({ store, guards: [authenticate, requireTile('training')], voice, sms, scripts })
}

module.exports = { createTrainingRouter, defaultRouter }
