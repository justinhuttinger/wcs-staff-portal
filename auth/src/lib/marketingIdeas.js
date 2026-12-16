// Pure pieces of the Marketing Ideas tool: the choices on the form, the
// prompts, the JSON shape Claude must answer in, and the parsing of the trend
// research. No network or database here, so it is all unit-tested.
'use strict'

const FORMATS = {
  any: 'A mix of formats (pick what fits each idea)',
  meta_ad: 'Meta ad (Facebook / Instagram)',
  reel: 'Reel / TikTok-style short video',
  social_post: 'Social post (single photo)',
  carousel: 'Carousel post',
  story: 'Story',
  flyer: 'Flyer, poster or in-club signage',
  email: 'Email',
  event: 'In-club event or promotion',
  google_ad: 'Google search ad',
  ugc: 'Member / coach made content (UGC)',
}
const IDEA_FORMATS = Object.keys(FORMATS).filter(k => k !== 'any')

const GOALS = {
  leads: 'Get new leads (free pass, tour, trial)',
  joins: 'Sell memberships',
  retention: 'Keep members coming / reduce cancels',
  referrals: 'Get member referrals',
  event: 'Fill an event or class',
  pt: 'Sell personal training',
  kids: 'Kids, childcare or swim',
  brand: 'Brand awareness / community',
  reactivation: 'Win back past members',
}

const EFFORTS = ['phone', 'small_shoot', 'full_production']
const STATUSES = ['new', 'liked', 'in_production', 'used', 'passed']

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const list = (v, max, n) => (Array.isArray(v) ? v.map(x => str(x, max)).filter(Boolean).slice(0, n) : [])

// What the form may send. Unknown keys are dropped; lengths are capped.
function cleanBrief(b = {}) {
  const format = FORMATS[b.format] ? b.format : 'any'
  const goal = GOALS[b.goal] ? b.goal : 'leads'
  const count = Math.min(8, Math.max(1, parseInt(b.count, 10) || 5))
  return {
    format, goal, count,
    clubs: list(b.clubs, 40, 20),
    offer: str(b.offer, 400),
    audience: str(b.audience, 400),
    timing: str(b.timing, 200),
    notes: str(b.notes, 2000),
    effort: EFFORTS.includes(b.effort) ? b.effort : '',
    budget: str(b.budget, 100),
    use_trends: b.use_trends !== false,
    use_history: b.use_history !== false,
    voice_id: str(b.voice_id, 40) || null,
    seed_idea_id: str(b.seed_idea_id, 40) || null,
    riff: str(b.riff, 400),
  }
}

// ---------- Trend research (web search, free text, JSON in a tag) ----------

function trendPrompt({ today, clubs, focus }) {
  return [
    `Today is ${today}. You are the trend researcher for West Coast Strength, a group of community gyms in Oregon`,
    clubs?.length ? `(clubs: ${clubs.join(', ')}).` : '.',
    'Use web search to find what is working in fitness and gym marketing RIGHT NOW (the last 4-6 weeks), and what is coming up.',
    focus ? `\nExtra focus from the marketing lead: ${focus}` : '',
    `
Research, in this order:
1. Short-form video (Instagram Reels, TikTok): formats, hooks, memes and edit styles that fitness brands and gyms are using now. Describe the format so we could copy it with our own people; name a trending sound only as a style ("fast-cut beat drop"), we will pick licensed audio ourselves.
2. Fitness and consumer trends people are talking about (training styles, events, wellness topics) that a gym can speak to.
3. What well-known fitness brands and gyms have been running lately in ads, emails and promotions, and why it seems to work.
4. Moments in the next 8 weeks a gym can plan around: holidays, observances, sports events, school breaks, weather, and Oregon or Pacific Northwest events.
5. Email, SMS and in-club promotion tactics that are getting results.

Prefer specific, recent, verifiable examples over generic advice. Skip anything that would feel off for a friendly, inclusive community gym.

When you are done, answer with ONLY this, no other text:
<report>
{"summary": "2-3 sentences on the biggest opportunities right now",
 "trends": [{"name": "", "category": "video_format|topic|campaign|tactic", "what": "what it is, concretely", "why_it_fits": "why it works for a community gym", "how_to_use": "how West Coast Strength could use it this month", "platforms": ["instagram"], "lifespan": "rising|peaking|fading|evergreen", "sources": [{"title": "", "url": ""}]}],
 "moments": [{"date": "YYYY-MM-DD or a range", "name": "", "angle": "how a gym could use it"}]}
</report>
Aim for 8-12 trends and 5-10 moments.`,
  ].join(' ').replace(/ \n/g, '\n')
}

