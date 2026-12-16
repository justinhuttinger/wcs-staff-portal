// Publishes Marketing → Social posts to Facebook Pages and Instagram, and runs
// the scheduler that sends them out on time.
//
// Uses the same Meta system-user token as the Ads Manager (META_ACCESS_TOKEN).
// Posting needs permissions that ads work does not: pages_manage_posts and
// pages_read_engagement for Facebook, instagram_basic and
// instagram_content_publish for Instagram. A missing one comes back from Meta
// as a scope error, which is turned into a sentence naming it.
//
// Media is read by Meta from the public `marketing-social` bucket by URL.
'use strict'
const { supabaseAdmin } = require('./supabase')
const { CLUBS } = require('../config/clubs')
const { attributeClub } = require('../lib/marketingHub')
const S = require('../lib/socialPost')

const API_VERSION = 'v21.0'
const META_API = `https://graph.facebook.com/${API_VERSION}`
const RUPLOAD = `https://rupload.facebook.com/video-upload/${API_VERSION}`
const BUCKET = 'marketing-social'

const ready = () => !!process.env.META_ACCESS_TOKEN
function systemToken() {
  const t = process.env.META_ACCESS_TOKEN
  if (!t) { const e = new Error('Meta is not connected (META_ACCESS_TOKEN is not set)'); e.status = 503; throw e }
  return t
}

const SCOPE_HINT = {
  facebook: 'Meta refused the Facebook post for lack of permission. The system user behind META_ACCESS_TOKEN needs pages_manage_posts and pages_read_engagement, and access to this Page (Business Settings → System Users → Generate New Token).',
  instagram: 'Meta refused the Instagram post for lack of permission. The system user behind META_ACCESS_TOKEN needs instagram_basic and instagram_content_publish, and the Instagram account must be linked to the Page in Business Settings.',
}

function metaError(data, platform) {
  const e = data && data.error
  const msg = (e && (e.error_user_msg || e.message)) || 'Meta API error'
  const err = new Error(e && e.error_user_title ? `${e.error_user_title}: ${msg}` : msg)
  err.meta = e || null
  if (e && (e.code === 200 || e.code === 10 || e.code === 190 || /permission/i.test(e.message || ''))) {
    err.message = `${SCOPE_HINT[platform] || ''} (Meta said: ${msg})`.trim()
    err.scope = true
  }
  return err
}

async function graph(path, { method = 'GET', params = {}, token, platform } = {}) {
  const url = new URL(`${META_API}${path}`)
  const body = new URLSearchParams()
  const target = method === 'GET' ? url.searchParams : body
  target.set('access_token', token)
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue
    target.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
  }
  const res = await fetch(url.toString(), method === 'GET' ? {} : {
    method, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  })
  const data = await res.json().catch(() => ({ error: { message: `Meta answered HTTP ${res.status}` } }))
  if (data.error) throw metaError(data, platform)
  return data
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

// ---------- Accounts ----------

let accountsCache = null
async function accounts({ fresh = false } = {}) {
  if (!fresh && accountsCache && Date.now() - accountsCache.at < 10 * 60 * 1000) return accountsCache.value
  const token = systemToken()
  const fields = 'id,name,picture{url},instagram_business_account{id,username,profile_picture_url}'
  let pages = []
  const warnings = []
  const acct = process.env.META_AD_ACCOUNT_ID
  if (acct) {
    try {
      const a = await graph(`/${acct.startsWith('act_') ? acct : 'act_' + acct}`, { params: { fields: 'business' }, token })
      if (a.business?.id) pages = (await graph(`/${a.business.id}/owned_pages`, { params: { fields, limit: 100 }, token })).data || []
    } catch (e) { warnings.push(e.message) }
  }
  if (!pages.length) {
    try { pages = (await graph('/me/accounts', { params: { fields, limit: 100 }, token })).data || [] } catch (e) { warnings.push(e.message) }
  }
  const value = {
    pages: pages.map(p => ({
      id: p.id, name: p.name, picture: p.picture?.data?.url || null,
      ig_user_id: p.instagram_business_account?.id || null,
      ig_username: p.instagram_business_account?.username || null,
      ig_picture: p.instagram_business_account?.profile_picture_url || null,
      location_slug: attributeClub(p.name, CLUBS),
    })).sort((a, b) => a.name.localeCompare(b.name)),
    warnings,
  }
  accountsCache = { at: Date.now(), value }
  return value
}

