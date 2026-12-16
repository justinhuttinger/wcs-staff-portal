// POST /projects-voice — create Projects tasks from a dictated sentence.
// Called by an iPhone Shortcut (Dictate Text -> Get Contents of URL), not the
// portal, so it authenticates with a personal key instead of a login:
//
//   Authorization: Bearer <key>
//   Content-Type: application/json
//   { "text": "have Mike fix the front desk printer by Friday" }
//
// Answers 200 { message, tasks } with message ready to be spoken. Errors are
// JSON { message } too, so the Shortcut can always show `message`.
//
// Env:
//   PROJECTS_VOICE_KEYS  comma-separated email=key pairs, one per person, e.g.
//                        "justin@wcstrength.com=<48 random chars>". The email
//                        must match an active staff account that is a
//                        Projects member. Keys under 24 chars are ignored.
//   ANTHROPIC_API_KEY    already used by Day One.
//
// Nothing is stored except the tasks themselves; the dictated text is not
// logged.

const { Router } = require('express')
const rateLimit = require('express-rate-limit')
const { supabaseAdmin } = require('../services/supabase')
const { isProjectsMember } = require('../services/projects/members')
const { memberList, categoryList, createTask } = require('../services/projects/store')
const voice = require('../services/projects/voice')

const router = Router()

router.use(rateLimit({
  windowMs: 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ message: 'Too many requests. Wait a minute and try again.' }),
}))

const fail = (res, status, message) => res.status(status).json({ message })

async function activeStaff(email) {
  const pattern = email.replace(/[\\%_]/g, c => `\\${c}`)
  const { data, error } = await supabaseAdmin.from('staff')
    .select('id, email, display_name, first_name, last_name, is_active').ilike('email', pattern).limit(5)
  if (error) throw error
  const rows = (data || []).filter(s => s.is_active !== false && String(s.email).toLowerCase() === email)
  return rows.length === 1 ? rows[0] : null
}

router.post('/', async (req, res) => {
  try {
    const problem = voice.keyProblem(req, process.env.PROJECTS_VOICE_KEYS)
    if (problem) return fail(res, 401, problem)
    const email = voice.emailForKey(voice.bearer(req), voice.parseVoiceKeys(process.env.PROJECTS_VOICE_KEYS))

    const staff = await activeStaff(email)
    if (!staff) return fail(res, 403, `No active portal account for ${email}.`)
    if (!(await isProjectsMember(staff.id))) return fail(res, 403, "You don't have Projects yet. Ask an admin to add you in Admin > Projects.")

    const text = String(req.body?.text || '').trim()
    if (!text) return fail(res, 400, "I didn't hear anything. Try again.")
    if (text.length > voice.MAX_TEXT) return fail(res, 400, 'That was too long. Try a shorter request.')

    const [members, categories] = await Promise.all([memberList(), categoryList()])
    const actor = members.find(m => m.id === staff.id) || { id: staff.id, name: staff.display_name || staff.email, email: staff.email }
    const ctx = { members, categories, actor, today: voice.todayParts() }

    const parsed = await voice.extractTasks(text, ctx)
    const bodies = voice.toTaskBodies(parsed, ctx)
    if (!bodies.length) {
      return res.json({ message: parsed?.note ? `No tasks added. ${parsed.note}` : 'No tasks added. I could not find a task in that.', tasks: [] })
    }

    const created = []
    for (const body of bodies) created.push(await createTask(body, staff))
    console.log('[projects-voice] created', created.length, 'task(s) for', staff.id)
    res.json({ message: voice.summarize(created, ctx), tasks: created.map(t => ({ id: t.id, title: t.title })) })
  } catch (e) {
    console.error('[projects-voice] failed:', e.message)
    const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500
    fail(res, status, status === 500 ? 'Something went wrong adding that. Try again in a moment.' : e.message)
  }
})

module.exports = router
