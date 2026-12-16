// /training/calls/config, fetched once per window: whether AI voice calls
// and AI text replies are switched on, plus the call types to pick from.
import { trainingApi } from '../trainingApi'

let pending = null
export function getCallsConfig() {
  if (!pending) pending = trainingApi.callsConfig().catch(() => { pending = null; return { enabled: false, sms_replies: false, call_types: [], objections: [] } })
  return pending
}
