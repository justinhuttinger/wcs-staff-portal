// auth/src/services/training/voice.js
// Practice sales calls for the Training tile: the trainee talks, in the
// browser, to an ElevenLabs voice agent playing a lead from the practice GHL.
//
// One ElevenLabs agent plays every lead. Its prompt reads dynamic variables
// ({{lead_name}}, {{situation}}, ...) that personaFor() builds here from the
// practice contact and the call type / difficulty the trainee picked. Call
// types and the grader are the WCS University ones, so a practice call is
// graded on the same rubric as a University roleplay.
//
// The API key never reaches the browser: the server asks ElevenLabs for a
// short-lived signed URL, and afterwards reads the transcript back by
// conversation id. Practice only: no GHL write-back, no milestones, no phone.
const { CALL_TYPES, getCallType, diffNote } = require('../university/callTypes')

const API = 'https://api.elevenlabs.io'
const DIFFICULTIES = ['easy', 'medium', 'hard']

// The pushback the lead leans on. 'random' (the default) picks one.
const OBJECTIONS = {
  cost: 'the price; you think it costs too much',
  time: 'time; your schedule is packed with work and kids',
  spouse: 'you need to talk it over with your partner first',
  intimidated: 'you feel out of shape and a little intimidated by gyms',
  shopping: 'you are comparing a couple of other gyms nearby',
  past_gym: 'you joined a gym before and never went, so you doubt you will stick with it',
  contract: 'you do not want to be locked into a contract',
}

function voiceConfig(env = process.env) {
  const apiKey = env.ELEVENLABS_API_KEY || ''
  const agentId = env.ELEVENLABS_TRAINING_AGENT_ID || ''
  return { apiKey, agentId, enabled: !!(apiKey && agentId) }
}

// Best guess at the situation from the practice contact's tags; the trainee
// can change it before dialling.
function defaultCallType(contact) {
  const tags = (contact && Array.isArray(contact.tags) ? contact.tags : []).map(t => String(t).toLowerCase())
  const has = (re) => tags.some(t => re.test(t))
  if (has(/expired|lapsed|no.?show/)) return 'expired_trial'
  if (has(/trial|day one|day 1/)) return 'mid_trial'
  if (has(/new member|member/)) return 'new_member'
  return 'cold_lead'
}

const clean = (v, max = 80) => String(v == null ? '' : v).replace(/[{}\n\r]/g, ' ').trim().slice(0, max)

// Dynamic variables for the ElevenLabs agent. Everything here is invented
// practice data or the trainee's own first name.
function personaFor({ contact = {}, callType, difficulty, objection, trainee = {} }, rand = Math.random) {
  const ct = CALL_TYPES[callType] ? callType : defaultCallType(contact)
  const d = DIFFICULTIES.includes(difficulty) ? difficulty : 'medium'
  const keys = Object.keys(OBJECTIONS)
  const ob = OBJECTIONS[objection] ? objection : keys[Math.floor(rand() * keys.length) % keys.length]
  const first = clean(contact.first_name, 40) || 'Alex'
  return {
    call_type: ct,
    call_type_label: getCallType(ct).label,
    difficulty: d,
    difficulty_note: diffNote(d),
    objection_key: ob,
    primary_objection: OBJECTIONS[ob],
    lead_name: first,
    lead_full_name: clean(`${first} ${clean(contact.last_name, 40)}`),
    lead_source: clean(contact.source, 60) || 'a website form',
    situation: getCallType(ct).situation(d),
    trainee_name: clean(trainee.first_name, 40) || 'the coach',
    club_name: 'West Coast Strength',
  }
}

// ElevenLabs transcript turns -> "REP: ... / PROSPECT: ..." for the grader.
// The agent is the prospect; the user is the trainee.
function transcriptText(turns) {
  return (Array.isArray(turns) ? turns : [])
    .filter(t => t && typeof t.message === 'string' && t.message.trim())
    .map(t => `${t.role === 'agent' ? 'PROSPECT' : 'REP'}: ${t.message.trim()}`)
    .join('\n')
}

function createElevenLabs({ apiKey, agentId, fetchImpl = fetch }) {
  const get = async (path) => {
    const res = await fetchImpl(API + path, { headers: { 'xi-api-key': apiKey } })
    if (!res.ok) throw new Error(`ElevenLabs ${res.status} on ${path.split('?')[0]}`)
    return res.json()
  }
  return {
    agentId,
    async signedUrl() {
      const r = await get(`/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`)
      if (!r || !r.signed_url) throw new Error('ElevenLabs returned no signed url')
      return r.signed_url
    },
    // { status, agent_id, transcript: [{ role, message, time_in_call_secs }], metadata: { call_duration_secs } }
    async conversation(id) {
      return get(`/v1/convai/conversations/${encodeURIComponent(id)}`)
    },
  }
}

module.exports = { OBJECTIONS, DIFFICULTIES, voiceConfig, defaultCallType, personaFor, transcriptText, createElevenLabs }
