// Voice requests for Projects: an iPhone Shortcut dictates a sentence and
// POSTs the text here; Claude turns it into tasks, which are created through
// the same createTask as the portal and the Google Chat app.
//
// Pure helpers (keys, prompt, validation) are exported for tests; only
// extractTasks talks to the Claude API.

const crypto = require('crypto')
const { isUuid } = require('./taskModel')

const MODEL = 'claude-haiku-5-5'
const TZ = 'America/Los_Angeles'
const MAX_TEXT = 2000
const MAX_TASKS = 10
const PRIORITIES = ['urgent', 'high', 'medium', 'low']

// PROJECTS_VOICE_KEYS="person@wcstrength.com=longRandomKey,other@...=key2"
// Returns [{ email, hash }]; keys shorter than 24 characters are ignored so a
// guessable key can never work.
function parseVoiceKeys(raw) {
  const out = []
  for (const part of String(raw || '').split(',')) {
    const i = part.indexOf('=')
    if (i < 1) continue
    const email = part.slice(0, i).trim().toLowerCase()
    const key = part.slice(i + 1).trim()
    if (!email.includes('@') || key.length < 24) continue
    out.push({ email, hash: sha256(key) })
  }
  return out
}

const sha256 = s => crypto.createHash('sha256').update(String(s)).digest()

// The email whose key matches, or null. Compares hashes in constant time and
// checks every entry, so timing says nothing about which key was close.
function emailForKey(key, entries) {
  if (!key) return null
  const h = sha256(key)
  let found = null
  for (const e of entries) {
    if (crypto.timingSafeEqual(h, e.hash) && !found) found = e.email
  }
  return found
}

function bearer(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '')
  return m ? m[1].trim() : null
}

// Why a request's key is refused, in words the Shortcut can show, or null if
// it matches. Says which side is wrong (server setting, missing header, or a
// different key) without revealing anything about the configured keys.
function keyProblem(req, rawKeys) {
  const entries = parseVoiceKeys(rawKeys)
  if (!entries.length) {
    return String(rawKeys || '').trim()
      ? 'The server setting PROJECTS_VOICE_KEYS is not in the right form. It must be your email, an equals sign, then a key of at least 24 characters, like you@wcstrength.com=yourkey.'
      : 'Voice keys are not set up on the server yet. Add PROJECTS_VOICE_KEYS in Render and redeploy.'
  }
  const header = req.get('authorization')
  if (!header) return 'No key was sent. In the Shortcut, add a header named Authorization with the value Bearer, a space, then your key.'
  const key = bearer(req)
  if (!key) return 'The Authorization header must start with the word Bearer, then a space, then your key.'
  if (!emailForKey(key, entries)) {
    return `That key does not match the one on the server. The Shortcut sent a key ${key.length} characters long. Copy and paste it again instead of typing it.`
  }
  return null
}

// Today's date and weekday at the clubs, so "Friday" resolves correctly.
function todayParts(now = new Date()) {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long' }).format(now)
  return { date, weekday }
}

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          priority: { type: 'string', enum: PRIORITIES },
          due_date: { type: 'string' },
          category_id: { type: 'string' },
          assignee_ids: { type: 'array', items: { type: 'string' } },
        },
        required: ['title', 'description', 'priority', 'due_date', 'category_id', 'assignee_ids'],
        additionalProperties: false,
      },
    },
    note: { type: 'string' },
  },
  required: ['tasks', 'note'],
  additionalProperties: false,
}

