// Practice GHL: AI text replies. When a trainee texts a practice contact in
// free play, the contact answers like a real lead would. Same persona inputs
// as the voice calls (voice.js personaFor), so a lead "remembers" who they are
// across texts and calls. Practice only: nothing is sent to a phone.
const { OBJECTIONS, PERSONALITIES, personaFor } = require('./voice')

const MAX_TURNS = 30
const MAX_CHARS = 600
const NO_REPLY = '[no reply]'

// Same contact -> same objection every time, so the thread stays consistent.
const hash = (s) => { let h = 0; for (const ch of String(s || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h }
function objectionFor(contactId) {
  const keys = Object.keys(OBJECTIONS)
  return keys[hash(contactId) % keys.length]
}
function personalityFor(contactId) {
  const keys = Object.keys(PERSONALITIES)
  return keys[hash(`p:${contactId}`) % keys.length]
}

// [{dir:'in'|'out', body}] -> plain transcript the model reads. Trimmed to
// the most recent turns; anything that isn't a message is dropped.
function threadText(messages, leadName) {
  return (Array.isArray(messages) ? messages : [])
    .filter(m => m && (m.dir === 'in' || m.dir === 'out') && typeof m.body === 'string' && m.body.trim())
    .slice(-MAX_TURNS)
    .map(m => `${m.dir === 'in' ? leadName.toUpperCase() : 'GYM'}: ${m.body.trim().slice(0, MAX_CHARS)}`)
    .join('\n')
}

function systemPrompt(p) {
  return `You are ${p.lead_full_name}, texting with a staff member at ${p.club_name}, a gym. This is a staff training exercise: the staff member is practicing how to text leads, and you play the lead realistically.

Who you are: ${p.situation}
How you heard about the gym: ${p.lead_source}.
What holds you back: ${p.primary_objection}. Don't volunteer it up front; it comes out when they ask good questions or push for a commitment.
How easy you are to win over: ${p.difficulty_note}

How to text:
- Write like a normal person on their phone: short, casual, usually 1 or 2 sentences. Lowercase and the odd typo are fine. No emojis unless they use them first.
- Answer what they actually asked. If they ask a good question, give a real answer. If they're pushy, vague or robotic, get shorter and cooler.
- If they suggest a specific day and time that works and they've handled your hesitation, you can agree to come in.
- Never say you are an AI or that this is training. Never write the gym's side of the conversation.
- If a real person would just not answer this text (a pushy follow-up after you went quiet, a generic blast), reply with exactly ${NO_REPLY}

Reply with only the text message you would send.`
}

function createSmsResponder({ client, model = 'claude-opus-5-5' }) {
  return {
    async reply({ contact = {}, messages = [], difficulty, trainee }) {
      if (!client) throw Object.assign(new Error('AI replies are not set up yet'), { status: 503 })
      const persona = personaFor({ contact, difficulty, objection: objectionFor(contact.id), personality: personalityFor(contact.id), trainee })
      const thread = threadText(messages, persona.lead_name)
      if (!thread) throw Object.assign(new Error('nothing to reply to'), { status: 400 })
      const resp = await client.beta.messages.create({
        model,
        max_tokens: 2048,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system: systemPrompt(persona),
        messages: [{ role: 'user', content: `The text thread so far (oldest first):\n\n${thread}\n\nWrite ${persona.lead_name}'s next text.` }],
      })
      if (resp.stop_reason === 'refusal') return { reply: null }
      const text = (resp.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim()
      const clean = text.replace(/^["']|["']$/g, '').replace(new RegExp(`^${persona.lead_name}:\\s*`, 'i'), '').trim()
      if (!clean || clean.includes(NO_REPLY)) return { reply: null }
      return { reply: clean.slice(0, MAX_CHARS) }
    },
  }
}

function defaultSmsResponder(env = process.env) {
  const apiKey = env.MASTERMIND_ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY
  if (!apiKey) return null
  const sdk = require('@anthropic-ai/sdk')
  const Anthropic = sdk.default || sdk.Anthropic || sdk
  return createSmsResponder({ client: new Anthropic({ apiKey }), model: env.TRAINING_SMS_MODEL || 'claude-opus-5-5' })
}

module.exports = { createSmsResponder, defaultSmsResponder, objectionFor, personalityFor, threadText, NO_REPLY }