const pageTokens = new Map()
async function pageToken(pageId) {
  const hit = pageTokens.get(pageId)
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.token
  const token = systemToken()
  try {
    const p = await graph(`/${pageId}`, { params: { fields: 'access_token' }, token, platform: 'facebook' })
    if (p.access_token) { pageTokens.set(pageId, { token: p.access_token, at: Date.now() }); return p.access_token }
  } catch (e) {
    if (e.scope) throw e
  }
  return token
}

// ---------- Facebook ----------

// Reels and video stories go up through Meta's resumable endpoint: start,
// hand it the file's URL, then finish.
async function fbResumableVideo(edge, pageId, token, url, finishParams) {
  const start = await graph(`/${pageId}/${edge}`, { method: 'POST', params: { upload_phase: 'start' }, token, platform: 'facebook' })
  const videoId = start.video_id
  const up = await fetch(`${RUPLOAD}/${videoId}`, { method: 'POST', headers: { Authorization: `OAuth ${token}`, file_url: url } })
  const upData = await up.json().catch(() => ({}))
  if (!up.ok || upData.error || upData.success === false) throw metaError(upData.error ? upData : { error: { message: `Video upload failed (HTTP ${up.status})` } }, 'facebook')
  const done = await graph(`/${pageId}/${edge}`, {
    method: 'POST', params: { upload_phase: 'finish', video_id: videoId, ...finishParams }, token, platform: 'facebook',
  })
  return done.post_id || done.id || videoId
}

async function publishFacebook(post) {
  const token = await pageToken(post.page_id)
  const plan = S.fbPlan(post)
  const caption = post.caption || ''
  const media = post.media || []
  let id
  if (plan.kind === 'text') {
    id = (await graph(`/${post.page_id}/feed`, { method: 'POST', params: { message: caption, link: post.link || undefined }, token, platform: 'facebook' })).id
  } else if (plan.kind === 'photo') {
    const r = await graph(`/${post.page_id}/photos`, { method: 'POST', params: { url: media[0].url, caption }, token, platform: 'facebook' })
    id = r.post_id || r.id
  } else if (plan.kind === 'multi_photo') {
    const ids = []
    for (const m of media) {
      ids.push((await graph(`/${post.page_id}/photos`, { method: 'POST', params: { url: m.url, published: false }, token, platform: 'facebook' })).id)
    }
    id = (await graph(`/${post.page_id}/feed`, {
      method: 'POST', params: { message: caption, attached_media: ids.map(x => ({ media_fbid: x })) }, token, platform: 'facebook',
    })).id
  } else if (plan.kind === 'video') {
    const r = await graph(`/${post.page_id}/videos`, { method: 'POST', params: { file_url: media[0].url, description: caption }, token, platform: 'facebook' })
    id = r.id
  } else if (plan.kind === 'reel') {
    id = await fbResumableVideo('video_reels', post.page_id, token, media[0].url, { video_state: 'PUBLISHED', description: caption })
  } else if (plan.kind === 'photo_story') {
    const photo = await graph(`/${post.page_id}/photos`, { method: 'POST', params: { url: media[0].url, published: false }, token, platform: 'facebook' })
    const r = await graph(`/${post.page_id}/photo_stories`, { method: 'POST', params: { photo_id: photo.id }, token, platform: 'facebook' })
    id = r.post_id || r.id
  } else if (plan.kind === 'video_story') {
    id = await fbResumableVideo('video_stories', post.page_id, token, media[0].url, {})
  }
  const out = { id: String(id) }
  try {
    const p = await graph(`/${id}`, { params: { fields: 'permalink_url' }, token, platform: 'facebook' })
    if (p.permalink_url) out.permalink = p.permalink_url
  } catch { /* the post is up; the link is a nicety */ }
  if (!out.permalink && plan.kind !== 'photo_story' && plan.kind !== 'video_story') out.permalink = `https://www.facebook.com/${id}`
  if (post.first_comment && post.post_type !== 'story') {
    try { await graph(`/${id}/comments`, { method: 'POST', params: { message: post.first_comment }, token, platform: 'facebook' }) } catch (e) { out.comment_error = e.message }
  }
  return out
}

