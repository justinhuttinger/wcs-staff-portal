import { api } from '../../lib/api'

const json = (method, body) => ({ method, body: JSON.stringify(body || {}) })

// /training: practice missions (auth/src/routes/trainingSim.js).
export const trainingApi = {
  missions: () => api('/training/missions'),
  start: (key) => api(`/training/missions/${encodeURIComponent(key)}/attempts`, json('POST')),
  submit: (id, finalState, actionLog) => api(`/training/attempts/${encodeURIComponent(id)}/submit`, json('POST', { final_state: finalState, action_log: actionLog })),
  sandbox: (system) => api(`/training/sandbox/${encodeURIComponent(system)}`),
  history: (missionKey) => api(`/training/attempts${missionKey ? `?mission=${encodeURIComponent(missionKey)}` : ''}`),
}
