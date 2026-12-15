// The portal's "Apps" — external services that open in a new tab.
//
// This lives in one place because two things now need the same answer: the
// Apps board in ToolGrid, and the Press nav's pinned-tab picker. When they
// disagreed, a pinned app could point somewhere the board never would.

import allTools from '../config/tools.json'
import { abcTileUrl } from './abcLocationResolve'

// Which built-in tool IDs are Apps rather than in-portal Tools.
export const APP_IDS = ['grow', 'abc', 'paychex', 'gmail']

/**
 * ABC is not a plain link: see abcTileUrl in ./abcLocationResolve. Everything
 * else is its URL.
 */
export function resolveAppUrl(tool, opts = {}) {
  if (tool.id !== 'abc') return tool.url
  return abcTileUrl(opts)
}

/**
 * The app list for one club, URLs already resolved.
 * Milwaukie is the exception: it runs Zoho rather than Gmail.
 */
export function appsForLocation({ location, abcUrl, abcLocation } = {}) {
  const isMilwaukie = (location || '').toLowerCase() === 'milwaukie'
  return allTools
    .filter(t => APP_IDS.includes(t.id))
    .map(t => (isMilwaukie && t.id === 'gmail'
      ? { ...t, label: 'Zoho Mail', description: 'Email', icon: 'zohomail', url: 'https://www.zoho.com/mail/login.html' }
      : t))
    // ABC can point at a different club than the portal's own (the person's
    // chosen ABC location in a browser; see lib/abcLocationResolve.js).
    .map(t => ({ ...t, url: resolveAppUrl(t, { abcUrl, location: abcLocation || location }) }))
}