// ---------- Instagram ----------

// Video containers take a while: Meta downloads and processes the file
// before it can be published. Waits up to ~5 minutes.
async function igWaitReady(containerId, token) {
  for (let i = 0; i < 60; i++) {
    const s = await graph(`/${containerId}`, { params: { fields: 'status_code,status' }, token, platform: 'instagram' })
    if (s.status_code === 'FINISHED' || s.status_code === 'PUBLISHED') return
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') {
      throw new Error(`Instagram could not process the media: ${s.status || s.status_code}`)
    }
    await sleep(5000)
  }
  throw new Error('Instagram was still processing the video after 5 minutes. Try again in a few minutes.')
}

async function publishInstagram(post) {
  // A Page token carries the Instagram account's permissions too; fall back
  // to the system token when the Page one is not available.
  const token = post.page_id ? await pageToken(post.page_id).catch(() => systemToken()) : systemToken()
  const ig = post.ig_user_id
  const plan = S.igPlan(post)
  const caption = post.post_type === 'story' ? undefined : (post.caption || '')
  let creationId
  if (plan.kind === 'carousel') {
    const children = []
    for (const c of plan.children) {
      const r = await graph(`/${ig}/media`, { method: 'POST', params: c, token, platform: 'instagram' })
      if (c.media_type === 'VIDEO') await igWaitReady(r.id, token)
      children.push(r.id)
    }
    creationId = (await graph(`/${ig}/media`, { method: 'POST', params: { media_type: 'CAROUSEL', children: children.join(','), caption }, token, platform: 'instagram' })).id
    await igWaitReady(creationId, token)
  } else {
    creationId = (await graph(`/${ig}/media`, { method: 'POST', params: { ...plan.item, caption }, token, platform: 'instagram' })).id
    await igWaitReady(creationId, token)
  }
  const pub = await graph(`/${ig}/media_publish`, { method: 'POST', params: { creation_id: creationId }, token, platform: 'instagram' })
  const out = { id: String(pub.id) }
  try {
    const p = await graph(`/${pub.id}`, { params: { fields: 'permalink' }, token, platform: 'instagram' })
    if (p.permalink) out.permalink = p.permalink
  } catch { /* fine */ }
  if (post.first_comment && post.post_type !== 'story') {
    try { await graph(`/${pub.id}/comments`, { method: 'POST', params: { message: post.first_comment }, token, platform: 'instagram' }) } catch (e) { out.comment_error = e.message }
  }
  return out
}

// ---------- Publishing one post ----------

// Sends a claimed post to each platform that has not already succeeded, so a
// retry after a partial failure never posts twice.
async function publishPost(post) {
  const results = { ...(post.results || {}) }
  const platforms = (post.platforms || []).filter(p => S.PLATFORMS.includes(p))
  for (const pl of platforms) {
    if (results[pl]?.id) continue
    try {
      results[pl] = { ...(pl === 'facebook' ? await publishFacebook(post) : await publishInstagram(post)), at: new Date().toISOString() }
    } catch (e) {
      console.error(`[social] ${pl} publish failed for ${post.id}:`, e.message)
      results[pl] = { error: e.message, at: new Date().toISOString() }
    }
  }
  const status = S.finalStatus(platforms, results)
  const errors = platforms.filter(p => results[p]?.error).map(p => `${p === 'facebook' ? 'Facebook' : 'Instagram'}: ${results[p].error}`)
  const patch = {
    status, results, error: errors.join('\n') || null, updated_at: new Date().toISOString(),
    published_at: status === 'failed' ? null : (post.published_at || new Date().toISOString()),
  }
  await supabaseAdmin.from('mkt_social_posts').update(patch).eq('id', post.id)
  if (post.assignment_id && status !== 'failed') {
    await supabaseAdmin.from('mkt_social_assignments').update({ status: 'done', updated_at: new Date().toISOString() }).eq('id', post.assignment_id).neq('status', 'cancelled')
  }
  return { ...post, ...patch }
}

