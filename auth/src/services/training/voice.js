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

// Who the lead is as a person, on top of the situation and objection. Picked
// at random per call unless the trainee chooses one.
const PERSONALITIES = {
  chatty: 'You are friendly and talkative. You go off on small tangents about your day and warm up fast to someone who listens.',
  skeptical: 'You are guarded. You give short answers, ask "what\'s the catch?", and only open up once you trust the caller.',
  rushed: 'You are busy and between things (at work or driving). You want this quick and get impatient with long explanations.',
  price_first: 'You keep steering back to "how much is it?" and want a number before anything else.',
  nervous: 'You are a beginner and self-conscious about your fitness. You need reassurance that you will not be judged.',
  ex_athlete: 'You used to play sports and lift. You are confident, want serious training, and have no patience for a basic pitch.',
  parent: 'You are a busy parent. Kids are in the background and you get interrupted now and then ("hang on, sorry").',
  polite_maybe: 'You are pleasant and agree with everything ("yeah, that sounds good") but dodge actually committing to a time.',
  detail: 'You ask lots of specific questions: hours, equipment, classes, parking, childcare, how the trial works.',
}

// Voices in the workspace, so the leads don't all sound the same. Matched to
// the lead's first name where we can tell; otherwise a neutral voice.
const VOICES = {
  male: ['CwhRBWXzGAHq8TQ4Fs17', 'bIHbv24MWmeRgasZH58o', 'cjVigY5qzO86Huf0OWal', 'iP95p4xoKVk53GoZ742B', 'pwMBn0SsmN1220Aorv15', 'dTqqnmNMKYl0Y5SqbNOz'],
  female: ['cgSgspJ2msm6clMCkdW9', 'kdnRe2koJdOK4Ovxn2DI', 'uYXf8XasLslADfZ2MB4u', 'hGQkZQUA5RiOXIw7P9iO', 'lrfe24jkwfbITko9bwYN', 'bnTR7KqyVKMHBsS2Dt4z'],
  neutral: ['SAz9YHcvj6GT2YYXdXww'],
}
const MALE = new Set('marcus tyler luis devin caleb owen eli trevor mateo isaac andre ruben wyatt felix dominic gavin ivan miles omar tobias victor xavier zane brandon derek finn hector jace logan nolan preston vince aaron colin ethan garrett jonah landon nathan alex chris mike david james john michael ryan kevin jason matt'.split(' '))
const FEMALE = new Set('priya megan hannah kayla rosa nina brianna sofia alyssa grace chloe lena tessa jada amara camila elena harper jasmine lauren natalie paige sienna uma willa yara abby cora emma gemma iris kendra maya olivia rachel tara whitney bella daisy fiona hailey keira mia piper sarah jessica ashley emily amanda lisa maria'.split(' '))
function genderOf(first) {
  const n = String(first || '').toLowerCase()
  return MALE.has(n) ? 'male' : FEMALE.has(n) ? 'female' : 'neutral'
}
function voiceFor(first, rand = Math.random) {
  const pool = VOICES[genderOf(first)]
  return pool[Math.floor(rand() * pool.length) % pool.length]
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
function personaFor({ contact = {}, callType, difficulty, objection, personality, trainee = {} }, rand = Math.random) {
  const ct = CALL_TYPES[callType] ? callType : defaultCallType(contact)
  const d = DIFFICULTIES.includes(difficulty) ? difficulty : 'medium'
  const keys = Object.keys(OBJECTIONS)
  const ob = OBJECTIONS[objection] ? objection : keys[Math.floor(rand() * keys.length) % keys.length]
  const first = clean(contact.first_name, 40) || 'Alex'
  const pkeys = Object.keys(PERSONALITIES)
  const pk = PERSONALITIES[personality] ? personality : pkeys[Math.floor(rand() * pkeys.length) % pkeys.length]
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
    // The agent prompt only has {{situation}}, so the personality rides along in it.
    situation: `${getCallType(ct).situation(d)} ${PERSONALITIES[pk]}`,
    personality_key: pk,
    voice_id: voiceFor(first, rand),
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

module.exports = { OBJECTIONS, PERSONALITIES, VOICES, genderOf, voiceFor, DIFFICULTIES, voiceConfig, defaultCallType, personaFor, transcriptText, createElevenLabs }
