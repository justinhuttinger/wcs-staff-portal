// Portal instances. "ops" is the portal everyone uses; "marketing" is a
// separate shell with only the marketing tools. Owner-only for now: the same
// list as the Hub (FOLLOW_UPS_EMAILS), and /marketing-hub enforces it again.
import { canUseHub } from './followUps'

export const INSTANCES = [
  { key: 'ops', label: 'Operations', desc: 'The staff portal' },
  { key: 'marketing', label: 'Marketing', desc: 'Ads, budget, calendar, copy' },
]

const KEY = 'wcs-instance'

export function canUseMarketingInstance(staff) {
  return canUseHub(staff)
}

export function availableInstances(staff) {
  return INSTANCES.filter(i => i.key === 'ops' || (i.key === 'marketing' && canUseMarketingInstance(staff)))
}

export function readInstance() {
  try { return localStorage.getItem(KEY) || 'ops' } catch { return 'ops' }
}

export function saveInstance(key) {
  try { localStorage.setItem(KEY, key) } catch { /* private mode */ }
}