// Pull the JSON out of the <report> tag (or the last {...} block) and keep
// only well-formed entries.
function parseTrendReport(text) {
  const raw = String(text || '')
  const tagged = raw.match(/<report>([\s\S]*?)<\/report>/i)
  let body = tagged ? tagged[1] : null
  if (!body) {
    const start = raw.indexOf('{'); const end = raw.lastIndexOf('}')
    body = start >= 0 && end > start ? raw.slice(start, end + 1) : ''
  }
  body = body.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '')
  let j
  try { j = JSON.parse(body) } catch { return null }
  const url = u => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u.slice(0, 500) : '')
  const trends = (Array.isArray(j.trends) ? j.trends : []).map(t => ({
    name: str(t?.name, 120), category: str(t?.category, 30), what: str(t?.what, 800),
    why_it_fits: str(t?.why_it_fits, 600), how_to_use: str(t?.how_to_use, 800),
    platforms: list(t?.platforms, 30, 6), lifespan: str(t?.lifespan, 20),
    sources: (Array.isArray(t?.sources) ? t.sources : []).map(s => ({ title: str(s?.title, 200), url: url(s?.url) })).filter(s => s.url).slice(0, 5),
  })).filter(t => t.name && t.what).slice(0, 20)
  const moments = (Array.isArray(j.moments) ? j.moments : []).map(m => ({
    date: str(m?.date, 40), name: str(m?.name, 120), angle: str(m?.angle, 500),
  })).filter(m => m.name).slice(0, 20)
  if (!trends.length && !moments.length) return null
  return { summary: str(j.summary, 1000), trends, moments }
}

// ---------- Idea generation (structured output) ----------

const S = { type: 'string' }
const ARR = { type: 'array', items: S }
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })

const IDEA_SCHEMA = obj({
  title: S,
  hook: S,
  concept: S,
  format: { type: 'string', enum: IDEA_FORMATS },
  channels: ARR,
  goal: S,
  audience: S,
  why_it_works: S,
  trend: S,
  script: { type: 'array', items: obj({ part: S, direction: S, words: S }) },
  copy: obj({ headline: S, primary_text: S, caption: S, cta: S, hashtags: ARR }),
  shot_list: ARR,
  production: obj({ effort: { type: 'string', enum: EFFORTS }, people: S, props: S, location: S, time_needed: S }),
  references: { type: 'array', items: obj({ title: S, url: S, note: S }) },
  measure: S,
  variations: ARR,
})

const IDEAS_SCHEMA = obj({ ideas: { type: 'array', items: IDEA_SCHEMA } })

function ideaSystemPrompt(voiceText) {
  return `${voiceText}

# Your job here: creative director
You come up with complete, ready-to-make marketing ideas for West Coast Strength. The marketing lead is not an idea person: every idea must be specific enough that someone could shoot, design or send it tomorrow without asking a question.

For every idea:
- A one-line hook that stops the scroll, and a clear concept.
- A full script. For video: one part per beat with timing (e.g. "0-3s Hook"), what we see (direction) and what is said or shown on screen (words). For a flyer, post or carousel: one part per element or slide (headline, visual, body, CTA). For email: subject line options, preheader, then each section. For an event: the run of show.
- Real copy we can use as is, within the platform's limits (Meta headline 40 characters, Google headline 30, Instagram caption under 2,200).
- A shot list and what production needs (people, props, location, time). Prefer ideas a coach or front desk person can shoot on a phone unless told otherwise.
- References: the trends or our own past wins it builds on. Only give a URL you were given; otherwise leave url empty and describe the reference in note.
- How to measure it, and 2 quick variations.
Use empty strings or empty lists for parts that do not apply (no hashtags on a flyer).

Rules: make every idea clearly different (format, angle, emotion). Real people, real members, real coaches beat stock and hype. No body shaming, no before/after weight-loss claims, no medical claims, no prices, dates or offers that are not in the brief. Use licensed or original audio only.`
}