// Claims a post (scheduled → publishing) so two servers, or a click and the
// scheduler, cannot both send it.
async function claim(id, from = ['scheduled']) {
  const { data, error } = await supabaseAdmin.from('mkt_social_posts')
    .update({ status: 'publishing', updated_at: new Date().toISOString() })
    .eq('id', id).in('status', from).select('*')
  if (error) throw error
  return data && data[0]
}

let running = false
async function tick() {
  if (running || !ready()) return 0
  running = true
  let n = 0
  try {
    // A post left "publishing" by a restart mid-send: it may be half out, so
    // it is marked failed for a person to check rather than sent again.
    const stale = new Date(Date.now() - 20 * 60 * 1000).toISOString()
    await supabaseAdmin.from('mkt_social_posts')
      .update({ status: 'failed', error: 'Publishing was interrupted. Check the Page and Instagram before trying again; Retry only sends to the platforms that did not get it.' })
      .eq('status', 'publishing').lt('updated_at', stale)

    const { data: due, error } = await supabaseAdmin.from('mkt_social_posts')
      .select('id').eq('status', 'scheduled').lte('scheduled_at', new Date().toISOString())
      .order('scheduled_at').limit(5)
    if (error) throw error
    for (const row of due || []) {
      const post = await claim(row.id)
      if (!post) continue
      await publishPost(post)
      n++
    }
  } catch (e) {
    console.error('[social] scheduler tick failed:', e.message)
  } finally {
    running = false
  }
  return n
}

let timer = null
function startSocialWorker() {
  if (process.env.MARKETING_SOCIAL_WORKER_DISABLED === '1' || timer) return
  const loop = async () => {
    await tick()
    timer = setTimeout(loop, 60 * 1000)
    timer.unref?.()
  }
  timer = setTimeout(loop, 50 * 1000)
  timer.unref?.()
}

// ---------- Stats ----------

async function refreshStats(post) {
  const results = post.results || {}
  const stats = {}
  if (results.facebook?.id) {
    try {
      const token = await pageToken(post.page_id)
      const p = await graph(`/${results.facebook.id}`, {
        params: { fields: 'reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares' }, token, platform: 'facebook',
      })
      stats.facebook = {
        reactions: p.reactions?.summary?.total_count ?? null,
        comments: p.comments?.summary?.total_count ?? null,
        shares: p.shares?.count ?? 0,
      }
    } catch (e) { stats.facebook = { error: e.message } }
  }
  if (results.instagram?.id) {
    try {
      const token = post.page_id ? await pageToken(post.page_id) : systemToken()
      const p = await graph(`/${results.instagram.id}`, { params: { fields: 'like_count,comments_count,media_product_type' }, token, platform: 'instagram' })
      stats.instagram = { likes: p.like_count ?? null, comments: p.comments_count ?? null }
      try {
        const metric = p.media_product_type === 'REELS' ? 'reach,saved,shares,views' : p.media_product_type === 'STORY' ? 'reach,replies' : 'reach,saved,shares'
        const ins = await graph(`/${results.instagram.id}/insights`, { params: { metric }, token, platform: 'instagram' })
        for (const m of ins.data || []) stats.instagram[m.name] = m.values?.[0]?.value ?? m.total_value?.value ?? null
      } catch { /* insights need instagram_manage_insights; counts still help */ }
    } catch (e) { stats.instagram = { error: e.message } }
  }
  const { data } = await supabaseAdmin.from('mkt_social_posts').update({ stats, stats_at: new Date().toISOString() }).eq('id', post.id).select('*').single()
  return data
}


