// Instant Form (Meta leadgen form) helpers for the portal's form builder.
//
// buildLeadFormBody turns the builder's plain shape into the body Meta's
// POST /{page_id}/leadgen_forms expects; normalizeForm turns what Meta sends
// back into the same plain shape, so a form can be read, shown, duplicated
// and re-created without the UI knowing Meta's field names.

// Questions Meta fills in from the person's profile. Order here is the order
// the picker offers them.
const PREFILL = [
  { type: 'FULL_NAME', label: 'Full name' },
  { type: 'FIRST_NAME', label: 'First name' },
  { type: 'LAST_NAME', label: 'Last name' },
  { type: 'EMAIL', label: 'Email' },
  { type: 'PHONE', label: 'Phone number' },
  { type: 'CITY', label: 'City' },
  { type: 'STATE', label: 'State' },
  { type: 'ZIP', label: 'ZIP code' },
  { type: 'STREET_ADDRESS', label: 'Street address' },
  { type: 'DOB', label: 'Date of birth' },
  { type: 'GENDER', label: 'Gender' },
  { type: 'JOB_TITLE', label: 'Job title' },
  { type: 'COMPANY_NAME', label: 'Company name' },
]
const PREFILL_TYPES = new Set(PREFILL.map(p => p.type))

const BUTTON_TYPES = ['VIEW_WEBSITE', 'CALL_BUSINESS', 'DOWNLOAD', 'SCHEDULE_APPOINTMENT', 'VIEW_ON_FACEBOOK', 'PROMO_CODE', 'NONE']

const slug = (s, i) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || `question_${i + 1}`
const clean = (s) => String(s == null ? '' : s).trim()

function buildQuestion(q, i) {
  const type = String(q.type || '').toUpperCase()
  if (PREFILL_TYPES.has(type)) return { type }
  if (type !== 'CUSTOM') throw new Error(`Question ${i + 1} has an unknown type`)
  const label = clean(q.label)
  if (!label) throw new Error(`Question ${i + 1} needs its question text`)
  const out = { type: 'CUSTOM', key: clean(q.key) || slug(label, i), label }
  const options = (q.options || []).map(clean).filter(Boolean)
  if (q.kind === 'choice' || options.length) {
    if (options.length < 2) throw new Error(`"${label}" needs at least two answers to choose from`)
    out.options = options.map((value, j) => ({ key: `${out.key}_${j + 1}`, value }))
  }
  return out
}