function ideaUserPrompt({ brief, clubNames, today, trends, history, liked, passed, recent, seed }) {
  const lines = [`Today is ${today}.`]
  if (seed) {
    lines.push(`Riff on this idea and give ${brief.count} fresh takes on it${brief.riff ? ` (${brief.riff})` : ''}. Keep what makes it good, change the angle, format or execution each time:\n${JSON.stringify(seedSummary(seed))}`)
  } else {
    lines.push(`Give me ${brief.count} complete marketing ideas.`)
  }
  lines.push(`Format: ${FORMATS[brief.format]}`)
  lines.push(`Goal: ${GOALS[brief.goal]}`)
  lines.push(`For: ${clubNames.length ? clubNames.join(', ') : 'all West Coast Strength clubs'}`)
  if (brief.offer) lines.push(`Offer / promotion: ${brief.offer}`)
  if (brief.audience) lines.push(`Audience: ${brief.audience}`)
  if (brief.timing) lines.push(`Timing: ${brief.timing}`)
  if (brief.effort) lines.push(`Production level: ${{ phone: 'phone only, one person can make it', small_shoot: 'a small shoot (a couple of hours, a few people)', full_production: 'full production is fine' }[brief.effort]}`)
  if (brief.budget) lines.push(`Budget: ${brief.budget}`)
  if (brief.notes) lines.push(`More from the marketing lead: ${brief.notes}`)

  if (trends) {
    lines.push('\n# What is trending now (researched ' + trends.date + ')')
    if (trends.summary) lines.push(trends.summary)
    for (const t of trends.trends || []) {
      lines.push(`- ${t.name} [${t.lifespan || 'n/a'}]: ${t.what} How to use: ${t.how_to_use}${t.sources?.[0]?.url ? ` (source: ${t.sources[0].url})` : ''}`)
    }
    if (trends.moments?.length) lines.push('Upcoming moments: ' + trends.moments.map(m => `${m.date} ${m.name} (${m.angle})`).join('; '))
    lines.push('Build on these where they fit the goal; say which trend in "trend" (empty if none). Do not force a trend into every idea.')
  }
  if (history) {
    lines.push('\n# What has worked for us')
    for (const a of history.ads || []) lines.push(`- Meta ad "${a.name}": ${a.leads} leads at $${a.cpl} each.${a.title ? ` Headline: "${a.title}".` : ''}${a.body ? ` Text: "${a.body}"` : ''}`)
    for (const p of history.posts || []) lines.push(`- ${p.platform} ${p.type}: "${p.caption}" (${p.engagement} likes+comments, reach ${p.reach})`)
    for (const e of history.emails || []) lines.push(`- Email "${e.subject}": ${e.open_rate}% opened, ${e.click_rate}% clicked`)
    lines.push('Learn from the patterns (angles, hooks, offers) without copying them.')
  }
  if (liked?.length) lines.push('\n# Ideas the marketing lead liked before (more like these)\n' + liked.map(i => `- ${i.title}: ${i.hook}`).join('\n'))
  if (passed?.length) lines.push('\n# Ideas they passed on (avoid these directions)\n' + passed.map(i => `- ${i.title}: ${i.hook}`).join('\n'))
  if (recent?.length) lines.push('\n# Already suggested recently (do not repeat)\n' + recent.map(t => `- ${t}`).join('\n'))
  return lines.join('\n')
}

function seedSummary(i) {
  const d = i.data || i
  return { title: d.title, hook: d.hook, concept: d.concept, format: d.format, goal: d.goal, trend: d.trend }
}