// ---------- Analytics ----------
//
// Page and Instagram account results plus per-post numbers, read live from
// the Graph API and cached for 15 minutes. Needs read_insights and
// pages_read_engagement (Facebook) and instagram_manage_insights (Instagram).
// Meta retires insight metrics from time to time, so each one is asked for on
// its own and a refused metric is skipped rather than failing the report.

const DAY_MS = 86400000
const dstr = d => new Date(d).toISOString().slice(0, 10)
const unix = day => Math.floor(new Date(day + 'T00:00:00Z').getTime() / 1000)

// [since, until) windows of at most `days` days (Instagram allows 30).
function windows(start, end, days) {
  const out = []
  let s = new Date(start + 'T00:00:00Z').getTime()
  const stop = new Date(end + 'T00:00:00Z').getTime() + DAY_MS
  while (s < stop) { const e = Math.min(stop, s + days * DAY_MS); out.push([dstr(s), dstr(e)]); s = e }
  return out
}

async function pool(items, n, fn) {
  const out = new Array(items.length)
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k) }
  }))
  return out
}

const FB_METRICS = {
  reach: ['page_impressions_unique'],
  views: ['page_media_view', 'page_impressions'],
  engagements: ['page_post_engagements'],
  video_views: ['page_video_views'],
  new_follows: ['page_daily_follows_unique', 'page_fan_adds_unique'],
  page_views: ['page_views_total'],
}

// One metric (first name Meta accepts), daily, over the range.
async function fbDaily(pageId, names, start, end, token) {
  for (const name of names) {
    try {
      const byDay = {}
      for (const [since, until] of windows(start, end, 90)) {
        const r = await graph(`/${pageId}/insights`, { params: { metric: name, period: 'day', since: unix(since), until: unix(until) }, token, platform: 'facebook' })
        for (const v of r.data?.[0]?.values || []) {
          // end_time is the end of the day it counts (next midnight, Pacific).
          const day = dstr(new Date(v.end_time).getTime() - DAY_MS / 2)
          byDay[day] = (byDay[day] || 0) + (Number(v.value) || 0)
        }
      }
      return { name, byDay }
    } catch (e) { if (e.scope || !/metric|valid|deprecat|support/i.test(e.message)) throw e }
  }
  return null
}

async function fbAccount(page, start, end) {
  const out = { followers: null, totals: {}, daily: {}, metrics: {}, posts: [], errors: [] }
  let token
  try { token = await pageToken(page.id) } catch (e) { out.errors.push(e.message); return out }
  try {
    const p = await graph(`/${page.id}`, { params: { fields: 'followers_count,fan_count' }, token, platform: 'facebook' })
    out.followers = p.followers_count ?? p.fan_count ?? null
  } catch (e) { out.errors.push(e.message) }
  await Promise.all(Object.entries(FB_METRICS).map(async ([key, names]) => {
    try {
      const r = await fbDaily(page.id, names, start, end, token)
      if (!r) return
      out.metrics[key] = r.name
      out.totals[key] = Object.values(r.byDay).reduce((a, b) => a + b, 0)
      for (const [day, v] of Object.entries(r.byDay)) (out.daily[day] ||= {})[key] = v
    } catch (e) { out.errors.push(`${key}: ${e.message}`) }
  }))
  try {
    const base = 'id,message,created_time,permalink_url,full_picture,status_type,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)'
    const since = unix(start); const until = unix(end) + 86400
    let r
    try { r = await graph(`/${page.id}/published_posts`, { params: { fields: base + ',insights.metric(post_impressions_unique,post_clicks){name,values}', since, until, limit: 100 }, token, platform: 'facebook' }) }
    catch { r = await graph(`/${page.id}/published_posts`, { params: { fields: base, since, until, limit: 100 }, token, platform: 'facebook' }) }
    out.posts = (r.data || []).map(x => {
      const ins = Object.fromEntries((x.insights?.data || []).map(m => [m.name, m.values?.[0]?.value]))
      const reactions = x.reactions?.summary?.total_count || 0
      const comments = x.comments?.summary?.total_count || 0
      const shares = x.shares?.count || 0
      return {
        platform: 'facebook', id: x.id, date: x.created_time, caption: x.message || '', permalink: x.permalink_url, thumb: x.full_picture || null,
        type: x.status_type || 'post', reach: ins.post_impressions_unique ?? null, clicks: ins.post_clicks ?? null,
        likes: reactions, comments, shares, saves: null, views: null, interactions: reactions + comments + shares,
      }
    })
  } catch (e) { out.errors.push(`posts: ${e.message}`) }
  return out
}

