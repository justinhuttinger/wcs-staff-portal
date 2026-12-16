// Rules for Facebook + Instagram posts made in Marketing → Social. Pure, so the
// portal, the upload link and the publisher all judge a post the same way.
//
// Instagram is the strict one: images must be JPEG (the upload page converts
// them), feed images must sit between 4:5 and 1.91:1, carousels hold 2-10
// items, captions stop at 2,200 characters and 30 hashtags, and every post
// needs media. Facebook takes almost anything, including text-only posts.
'use strict'

const PLATFORMS = ['facebook', 'instagram']
const POST_TYPES = ['feed', 'reel', 'story', 'carousel', 'text']
const STATUSES = ['draft', 'in_review', 'approved', 'scheduled', 'publishing', 'posted', 'partial', 'failed', 'cancelled']
// Posts in these states can still be changed; the rest have gone (or are going) out.
const EDITABLE = new Set(['draft', 'in_review', 'approved', 'scheduled', 'failed', 'cancelled'])

const IG_CAPTION_MAX = 2200
const IG_HASHTAG_MAX = 30
const FB_CAPTION_MAX = 63206
const CAROUSEL_MIN = 2
const CAROUSEL_MAX = 10
const FEED_RATIO_MIN = 0.8   // 4:5
const FEED_RATIO_MAX = 1.91  // 1.91:1

