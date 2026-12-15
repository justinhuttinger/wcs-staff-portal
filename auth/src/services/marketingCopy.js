// Claude copy generator for the Marketing instance. The brand voice is the
// system prompt (cached, so repeat generations in one voice are cheap); the
// brief is the user message; structured output guarantees the JSON shape.
'use strict'
const Anthropic = require('@anthropic-ai/sdk').default
  || require('@anthropic-ai/sdk').Anthropic
  || require('@anthropic-ai/sdk')
const h = require('../lib/marketingHub')

const MODEL = process.env.MARKETING_COPY_MODEL || 'claude-opus-5-5'

const apiKey = process.env.ANTHROPIC_API_KEY
const client = apiKey ? new Anthropic({ apiKey, maxRetries: 3, timeout: 5 * 60 * 1000 }) : null

function aiReady() { return !!client }

async function generateCopy({ voice, format, brief, variations }) {
  if (!client) {
    const e = new Error('Copy generator needs ANTHROPIC_API_KEY on the API service'); e.status = 412; throw e
  }
  let message
  try {
    message = await client.beta.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: h.outputSchema(format) } },
      system: [{ type: 'text', text: h.voiceSystemPrompt(voice), cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: h.briefPrompt(format, brief, variations) }],
    }).finalMessage()
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) { const e = new Error('Claude is busy, try again in a minute'); e.status = 429; throw e }
    if (err instanceof Anthropic.APIError) { const e = new Error('Claude: ' + err.message); e.status = 502; throw e }
    throw err
  }
  if (message.stop_reason === 'refusal') {
    const e = new Error('Claude declined this brief. Try rewording it.'); e.status = 422; throw e
  }
  if (message.stop_reason === 'max_tokens') {
    const e = new Error('The copy ran too long. Ask for fewer variations.'); e.status = 422; throw e
  }
  const text = message.content.filter(b => b.type === 'text').map(b => b.text).join('')
  let parsed
  try { parsed = JSON.parse(text) } catch {
    const e = new Error('Claude returned copy that could not be read. Try again.'); e.status = 502; throw e
  }
  if (!Array.isArray(parsed?.variations)) { const e = new Error('No copy came back. Try again.'); e.status = 502; throw e }
  return { variations: parsed.variations, model: message.model }
}

module.exports = { generateCopy, aiReady, MODEL }