const IG_TOTALS = ['reach', 'views', 'accounts_engaged', 'total_interactions', 'likes', 'comments', 'shares', 'saves', 'profile_links_taps', 'follows_and_unfollows']

async function igAccount(page, start, end) {
  const out = { username: page.ig_username, followers: null, totals: {}, daily: {}, posts: [], errors: [] }
  const token = await pageToken(page.id).catch(() => systemToken())
  const ig = page.ig_user_id
  try {
    const a = await graph(`/${ig}`, { params: { fields: 'followers_count,media_count,username' }, token, platform: 'instagram' })
    out.followers = a.followers_count ?? null
    out.username = a.username || out.username
  } catch (e) { out.errors.push(e.message) }
  const wins = windows(start, end, 30)
  await Promise.all(IG_TOTALS.map(async (metric) => {
    try {
      let total = 0
      for (const [since, until] of wins) {
        const r = await graph(`/${ig}/insights`, { params: { metric, period: 'day', metric_type: 'total_value', since: unix(since), until: unix(until) }, token, platform: 'instagram' })
        const tv = r.data?.[0]?.total_value
        if (metric === 'follows_and_unfollows') {
          const bd = tv?.breakdowns?.[0]?.results || []
          total += bd.filter(b => (b.dimension_values || []).includes('FOLLOWER')).reduce((a, b) => a + (b.value || 0), 0) || (tv?.value || 0)
        } else total += Number(tv?.value) || 0
      }
      out.totals[metric === 'follows_and_unfollows' ? 'follows' : metric] = total
    } catch (e) { if (e.scope) out.errors.push(e.message) }
  }))
  try {
    for (const [since, until] of wins) {
      const r = await graph(`/${ig}/insights`, { params: { metric: 'reach', period: 'day', since: unix(since), until: unix(until) }, token, platform: 'instagram' })
      for (const v of r.data?.[0]?.values || []) {
        const day = dstr(new Date(v.end_time).getTime() - DAY_MS / 2)
        ;(out.daily[day] ||= {}).reach = Number(v.value) || 0
      }
    }
  } catch { /* the daily line is optional */ }
  try {
    const media = []
    let r = await graph(`/${ig}/media`, { params: { fields: 'id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count', since: unix(start), until: unix(end) + 86400, limit: 100 }, token, platform: 'instagram' })
    media.push(...(r.data || []))
    out.posts = await pool(media.slice(0, 100), 6, async (m) => {
      const kind = m.media_product_type === 'REELS' ? 'reel' : m.media_product_type === 'STORY' ? 'story' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : 'post'
      const row = {
        platform: 'instagram', id: m.id, date: m.timestamp, caption: m.caption || '', permalink: m.permalink, type: kind,
        thumb: m.thumbnail_url || (m.media_type === 'VIDEO' ? null : m.media_url) || null,
        likes: m.like_count ?? 0, comments: m.comments_count ?? 0, shares: null, saves: null, reach: null, views: null, interactions: null, clicks: null,
      }
      try {
        const ins = await graph(`/${m.id}/insights`, { params: { metric: kind === 'story' ? 'reach,views,replies' : 'reach,views,saved,shares,total_interactions' }, token, platform: 'instagram' })
        for (const x of ins.data || []) {
          const v = x.values?.[0]?.value ?? x.total_value?.value
          if (x.name === 'saved') row.saves = v; else if (x.name === 'total_interactions') row.interactions = v; else row[x.name] = v
        }
      } catch { /* older media may not have insights */ }
      if (row.interactions == null) row.interactions = (row.likes || 0) + (row.comments || 0) + (row.shares || 0) + (row.saves || 0)
      return row
    })
  } catch (e) { out.errors.push(`posts: ${e.message}`) }
  return out
}

