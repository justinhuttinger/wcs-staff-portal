// Adds someone to a Google Group through the Workspace Admin SDK, acting as a
// Workspace admin through the portal's domain-wide-delegation service account
// (services/googleDelegated.js). Used by the staff app download page to let an
// Android user into the Play closed-testing track without them ever seeing
// the group.
//
// One-time Google setup (Admin console):
//   Security > API controls > Domain-wide delegation: add the scope below to
//   the portal's existing service account client ID.
//   Groups for Business > Sharing settings: allow external members, so
//   personal Gmail addresses can be added.

const { getDelegatedAccessToken, isConfigured } = require('./googleDelegated')
const { explainGroupError } = require('./staffAppHelpers')

const SCOPE = 'https://www.googleapis.com/auth/admin.directory.group.member'
const API = 'https://admin.googleapis.com/admin/directory/v1/groups/'

// Returns { ok: true } (also when already a member) or
// { ok: false, reason, message }. Never throws for Google's answers.
async function addGroupMember({ groupEmail, adminEmail, memberEmail }) {
  if (!isConfigured()) return { ok: false, reason: 'not_configured', message: 'The Google service account is not set up on the server.' }
  if (!groupEmail || !adminEmail) return { ok: false, reason: 'not_configured', message: 'The Google Group or admin account is not set in Admin > Staff App.' }
  let token
  try {
    token = await getDelegatedAccessToken(adminEmail, SCOPE)
  } catch (e) {
    if (e.code === 'unauthorized_client') {
      return { ok: false, reason: 'not_authorized', message: 'The portal is not allowed to manage the Google Group yet (domain-wide delegation scope).' }
    }
    return { ok: false, reason: 'token', message: e.message }
  }
  const r = await fetch(API + encodeURIComponent(groupEmail) + '/members', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: memberEmail, role: 'MEMBER', delivery_settings: 'NONE' }),
  })
  if (r.ok) return { ok: true }
  const body = await r.json().catch(() => ({}))
  return explainGroupError(r.status, body)
}

module.exports = { addGroupMember, SCOPE }
