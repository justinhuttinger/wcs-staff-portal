// Marketing Ideas: trend research (Claude with web search) and idea
// generation (Claude with a fixed JSON shape). Both are slow, so each runs in
// the background and writes its progress to a row the screen polls.
//
// They are two separate calls on purpose: web search answers carry citations,
// and the API does not allow citations together with structured output.
'use strict'
const Anthropic = require('@anthropic-ai/sdk').default
  || require('@anthropic-ai/sdk').Anthropic
  || require('@anthropic-ai/sdk')
const { supabaseAdmin } = require('./supabase')
const { CLUBS } = require('../config/clubs')
const h = require('../lib/marketingHub')
const I = require('../lib/marketingIdeas')

const MODEL = process.env.MARKETING_IDEAS_MODEL || process.env.MARKETING_COPY_MODEL || 'claude-opus-5-5'
const TREND_MAX_AGE_DAYS = 7
const STALE_MS = 15 * 60 * 1000

const apiKey = process.env.ANTHROPIC_API_KEY
const client = apiKey ? new Anthropic({ apiKey, maxRetries: 3, timeout: 10 * 60 * 1000 }) : null
const aiReady = () => !!client

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status })

function friendly(err) {
  if (err instanceof Anthropic.RateLimitError) return 'Claude is busy, try again in a minute'
  if (err instanceof Anthropic.APIError) {
    const m = String(err.message || '')
    if (/web.?search/i.test(m) && /(enable|permission|not allowed|disabled)/i.test(m)) {
      return 'Web search is turned off for this Anthropic account. An admin can turn it on in the Claude Console (Settings, Privacy).'
    }
    return 'Claude: ' + m
  }
  return err.message || 'Something went wrong'
}

// Rows left "running" by a restart would spin forever on screen.
function settle(row) {
  if (row && row.status === 'running' && Date.now() - new Date(row.created_at).getTime() > STALE_MS) {
    return { ...row, status: 'error', error: 'This stopped before it finished (the server restarted). Try again.' }
  }
  return row
}

// ---------- Trend research ----------

async function startTrends({ focus, staffId }) {
  if (!client) throw bad('Ideas need ANTHROPIC_API_KEY on the API service', 412)
  const { data: row, error } = await supabaseAdmin.from('mkt_trend_reports')
    .insert({ status: 'running', focus: focus || null, created_by: staffId || null }).select('*').single()
  if (error) throw error
  runTrends(row).catch(() => {})
  return row
}

async function runTrends(row) {
  try {
    const out = await researchTrends(row.focus)
    await supabaseAdmin.from('mkt_trend_reports').update({
      status: 'done', report: out.report, sources: out.sources, model: out.model, searches: out.searches, finished_at: new Date().toISOString(),
    }).eq('id', row.id)
    return { ...row, ...out, status: 'done' }
  } catch (e) {
    console.error('[ideas] trends', e.message)
    await supabaseAdmin.from('mkt_trend_reports').update({ status: 'error', error: friendly(e), finished_at: new Date().toISOString() }).eq('id', row.id)
    throw e
  }
}

async function researchTrends(focus) {
  const messages = [{ role: 'user', content: I.trendPrompt({ today: today(), clubs: CLUBS.map(c => c.name), focus }) }]
  let message
  // A long search turn can pause; send it back unchanged so the server resumes.
  for (let i = 0; i < 5; i++) {
    message = await client.beta.messages.stream({
      model: MODEL,
      max_tokens: 20000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 15 }],
      messages,
    }).finalMessage()
    if (message.stop_reason !== 'pause_turn') break
    messages.push({ role: 'assistant', content: message.content })
  }
  if (message.stop_reason === 'refusal') throw bad('Claude declined this research. Try a different focus.', 422)
  if (message.stop_reason === 'pause_turn') throw bad('The research took too long. Try a narrower focus.', 422)
  const all = messages.filter(m => m.role === 'assistant').flatMap(m => m.content).concat(message.content)
  const text = message.content.filter(b => b.type === 'text').map(b => b.text).join('')
  const report = I.parseTrendReport(text)
  if (!report) throw bad('The research came back in a shape that could not be read. Try again.', 502)
  const seen = new Map()
  for (const b of all) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const r of b.content) if (r?.url && !seen.has(r.url)) seen.set(r.url, { title: String(r.title || '').slice(0, 200), url: r.url })
    }
  }
  const searches = all.filter(b => b.type === 'server_tool_use' && b.name === 'web_search').length
  return { report, sources: [...seen.values()].slice(0, 80), model: message.model, searches }
}

