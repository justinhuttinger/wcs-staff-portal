import { api } from '../../lib/api'

const json = (method, body) => ({ method, body: JSON.stringify(body || {}) })

// Who is training. Signed in: the trainee picked when Training opened goes on
// every request as ?trainee=. Personal link: the link's secret goes in the
// X-Training-Link header and stands in for the portal sign-in.
const ctx = { traineeId: null, link: null }
export function setTrainingContext({ traineeId = null, link = null } = {}) {
  ctx.traineeId = traineeId || null
  ctx.link = link || null
}
export const trainingContext = () => ({ ...ctx })

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

// Personal link: a plain fetch with no portal sign-in, so a dead link can
// never sign out a portal session that happens to be open in this browser.
async function linkFetch(path, options) {
  let res
  try {
    res = await fetch(API_URL + path, { ...options, headers: { 'Content-Type': 'application/json', 'X-Training-Link': ctx.link } })
  } catch { throw new Error('Could not reach the server. Check the connection and try again.') }
  let data = {}
  try { data = await res.json() } catch { /* not JSON */ }
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed')
    Object.assign(err, data, { message: data.error || 'Request failed', httpStatus: res.status })
    throw err
  }
  return data
}

function call(path, options = {}) {
  let p = `/training${path}`
  if (ctx.link) return linkFetch(p, options)
  if (ctx.traineeId) p += `${p.includes('?') ? '&' : '?'}trainee=${encodeURIComponent(ctx.traineeId)}`
  return api(p, options)
}

// /training: practice missions (auth/src/routes/trainingSim.js).
export const trainingApi = {
  missions: () => call('/missions'),
  start: (key) => call(`/missions/${encodeURIComponent(key)}/attempts`, json('POST')),
  submit: (id, finalState, actionLog) => call(`/attempts/${encodeURIComponent(id)}/submit`, json('POST', { final_state: finalState, action_log: actionLog })),
  sandbox: (system) => call(`/sandbox/${encodeURIComponent(system)}`),
  // Practice sales calls with an AI voice lead (ElevenLabs).
  callsConfig: () => call('/calls/config'),
  calls: () => call('/calls'),
  getCall: (id) => call(`/calls/${encodeURIComponent(id)}`),
  startCall: (body) => call('/calls/start', json('POST', body)),
  smsReply: (body) => call('/sms/reply', json('POST', body)),
  finishCall: (id, conversationId) => call(`/calls/${encodeURIComponent(id)}/finish`, json('POST', { conversation_id: conversationId })),
  history: (missionKey) => call(`/attempts${missionKey ? `?mission=${encodeURIComponent(missionKey)}` : ''}`),
  scripts: () => call('/scripts'),
  // Who is training (migration 303).
  me: () => call('/me'),
  people: (club) => call(`/people?club=${encodeURIComponent(club)}`),
  pickTrainee: (club, employeeId) => call('/trainees', json('POST', { club_number: club, employee_id: employeeId })),
  team: (club) => call(`/team?club=${encodeURIComponent(club)}`),
  makeLink: (id) => call(`/trainees/${encodeURIComponent(id)}/link`, json('POST')),
  linkOff: (id) => call(`/trainees/${encodeURIComponent(id)}/link`, json('POST', { off: true })),
}