function buildLeadFormBody(input = {}) {
  const name = clean(input.name)
  if (!name) throw new Error('Give the form a name')
  const questions = (input.questions || []).map(buildQuestion)
  if (!questions.length) throw new Error('Add at least one question')
  const keys = questions.filter(q => q.key).map(q => q.key)
  if (new Set(keys).size !== keys.length) throw new Error('Two custom questions have the same text; make each one different')
  const privacyUrl = clean(input.privacy_url)
  if (!/^https?:\/\//i.test(privacyUrl)) throw new Error('Meta requires a privacy policy link that starts with https://')

  const body = {
    name,
    locale: input.locale || 'EN_US',
    questions,
    privacy_policy: { url: privacyUrl, link_text: clean(input.privacy_text) || 'Privacy policy' },
    // Higher intent adds a review screen before submit: fewer, better leads.
    is_optimized_for_quality: !!input.higher_intent,
    block_display_for_non_targeted_viewer: input.only_targeted !== false,
  }
  if (clean(input.questions_headline)) body.question_page_custom_headline = clean(input.questions_headline)

  const intro = input.intro || {}
  if (clean(intro.title) || clean(intro.body)) {
    const lines = intro.style === 'list'
      ? String(intro.body || '').split('\n').map(clean).filter(Boolean)
      : [clean(intro.body)].filter(Boolean)
    body.context_card = {
      title: clean(intro.title) || name,
      style: intro.style === 'list' ? 'LIST_STYLE' : 'PARAGRAPH_STYLE',
      content: lines.length ? lines : [clean(intro.title)],
    }
    if (clean(intro.button)) body.context_card.button_text = clean(intro.button)
    if (clean(intro.cover_photo_id)) body.context_card.cover_photo_id = clean(intro.cover_photo_id)
  }

  const ty = input.thank_you || {}
  const buttonType = BUTTON_TYPES.includes(ty.button_type) ? ty.button_type : 'VIEW_WEBSITE'
  const website = clean(ty.website_url)
  if (buttonType === 'VIEW_WEBSITE' && !/^https?:\/\//i.test(website)) throw new Error('The thank-you screen button needs a website link that starts with https://')
  if (buttonType === 'CALL_BUSINESS' && !clean(ty.phone)) throw new Error('The thank-you screen call button needs a phone number')
  body.thank_you_page = {
    title: clean(ty.title) || 'Thanks, you\'re all set.',
    body: clean(ty.body) || 'We\'ll be in touch soon.',
    button_type: buttonType,
  }
  if (buttonType !== 'NONE') body.thank_you_page.button_text = clean(ty.button_text) || (buttonType === 'CALL_BUSINESS' ? 'Call us' : 'View website')
  if (website) { body.thank_you_page.website_url = website; body.follow_up_action_url = website }
  if (buttonType === 'CALL_BUSINESS') body.thank_you_page.business_phone_number = clean(ty.phone)
  return body
}

// Meta's form → the builder's shape. Tolerates missing sub-objects, since what
// comes back depends on the token's permissions and the form's age.
function normalizeForm(f = {}) {
  const questions = (f.questions || []).map(q => {
    const type = String(q.type || 'CUSTOM').toUpperCase()
    if (type !== 'CUSTOM') return { type, label: q.label || (PREFILL.find(p => p.type === type) || {}).label || type }
    const options = (q.options || []).map(o => o.value).filter(Boolean)
    return { type: 'CUSTOM', key: q.key, label: q.label || q.key, kind: options.length ? 'choice' : 'short', options }
  })
  const cc = f.context_card || null
  const ty = f.thank_you_page || null
  return {
    id: f.id,
    name: f.name,
    status: f.status,
    locale: f.locale,
    created_time: f.created_time,
    leads_count: f.leads_count ?? null,
    higher_intent: !!f.is_optimized_for_quality,
    questions_headline: f.question_page_custom_headline || '',
    privacy_url: f.privacy_policy_url || (f.privacy_policy && f.privacy_policy.url) || '',
    privacy_text: (f.privacy_policy && f.privacy_policy.link_text) || '',
    questions,
    intro: cc ? {
      title: cc.title || '',
      style: cc.style === 'LIST_STYLE' ? 'list' : 'paragraph',
      body: Array.isArray(cc.content) ? cc.content.join('\n') : (cc.content || ''),
      button: cc.button_text || '',
    } : null,
    thank_you: ty ? {
      title: ty.title || '',
      body: ty.body || '',
      button_type: ty.button_type || 'VIEW_WEBSITE',
      button_text: ty.button_text || '',
      website_url: ty.website_url || f.follow_up_action_url || '',
      phone: ty.business_phone_number || '',
    } : (f.follow_up_action_url ? { website_url: f.follow_up_action_url, button_type: 'VIEW_WEBSITE' } : null),
  }
}

// A lead's field_data → { question label: answer }.
function flattenLead(lead = {}, form) {
  const labels = {}
  for (const q of (form && form.questions) || []) if (q.key) labels[q.key] = q.label
  const answers = {}
  for (const fd of lead.field_data || []) {
    const label = labels[fd.name] || fd.name.replace(/_/g, ' ')
    answers[label] = (fd.values || []).join(', ')
  }
  return { id: lead.id, created_time: lead.created_time, ad_name: lead.ad_name || null, campaign_name: lead.campaign_name || null, answers }
}

module.exports = { PREFILL, BUTTON_TYPES, buildLeadFormBody, normalizeForm, flattenLead }