const isVideo = m => m && (m.type === 'video' || /^video\//.test(String(m.mime || '')))
const isImage = m => m && !isVideo(m)

function hashtagCount(text) {
  return (String(text || '').match(/(^|\s)#[^\s#]+/g) || []).length
}

// Problems that stop a post going out, as plain sentences. An empty list
// means it can be scheduled.
function postProblems(p) {
  const out = []
  const platforms = (p.platforms || []).filter(x => PLATFORMS.includes(x))
  const media = Array.isArray(p.media) ? p.media : []
  const type = p.post_type || 'feed'
  const caption = String(p.caption || '')
  const fb = platforms.includes('facebook')
  const ig = platforms.includes('instagram')

  if (!platforms.length) out.push('Pick Facebook, Instagram or both.')
  if (!POST_TYPES.includes(type)) out.push('Pick a post type.')
  if (fb && !p.page_id) out.push('Pick the Facebook Page to post to.')
  if (ig && !p.ig_user_id) out.push('This Page has no Instagram account linked, so it cannot post to Instagram.')

  if (type === 'text') {
    if (ig) out.push('Instagram needs a photo or video. Text-only posts go to Facebook only.')
    if (!caption.trim() && !p.link) out.push('Write something to post.')
    if (media.length) out.push('Text posts have no media. Pick Feed to post photos.')
  } else if (!media.length) {
    out.push(type === 'reel' ? 'Add a video.' : 'Add a photo or video.')
  }

  if (type === 'reel') {
    if (media.length > 1) out.push('A reel is one video.')
    if (media.length && !isVideo(media[0])) out.push('A reel needs a video, not a photo.')
    const d = Number(media[0]?.duration || 0)
    if (d && d < 3) out.push('Reels must be at least 3 seconds long.')
    if (d && d > 900) out.push('Reels can be at most 15 minutes long.')
  }
  if (type === 'story') {
    if (media.length > 1) out.push('A story is one photo or video. Make one story per item.')
    const d = Number(media[0]?.duration || 0)
    if (isVideo(media[0]) && d > 60) out.push('Story videos can be at most 60 seconds long.')
  }
  if (type === 'carousel') {
    if (media.length < CAROUSEL_MIN) out.push('A carousel needs at least 2 photos or videos.')
    if (media.length > CAROUSEL_MAX) out.push('A carousel holds at most 10 photos or videos.')
    if (fb && media.some(isVideo)) out.push('Facebook carousels here are photos only. Remove the videos or post them to Instagram only.')
  }
  if (type === 'feed' && media.length > 1) {
    if (ig) out.push('Instagram feed posts take one item. Pick Carousel for several.')
    if (media.some(isVideo)) out.push('Post one video at a time.')
  }

  if (ig && (type === 'feed' || type === 'carousel')) {
    media.forEach((m, i) => {
      if (!isImage(m) || !m.width || !m.height) return
      const r = m.width / m.height
      if (r < FEED_RATIO_MIN - 0.005 || r > FEED_RATIO_MAX + 0.005) {
        out.push(`${media.length > 1 ? `Item ${i + 1}` : 'The photo'} is ${m.width}×${m.height}. Instagram feed photos must be between 4:5 (tall) and 1.91:1 (wide). Crop it first.`)
      }
    })
  }
  if (ig && media.some(m => isImage(m) && m.mime && !/jpe?g/i.test(m.mime))) {
    out.push('Instagram only takes JPEG photos. Upload the photo again so it is converted.')
  }

  if (ig) {
    if (caption.length > IG_CAPTION_MAX) out.push(`Instagram captions stop at ${IG_CAPTION_MAX.toLocaleString()} characters (this one is ${caption.length.toLocaleString()}).`)
    if (hashtagCount(caption) > IG_HASHTAG_MAX) out.push(`Instagram allows ${IG_HASHTAG_MAX} hashtags (this has ${hashtagCount(caption)}).`)
  }
  if (fb && caption.length > FB_CAPTION_MAX) out.push('That caption is too long for Facebook.')
  if (p.link && !/^https?:\/\/\S+$/i.test(String(p.link))) out.push('The link must start with http:// or https://.')
  if (p.link && ig && !fb) out.push('Instagram posts cannot carry a link. Put it in the caption or your bio.')
  if (type === 'story' && String(p.first_comment || '').trim()) out.push('Stories cannot have a first comment.')
  return out
}

// What Instagram's API calls each item. A single video in the feed goes out
// as a reel: Instagram retired plain feed video.
function igPlan(p) {
  const media = p.media || []
  const type = p.post_type || 'feed'
  if (type === 'story') {
    const m = media[0]
    return { kind: 'single', item: isVideo(m) ? { media_type: 'STORIES', video_url: m.url } : { media_type: 'STORIES', image_url: m.url } }
  }
  if (type === 'carousel') {
    return {
      kind: 'carousel',
      children: media.map(m => (isVideo(m) ? { media_type: 'VIDEO', video_url: m.url, is_carousel_item: true } : { image_url: m.url, is_carousel_item: true })),
    }
  }
  const m = media[0]
  if (isVideo(m)) return { kind: 'single', item: { media_type: 'REELS', video_url: m.url, share_to_feed: true } }
  return { kind: 'single', item: { image_url: m.url } }
}

// Which Facebook endpoint a post goes through.
function fbPlan(p) {
  const media = p.media || []
  const type = p.post_type || 'feed'
  if (type === 'text' || !media.length) return { kind: 'text' }
  if (type === 'story') return { kind: isVideo(media[0]) ? 'video_story' : 'photo_story' }
  if (type === 'reel') return { kind: 'reel' }
  if (media.length === 1) return { kind: isVideo(media[0]) ? 'video' : 'photo' }
  return { kind: 'multi_photo' }
}

// Overall status once each platform has been tried.
function finalStatus(platforms, results) {
  const ok = platforms.filter(pl => results[pl] && results[pl].id)
  if (ok.length === platforms.length) return 'posted'
  return ok.length ? 'partial' : 'failed'
}

// Media submitted through an upload link must sit under that assignment's own
// folder, so one link cannot attach someone else's files.
function cleanMedia(list, prefix, max = CAROUSEL_MAX) {
  if (!Array.isArray(list)) return []
  return list.slice(0, max).map(m => ({
    path: String(m.path || ''),
    url: String(m.url || ''),
    type: m.type === 'video' ? 'video' : 'image',
    mime: String(m.mime || '').slice(0, 60),
    width: Number.isFinite(Number(m.width)) ? Math.round(Number(m.width)) : null,
    height: Number.isFinite(Number(m.height)) ? Math.round(Number(m.height)) : null,
    duration: Number.isFinite(Number(m.duration)) ? Math.round(Number(m.duration) * 10) / 10 : null,
    name: String(m.name || '').slice(0, 120),
  })).filter(m => m.path && (!prefix || m.path.startsWith(prefix)) && !m.path.includes('..'))
}

// Extra uploads kept on a post to choose from.
const OPTIONS_MAX = 30

// Where newly sent files go. A carousel takes them in order (up to 10, the
// rest become options). Any single-item post keeps what it has, takes the
// first file only if it has nothing yet, and keeps the others as options to
// pick from: several photos never turn it into a carousel on their own.
function splitUploads(postType, media, options, incoming) {
  const cur = [...(media || [])]
  const opts = [...(options || [])]
  if (postType === 'carousel') {
    const all = [...cur, ...incoming]
    return { media: all.slice(0, CAROUSEL_MAX), options: [...opts, ...all.slice(CAROUSEL_MAX)].slice(0, OPTIONS_MAX) }
  }
  const rest = [...incoming]
  if (!cur.length && rest.length) cur.push(rest.shift())
  return { media: cur, options: [...opts, ...rest].slice(0, OPTIONS_MAX) }
}

module.exports = {
  OPTIONS_MAX, splitUploads,
  PLATFORMS, POST_TYPES, STATUSES, EDITABLE, IG_CAPTION_MAX, IG_HASHTAG_MAX, CAROUSEL_MAX,
  isVideo, hashtagCount, postProblems, igPlan, fbPlan, finalStatus, cleanMedia,
}
