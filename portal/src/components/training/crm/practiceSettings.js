// The trainee's practice settings for AI leads (calls and texts), kept in
// this browser only. Difficulty and objection apply to the next call; texts
// use the difficulty.
const KEY = 'wcs-training-ai-lead'
export const DEFAULTS = { call_type: 'auto', difficulty: 'medium', objection: 'random', personality: 'random' }

export function loadSettings(storage = globalThis.localStorage) {
  try { return { ...DEFAULTS, ...JSON.parse(storage?.getItem(KEY) || '{}') } } catch { return { ...DEFAULTS } }
}

export function saveSettings(next, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(next)) } catch { /* private mode: keep in memory only */ }
  return next
}