// Make one idea from Claude safe to store and show.
function cleanIdea(i) {
  const d = i || {}
  const url = u => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u.slice(0, 500) : '')
  return {
    title: str(d.title, 160) || 'Untitled idea',
    hook: str(d.hook, 400),
    concept: str(d.concept, 3000),
    format: IDEA_FORMATS.includes(d.format) ? d.format : 'social_post',
    channels: list(d.channels, 40, 8),
    goal: str(d.goal, 200),
    audience: str(d.audience, 400),
    why_it_works: str(d.why_it_works, 1500),
    trend: str(d.trend, 200),
    script: (Array.isArray(d.script) ? d.script : []).map(s => ({ part: str(s?.part, 120), direction: str(s?.direction, 1500), words: str(s?.words, 3000) })).filter(s => s.part || s.direction || s.words).slice(0, 30),
    copy: {
      headline: str(d.copy?.headline, 300), primary_text: str(d.copy?.primary_text, 3000), caption: str(d.copy?.caption, 2200),
      cta: str(d.copy?.cta, 200), hashtags: list(d.copy?.hashtags, 60, 30),
    },
    shot_list: list(d.shot_list, 400, 40),
    production: {
      effort: EFFORTS.includes(d.production?.effort) ? d.production.effort : 'phone',
      people: str(d.production?.people, 400), props: str(d.production?.props, 400),
      location: str(d.production?.location, 400), time_needed: str(d.production?.time_needed, 200),
    },
    references: (Array.isArray(d.references) ? d.references : []).map(r => ({ title: str(r?.title, 200), url: url(r?.url), note: str(r?.note, 600) })).filter(r => r.title || r.note).slice(0, 10),
    measure: str(d.measure, 600),
    variations: list(d.variations, 600, 6),
  }
}

// An idea as plain text: for copying, and for the description of whatever
// gets made from it (a shoot request, a calendar item).
function ideaText(d) {
  const out = [d.title, d.hook && `Hook: ${d.hook}`, d.concept, '']
  if (d.script?.length) {
    out.push('SCRIPT')
    for (const s of d.script) out.push(`${s.part}${s.direction ? ` | ${s.direction}` : ''}${s.words ? `\n  "${s.words}"` : ''}`)
    out.push('')
  }
  const c = d.copy || {}
  if (c.headline || c.primary_text || c.caption || c.cta) {
    out.push('COPY')
    if (c.headline) out.push(`Headline: ${c.headline}`)
    if (c.primary_text) out.push(`Text: ${c.primary_text}`)
    if (c.caption) out.push(`Caption: ${c.caption}`)
    if (c.cta) out.push(`CTA: ${c.cta}`)
    if (c.hashtags?.length) out.push(c.hashtags.map(t => (t.startsWith('#') ? t : `#${t}`)).join(' '))
    out.push('')
  }
  if (d.shot_list?.length) { out.push('SHOT LIST', ...d.shot_list.map(s => `- ${s}`), '') }
  const p = d.production || {}
  const prod = [p.people && `People: ${p.people}`, p.props && `Props: ${p.props}`, p.location && `Location: ${p.location}`, p.time_needed && `Time: ${p.time_needed}`].filter(Boolean)
  if (prod.length) out.push('PRODUCTION', ...prod, '')
  if (d.measure) out.push(`Measure: ${d.measure}`)
  return out.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim()
}

// Which make-it targets suit a format.
function needKindFor(format) {
  return ({ reel: 'media', story: 'media', ugc: 'media', meta_ad: 'graphic_design', flyer: 'print', social_post: 'photo', carousel: 'graphic_design', event: 'event_support', email: 'graphic_design', google_ad: 'other' })[format] || 'other'
}
function calendarKindFor(format) {
  return ({ reel: 'social_post', story: 'social_post', social_post: 'social_post', carousel: 'social_post', ugc: 'social_post', meta_ad: 'ad_launch', google_ad: 'ad_launch', flyer: 'print', email: 'email', event: 'event' })[format] || 'campaign'
}
function socialTypeFor(format) {
  return ({ reel: 'reel', story: 'story', carousel: 'carousel' })[format] || 'feed'
}

module.exports = {
  FORMATS, IDEA_FORMATS, GOALS, EFFORTS, STATUSES, IDEAS_SCHEMA,
  cleanBrief, trendPrompt, parseTrendReport, ideaSystemPrompt, ideaUserPrompt, cleanIdea, ideaText,
  needKindFor, calendarKindFor, socialTypeFor,
}