const analyticsCache = new Map()
async function analytics({ start, end, clubs = [] }) {
  const key = `${start}|${end}|${clubs.join(',')}`
  const hit = analyticsCache.get(key)
  if (hit && Date.now() - hit.at < 15 * 60 * 1000) return hit.value
  const { pages, warnings } = await accounts()
  const picked = pages.filter(p => !clubs.length || clubs.includes(p.location_slug))
  const rows = await pool(picked, 3, async (page) => {
    const [fb, ig] = await Promise.all([
      fbAccount(page, start, end).catch(e => ({ errors: [e.message], totals: {}, daily: {}, posts: [] })),
      page.ig_user_id ? igAccount(page, start, end).catch(e => ({ errors: [e.message], totals: {}, daily: {}, posts: [] })) : null,
    ])
    return { page_id: page.id, page_name: page.name, location_slug: page.location_slug, ig_username: page.ig_username, fb, ig }
  })
  const posts = []
  for (const a of rows) {
    for (const p of a.fb.posts || []) posts.push({ ...p, account: a.page_name, location_slug: a.location_slug })
    for (const p of a.ig?.posts || []) posts.push({ ...p, account: '@' + (a.ig.username || a.ig_username || 'instagram'), location_slug: a.location_slug })
    delete a.fb.posts
    if (a.ig) delete a.ig.posts
  }
  const value = { start, end, generated_at: new Date().toISOString(), accounts: rows, posts, warnings }
  analyticsCache.set(key, { at: Date.now(), value })
  return value
}

// ---------- Media ----------

function publicUrl(path) {
  return supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

const ALLOWED = /^(image\/(jpeg|png|webp|heic|heif)|video\/(mp4|quicktime))$/i
const MAX_IMAGE = 30 * 1024 * 1024
const MAX_VIDEO = 500 * 1024 * 1024

// Signed upload URLs so the browser sends files straight to storage; big
// videos never pass through this server.
async function signUploads(files, folder) {
  if (!Array.isArray(files) || !files.length) { const e = new Error('No files'); e.status = 400; throw e }
  if (files.length > S.CAROUSEL_MAX) { const e = new Error('At most 10 files at a time'); e.status = 400; throw e }
  const out = []
  for (const f of files) {
    const type = String(f.type || '')
    const size = Number(f.size || 0)
    if (!ALLOWED.test(type)) { const e = new Error(`${f.name || 'A file'} is not a photo or MP4/MOV video`); e.status = 400; throw e }
    const video = /^video\//.test(type)
    if (size > (video ? MAX_VIDEO : MAX_IMAGE)) { const e = new Error(`${f.name || 'A file'} is too big (max ${video ? '500' : '30'} MB)`); e.status = 400; throw e }
    const ext = video ? (/quicktime/i.test(type) ? 'mov' : 'mp4') : (/png/i.test(type) ? 'png' : /webp/i.test(type) ? 'webp' : 'jpg')
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
    const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(path)
    if (error) throw error
    out.push({ path, signedUrl: data.signedUrl, url: publicUrl(path), type: video ? 'video' : 'image' })
  }
  return out
}

async function removeMedia(paths) {
  const list = (paths || []).filter(Boolean)
  if (list.length) await supabaseAdmin.storage.from(BUCKET).remove(list).catch(() => {})
}

module.exports = {
  ready, accounts, analytics, publishPost, claim, tick, startSocialWorker, refreshStats, signUploads, removeMedia, publicUrl, BUCKET,
}
