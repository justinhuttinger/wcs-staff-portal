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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BODY_ITEMS = 2000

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

function createTrainingRouter({ store, guards = [], voice = null, sms = null }) {
  const router = Router()
  for (const g of guards) router.use(g)

  const fail = (res, err) => {
    console.error('[training]', err.message)
    res.status(500).json({ error: 'training request failed' })
  }

  router.get('/missions', async (req, res) => {
    try {
      const [missions, best] = await Promise.all([store.listMissions(), store.bestByMission(req.staff.id)])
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
      const row = await store.createAttempt({ staff_id: req.staff.id, mission_key: mission.key, world })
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
      if (!attempt || attempt.staff_id !== req.staff.id) return res.status(404).json({ error: 'Attempt not found' })
      if (attempt.status !== 'open') return res.status(409).json({ error: 'Already submitted' })
      const mission = await store.getMission(attempt.mission_key)
      if (!mission) return res.status(404).json({ error: 'Mission not found' })

      const finalState = req.body && typeof req.body.final_state === 'object' ? req.body.final_state : null
      const actionLog = Array.isArray(req.body?.action_log) ? req.body.action_log.slice(0, MAX_BODY_ITEMS) : []
      const graded = gradeAttempt(mission.config || {}, attempt.world, finalState, actionLog)

      const saved = await store.gradeAttemptIfOpen(attempt.id, req.staff.id, {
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
      const rows = await store.listAttempts(req.staff.id, key)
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
        callType: b.call_type || defaultCallType(contact), difficulty: b.difficulty, objection: b.objection, personality: b.personality, trainee: req.staff,
      })
      const signedUrl = await voice.client.signedUrl()
      const row = await store.createCall({ staff_id: req.staff.id, call_type: persona.call_type, difficulty: persona.difficulty, persona, status: 'started' })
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
      if (!call || call.staff_id !== req.staff.id) return res.status(404).json({ error: 'call not found' })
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
      const out = await sms.reply({ contact, messages, difficulty: b.difficulty, trainee: req.staff })
      res.json({ reply: out.reply || null })
    } catch (err) {
      if (err && err.status === 400) return res.status(400).json({ error: err.message })
      fail(res, err)
    }
  })

  router.get('/calls', async (req, res) => {
    try {
      const rows = await store.listCalls(req.staff.id)
      res.json({ calls: (rows || []).map(c => ({ ...callView(c), transcript: undefined })) })
    } catch (err) { fail(res, err) }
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
  return createTrainingRouter({ store, guards: [authenticate, requireTile('training')], voice, sms })
}

module.exports = { createTrainingRouter, defaultRouter }
