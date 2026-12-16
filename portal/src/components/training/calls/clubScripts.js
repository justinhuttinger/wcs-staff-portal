// The club's call scripts, fetched once per window.
import { trainingApi } from '../trainingApi'

let pending = null
export function getScripts() {
  if (!pending) pending = trainingApi.scripts().then(r => r.scripts || []).catch(() => { pending = null; return [] })
  return pending
}