async function latestTrends() {
  const { data } = await supabaseAdmin.from('mkt_trend_reports').select('*').order('created_at', { ascending: false }).limit(5)
  const rows = (data || []).map(settle)
  return { latest: rows.find(r => r.status === 'done') || null, running: rows.find(r => r.status === 'running') || null, last: rows[0] || null }
}

// ---------- What has worked for us ----------

async function history() {
  const out = { ads: [], posts: [], emails: [] }
  const end = today()
  const start = new Date(Date.now() - 90 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
  await Promise.all([
    (async () => {
      const metaInsights = require('./metaInsights')
      const rows = await metaInsights.levelRows({ level: 'ad', start, end })
      out.ads = rows.filter(r => r.metrics?.leads >= 3 && r.metrics?.spend > 0)
        .sort((a, b) => (a.metrics.spend / a.metrics.leads) - (b.metrics.spend / b.metrics.leads))
        .slice(0, 6)
        .map(r => ({ name: r.name, leads: r.metrics.leads, cpl: (r.metrics.spend / r.metrics.leads).toFixed(2), title: (r.creative?.title || '').slice(0, 120), body: (r.creative?.body || '').slice(0, 400) }))
    })().catch(() => {}),
    (async () => {
      const { data } = await supabaseAdmin.from('mkt_social_posts').select('post_type, caption, stats, published_at')
        .in('status', ['posted', 'partial']).gte('published_at', start).limit(300)
      const scored = []
      for (const p of data || []) {
        for (const [platform, s] of Object.entries(p.stats || {})) {
          const engagement = Number(s?.likes || 0) + Number(s?.comments || 0) + Number(s?.shares || 0) + Number(s?.saves || 0)
          if (engagement > 0) scored.push({ platform, type: p.post_type, caption: String(p.caption || '').slice(0, 300), engagement, reach: Number(s?.reach || 0) })
        }
      }
      out.posts = scored.sort((a, b) => b.engagement - a.engagement).slice(0, 6)
    })().catch(() => {}),
    (async () => {
      const email = require('./marketingEmail')
      const { data } = await supabaseAdmin.from('mkt_email_sends').select('id, subject').eq('status', 'sent').order('finished_at', { ascending: false }).limit(8)
      const stats = await Promise.all((data || []).map(async s => ({ s, st: await email.statsFor(s.id).catch(() => null) })))
      out.emails = stats.filter(x => x.st && x.st.delivered >= 50)
        .map(x => ({ subject: x.s.subject, open_rate: Math.round((x.st.open_rate || 0) * 1000) / 10, click_rate: Math.round((x.st.click_rate || 0) * 1000) / 10 }))
        .sort((a, b) => b.open_rate - a.open_rate).slice(0, 5)
    })().catch(() => {}),
  ])
  return out.ads.length || out.posts.length || out.emails.length ? out : null
}

// ---------- Idea generation ----------

async function startRun({ brief: raw, staffId }) {
  if (!client) throw bad('Ideas need ANTHROPIC_API_KEY on the API service', 412)
  const brief = I.cleanBrief(raw)
  let seed = null
  if (brief.seed_idea_id) {
    const { data } = await supabaseAdmin.from('mkt_ideas').select('*').eq('id', brief.seed_idea_id).maybeSingle()
    if (!data) throw bad('That idea no longer exists', 404)
    seed = data
  }
  const { data: run, error } = await supabaseAdmin.from('mkt_idea_runs')
    .insert({ status: 'running', stage: 'Starting', brief, seed_idea_id: seed?.id || null, created_by: staffId || null }).select('*').single()
  if (error) throw error
  generate(run, brief, seed, staffId).catch(() => {})
  return run
}

const stage = (id, text, extra = {}) => supabaseAdmin.from('mkt_idea_runs').update({ stage: text, ...extra }).eq('id', id)

async function generate(run, brief, seed, staffId) {
  try {
    // Trends: reuse this week's research, else research now.
    let trends = null
    if (brief.use_trends) {
      const { latest } = await latestTrends()
      let rep = latest && Date.now() - new Date(latest.created_at).getTime() < TREND_MAX_AGE_DAYS * 86400000 ? latest : null
      if (!rep) {
        await stage(run.id, 'Researching what is trending (about a minute)')
        const { data: row } = await supabaseAdmin.from('mkt_trend_reports').insert({ status: 'running', created_by: staffId || null }).select('*').single()
        rep = await runTrends(row).catch(() => null)
      }
      if (rep?.report) {
        trends = { ...rep.report, date: String(rep.finished_at || rep.created_at || '').slice(0, 10) || today() }
        await stage(run.id, 'Reading the trends', { trend_report_id: rep.id })
      }
    }
    let hist = null
    if (brief.use_history) {
      await stage(run.id, 'Looking at what worked for us')
      hist = await history().catch(() => null)
    }
    const [{ data: voice }, { data: liked }, { data: passed }, { data: recent }] = await Promise.all([
      (brief.voice_id ? supabaseAdmin.from('mkt_brand_voices').select('*').eq('id', brief.voice_id) : supabaseAdmin.from('mkt_brand_voices').select('*').eq('is_default', true)).limit(1).maybeSingle(),
      supabaseAdmin.from('mkt_ideas').select('title, data').or('rating.eq.1,status.in.(liked,in_production,used)').order('updated_at', { ascending: false }).limit(8),
      supabaseAdmin.from('mkt_ideas').select('title, data').or('rating.eq.-1,status.eq.passed').order('updated_at', { ascending: false }).limit(8),
      supabaseAdmin.from('mkt_ideas').select('title').order('created_at', { ascending: false }).limit(40),
    ])
    const clubNames = brief.clubs.map(s => CLUBS.find(c => c.slug === s)?.name).filter(Boolean)
    await stage(run.id, `Writing ${brief.count} ideas with scripts (1-3 minutes)`)
    const message = await client.beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high', format: { type: 'json_schema', schema: I.IDEAS_SCHEMA } },
      system: [{ type: 'text', text: I.ideaSystemPrompt(h.voiceSystemPrompt(voice)), cache_control: { type: 'ephemeral' } }],
      messages: [{
        role: 'user',
        content: I.ideaUserPrompt({
          brief, clubNames, today: today(), trends, history: hist, seed,
          liked: (liked || []).map(i => ({ title: i.title, hook: i.data?.hook || '' })),
          passed: (passed || []).map(i => ({ title: i.title, hook: i.data?.hook || '' })),
          recent: (recent || []).map(i => i.title),
        }),
      }],
    }).finalMessage()
    if (message.stop_reason === 'refusal') throw bad('Claude declined this brief. Try rewording it.', 422)
    if (message.stop_reason === 'max_tokens') throw bad('The ideas ran too long. Ask for fewer at a time.', 422)
    const text = message.content.filter(b => b.type === 'text').map(b => b.text).join('')
    let parsed
    try { parsed = JSON.parse(text) } catch { throw bad('Claude returned ideas that could not be read. Try again.', 502) }
    const ideas = (parsed.ideas || []).map(I.cleanIdea).slice(0, 8)
    if (!ideas.length) throw bad('No ideas came back. Try again.', 502)
    const rows = ideas.map(d => ({
      run_id: run.id, title: d.title, format: d.format, goal: brief.goal, location_slugs: brief.clubs, data: d, created_by: staffId || null,
    }))
    const { error } = await supabaseAdmin.from('mkt_ideas').insert(rows)
    if (error) throw error
    await supabaseAdmin.from('mkt_idea_runs').update({ status: 'done', stage: null, model: message.model, idea_count: ideas.length, finished_at: new Date().toISOString() }).eq('id', run.id)
  } catch (e) {
    console.error('[ideas] run', e.message)
    await supabaseAdmin.from('mkt_idea_runs').update({ status: 'error', stage: null, error: e.status && e.status < 500 ? e.message : friendly(e), finished_at: new Date().toISOString() }).eq('id', run.id)
  }
}

module.exports = { aiReady, MODEL, startTrends, latestTrends, startRun, settle, history }