function systemPrompt({ members, categories, actor, today }) {
  const people = members.map(m => `- ${m.name} (${m.email}) id=${m.id}`).join('\n') || '- (none)'
  const cats = categories.map(c => `- ${c.name} id=${c.id}`).join('\n') || '- (none)'
  return [
    'You turn a dictated request into tasks for a gym company\'s team task tracker ("Projects").',
    'The text is speech-to-text, so expect missing punctuation and misheard names; match names to the closest person below.',
    '',
    `Today is ${today.weekday}, ${today.date} (Pacific time). The speaker is ${actor.name}.`,
    '',
    'People who can be assigned:',
    people,
    '',
    'Categories:',
    cats,
    '',
    'Rules:',
    '- One task per distinct thing to do. Ignore wake words and filler such as "hey Claude".',
    '- title: short and action-first, like "Fix front desk printer". Under 80 characters.',
    '- description: any extra detail from the request, or "" if there is none.',
    '- assignee_ids: ids from the list only. If the speaker says "me" or "I", use the speaker\'s id. If no one is named, [].',
    '- category_id: an id from the list when one clearly fits, otherwise "".',
    '- due_date: YYYY-MM-DD when a date or day is said ("Friday" means the next Friday on or after today), otherwise "".',
    '- priority: "urgent" or "high" only when the speaker signals it (ASAP, urgent, important); otherwise "medium".',
    '- If the request is not asking for any task, return no tasks and say why in note. Otherwise note is "".',
  ].join('\n')
}

// Keep only what createTask accepts and what exists: ids must be current
// members / categories, dates must be real dates. Returns task bodies.
function toTaskBodies(parsed, { members, categories }) {
  const memberIds = new Set(members.map(m => m.id))
  const categoryIds = new Set(categories.map(c => c.id))
  const list = Array.isArray(parsed?.tasks) ? parsed.tasks : []
  const out = []
  for (const t of list.slice(0, MAX_TASKS)) {
    const title = String(t?.title || '').trim().slice(0, 300)
    if (!title) continue
    const due = /^\d{4}-\d{2}-\d{2}$/.test(String(t.due_date || '')) && !Number.isNaN(Date.parse(t.due_date)) ? t.due_date : null
    out.push({
      title,
      description: String(t.description || '').trim() || null,
      priority: PRIORITIES.includes(t.priority) ? t.priority : 'medium',
      due_date: due,
      category_id: isUuid(t.category_id) && categoryIds.has(t.category_id) ? t.category_id : null,
      assignee_ids: [...new Set((Array.isArray(t.assignee_ids) ? t.assignee_ids : []).filter(id => memberIds.has(id)))],
    })
  }
  return out
}

// What the Shortcut speaks or shows afterwards.
function summarize(created, { members }) {
  if (!created.length) return null
  const names = new Map(members.map(m => [m.id, m.name.split(' ')[0]]))
  const parts = created.map(t => {
    const who = (t.assignees || []).map(a => names.get(a.staff_id)).filter(Boolean)
    return who.length ? `${t.title} (${who.join(', ')})` : t.title
  })
  return `Added ${created.length} task${created.length === 1 ? '' : 's'}: ${parts.join('; ')}.`
}

let defaultClient
function claudeClient() {
  if (defaultClient !== undefined) return defaultClient
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return (defaultClient = null)
  const sdk = require('@anthropic-ai/sdk')
  const Anthropic = sdk.default || sdk.Anthropic || sdk
  return (defaultClient = new Anthropic({ apiKey, timeout: 60 * 1000 }))
}

// Ask Claude for the tasks in `text`. Returns { tasks, note } (unvalidated).
async function extractTasks(text, ctx, client = claudeClient()) {
  if (!client) throw Object.assign(new Error('Claude is not set up on the server (ANTHROPIC_API_KEY missing).'), { status: 503 })
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: systemPrompt(ctx),
    output_config: { effort: 'low', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
    messages: [{ role: 'user', content: text }],
  })
  if (message.stop_reason === 'refusal') return { tasks: [], note: "Claude declined that request." }
  if (message.stop_reason === 'max_tokens') throw new Error('Claude ran out of room; try a shorter request.')
  const block = (message.content || []).find(b => b.type === 'text')
  try {
    return JSON.parse(block?.text || '')
  } catch {
    throw new Error("Couldn't read Claude's answer.")
  }
}

module.exports = {
  MODEL, MAX_TEXT, parseVoiceKeys, emailForKey, keyProblem, bearer, todayParts, systemPrompt,
  toTaskBodies, summarize, extractTasks, OUTPUT_SCHEMA,
}
