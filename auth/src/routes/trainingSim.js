// auth/src/routes/trainingSim.js
// Training tile API: practice missions in look-alike CRM / front desk screens.
// Spec: docs/superpowers/specs/2026-12-10-training-simulator-design.md
//
// Flow: start an attempt -> server builds a fresh fake world and stores it ->
// the browser runs the practice screen locally -> submit posts the final state
// and action log -> graded here by services/training/checks.js against the
// STORED world. Mission checks never leave the server.
//
// Practice only: nothing here talks to GHL, ABC or Retell.
const { Router } = require('express')
const { buildWorld, renderText } = require('../services/training/world')
const { SANDBOXES } = require('../services/training/sandbox')
const { gradeAttempt } = require('../services/training/checks')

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

function createTrainingRouter({ store, guards = [] }) {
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

  return router
}

// Real wiring: staff login + the Training tile gate + Supabase store.
function defaultRouter() {
  const authenticate = require('../middleware/auth')
  const { requireTile } = require('../middleware/tile')
  const { store } = require('../services/training/store')
  return createTrainingRouter({ store, guards: [authenticate, requireTile('training')] })
}

module.exports = { createTrainingRouter, defaultRouter }
