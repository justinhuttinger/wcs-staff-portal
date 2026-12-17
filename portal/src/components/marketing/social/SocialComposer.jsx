// Compose, review or inspect one Facebook / Instagram post. Opens full screen
// with the form on the left and a phone preview on the right.
//
// The same screen covers every state: a new post, a draft, a submission
// waiting for review (Approve & schedule / Decline), a scheduled post, a
// failed one (Retry) and a posted one (links + stats, read-only).
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { marketingSocial, marketingHub } from '../../../lib/api'
import { postProblems, hashtagCount, IG_CAPTION_MAX } from '../../../lib/socialRules'
import { prepareFile, uploadPrepared, cropFromUrl, ratioProblem, POST_TYPES } from '../../../lib/socialMedia'
import { inputCls, btnPrimary, btnGhost, cardCls, ErrorNote, Field } from '../ui'

const pad = n => String(n).padStart(2, '0')
export function toLocalInput(d) {
  const x = new Date(d)
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`
}
export function defaultWhen(day) {
  const d = day ? new Date(day + 'T10:00:00') : new Date(Date.now() + 60 * 60 * 1000)
  if (!day) d.setMinutes(0, 0, 0)
  return toLocalInput(d)
}

export const STATUS_LABEL = {
  draft: 'Draft', in_review: 'Needs review', approved: 'Approved', scheduled: 'Scheduled', publishing: 'Posting…',
  posted: 'Posted', partial: 'Partly posted', failed: 'Failed', cancelled: 'Declined',
}
export const STATUS_TONE = {
  draft: 'bg-bg text-text-muted border-border', in_review: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-sky-50 text-sky-800 border-sky-200', scheduled: 'bg-sky-50 text-sky-800 border-sky-200',
  publishing: 'bg-violet-50 text-violet-800 border-violet-200', posted: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  partial: 'bg-amber-50 text-amber-800 border-amber-200', failed: 'bg-red-50 text-red-700 border-red-200',
  cancelled: 'bg-bg text-text-muted border-border',
}
export function StatusPill({ status }) {
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${STATUS_TONE[status] || STATUS_TONE.draft}`}>{STATUS_LABEL[status] || status}</span>
}

export function PlatformIcons({ platforms = [], size = 14 }) {
  return (
    <span className="inline-flex items-center gap-1" aria-label={platforms.join(' and ')}>
      {platforms.includes('facebook') && (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1877F2" /><path fill="#fff" d="M13.4 19v-6h2l.3-2.4h-2.3V9.1c0-.7.2-1.1 1.2-1.1h1.2V5.9c-.2 0-1-.1-1.8-.1-1.8 0-3 1.1-3 3.1v1.8H9V13h2v6h2.4Z" /></svg>
      )}
      {platforms.includes('instagram') && (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="igg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#FEDA75" /><stop offset=".5" stopColor="#D62976" /><stop offset="1" stopColor="#4F5BD5" /></linearGradient></defs><rect width="24" height="24" rx="6" fill="url(#igg)" /><rect x="6" y="6" width="12" height="12" rx="3.5" fill="none" stroke="#fff" strokeWidth="1.6" /><circle cx="12" cy="12" r="2.8" fill="none" stroke="#fff" strokeWidth="1.6" /><circle cx="15.6" cy="8.4" r=".9" fill="#fff" /></svg>
      )}
    </span>
  )
}

export function Thumb({ m, className = 'w-12 h-12' }) {
  if (!m) return <div className={`${className} rounded-md bg-bg border border-border flex items-center justify-center text-[10px] text-text-muted`}>Text</div>
  return m.type === 'video'
    ? <div className={`${className} rounded-md bg-black overflow-hidden relative`}><video src={m.url} muted preload="metadata" className="w-full h-full object-cover" /><span className="absolute bottom-0.5 right-1 text-[9px] text-white font-bold">▶</span></div>
    : <img src={m.url} alt="" loading="lazy" className={`${className} rounded-md object-cover bg-bg`} />
}

// ---------- Preview ----------

function Preview({ post, page }) {
  const [platform, setPlatform] = useState(post.platforms.includes('instagram') ? 'instagram' : 'facebook')
  const [idx, setIdx] = useState(0)
  useEffect(() => { if (!post.platforms.includes(platform) && post.platforms.length) setPlatform(post.platforms[0]) }, [post.platforms, platform])
  useEffect(() => { setIdx(0) }, [post.media.length])
  const m = post.media[idx] || post.media[0]
  const name = platform === 'instagram' ? (page?.ig_username || 'instagram') : (page?.name || 'Facebook Page')
  const caption = post.caption || ''
  const tall = post.post_type === 'story' || post.post_type === 'reel'
  const mediaBox = m ? (
    m.type === 'video'
      ? <video key={m.url} src={m.url} controls muted playsInline className="w-full h-full object-cover bg-black" />
      : <img src={m.url} alt="" className="w-full h-full object-cover" />
  ) : null
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        {post.platforms.map(p => (
          <button key={p} type="button" onClick={() => setPlatform(p)}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${platform === p ? 'bg-text-primary text-white border-text-primary' : 'bg-surface border-border text-text-muted'}`}>
            {p === 'instagram' ? 'Instagram' : 'Facebook'}
          </button>
        ))}
      </div>
      <div className="mx-auto w-[300px] rounded-[28px] border-[6px] border-black bg-white overflow-hidden shadow-xl text-[12px] text-black">
        {tall ? (
          <div className="relative bg-black" style={{ aspectRatio: '9 / 16' }}>
            {mediaBox || <div className="absolute inset-0 flex items-center justify-center text-white/60">Add a video or photo</div>}
            <div className="absolute top-2 left-2 right-2 flex items-center gap-2 text-white text-[11px] font-semibold drop-shadow">
              <span className="w-6 h-6 rounded-full bg-white/30" />{name}
            </div>
            {post.post_type === 'reel' && caption && <p className="absolute bottom-3 left-3 right-10 text-white text-[11px] line-clamp-2 drop-shadow">{caption}</p>}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 px-3 py-2">
              {(platform === 'instagram' ? page?.ig_picture : page?.picture)
                ? <img src={platform === 'instagram' ? page.ig_picture : page.picture} alt="" className="w-7 h-7 rounded-full object-cover" />
                : <span className="w-7 h-7 rounded-full bg-neutral-200" />}
              <div className="leading-tight"><div className="font-semibold">{name}</div>{platform === 'facebook' && <div className="text-[10px] text-neutral-500">Just now · 🌐</div>}</div>
            </div>
            {platform === 'facebook' && caption && <p className="px-3 pb-2 whitespace-pre-wrap line-clamp-4">{caption}</p>}
            {post.post_type !== 'text' && (
              <div className="relative bg-neutral-100" style={{ aspectRatio: m?.width && m?.height ? `${Math.max(0.8, Math.min(1.91, m.width / m.height))}` : '1 / 1' }}>
                {mediaBox || <div className="absolute inset-0 flex items-center justify-center text-neutral-400">Add a photo or video</div>}
                {post.media.length > 1 && (
                  <>
                    <span className="absolute top-2 right-2 bg-black/60 text-white text-[10px] rounded-full px-2 py-0.5">{idx + 1}/{post.media.length}</span>
                    <button type="button" aria-label="Previous" onClick={() => setIdx(i => Math.max(0, i - 1))} className="absolute left-1 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white/80">‹</button>
                    <button type="button" aria-label="Next" onClick={() => setIdx(i => Math.min(post.media.length - 1, i + 1))} className="absolute right-1 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white/80">›</button>
                  </>
                )}
              </div>
            )}
            {platform === 'facebook' && post.link && post.post_type === 'text' && (
              <div className="mx-3 mb-2 border border-neutral-200 rounded-md px-2 py-1.5 text-[11px] text-neutral-500 truncate">{post.link}</div>
            )}
            {platform === 'instagram' ? (
              <div className="px-3 py-2">
                <div className="flex gap-3 text-base mb-1" aria-hidden="true">♡ 💬 ➤</div>
                {caption && <p className="whitespace-pre-wrap line-clamp-3"><span className="font-semibold mr-1">{name}</span>{caption}</p>}
                {post.first_comment && <p className="text-neutral-500 mt-1 line-clamp-1"><span className="font-semibold text-black mr-1">{name}</span>{post.first_comment}</p>}
              </div>
            ) : (
              <div className="flex justify-around border-t border-neutral-200 py-1.5 text-neutral-500 text-[11px]"><span>👍 Like</span><span>💬 Comment</span><span>↗ Share</span></div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// ---------- Media editor ----------

function MediaEditor({ media, onChange, postType, igOn, busy, setBusy, setError }) {
  const fileRef = useRef(null)
  const [progress, setProgress] = useState(null)
  const [drag, setDrag] = useState(false)
  const accept = postType === 'reel' ? 'video/mp4,video/quicktime' : 'image/*,video/mp4,video/quicktime'

  const add = async (files) => {
    const list = Array.from(files || [])
    if (!list.length) return
    setError(''); setBusy(true)
    try {
      const prepared = []
      for (const f of list.slice(0, 10)) prepared.push(await prepareFile(f))
      setProgress(prepared.map(() => 0))
      const items = await uploadPrepared(prepared, marketingSocial.signMedia, (i, f) => setProgress(p => p && p.map((x, j) => (j === i ? f : x))))
      const single = postType === 'reel' || postType === 'story'
      onChange(single ? items.slice(0, 1) : [...media, ...items].slice(0, 10))
    } catch (e) { setError(e.message) } finally { setBusy(false); setProgress(null) }
  }
  const move = (i, d) => { const n = [...media]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  const crop = async (i, ratio) => {
    setError(''); setBusy(true)
    try {
      const p = await cropFromUrl(media[i].url, ratio, media[i].name || 'photo.jpg')
      const [item] = await uploadPrepared([p], marketingSocial.signMedia)
      onChange(media.map((m, j) => (j === i ? item : m)))
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  if (postType === 'text') return <p className="text-xs text-text-muted">Text posts have no photo or video.</p>
  return (
    <div>
      {media.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {media.map((m, i) => {
            const rp = igOn && (postType === 'feed' || postType === 'carousel') ? ratioProblem(m) : null
            return (
              <div key={m.path} className="w-28">
                <div className="relative">
                  <Thumb m={m} className="w-28 h-28" />
                  <button type="button" onClick={() => onChange(media.filter((_, j) => j !== i))} aria-label="Remove"
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white text-sm leading-none">×</button>
                  {media.length > 1 && <span className="absolute bottom-1 left-1 bg-black/60 text-white text-[10px] rounded px-1">{i + 1}</span>}
                </div>
                <div className="flex items-center justify-between mt-1 text-[10px] text-text-muted">
                  <span>{m.width && m.height ? `${m.width}×${m.height}` : ''}{m.duration ? ` · ${Math.round(m.duration)}s` : ''}</span>
                  {media.length > 1 && <span className="flex gap-0.5">
                    <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="px-1 disabled:opacity-30" aria-label="Move left">‹</button>
                    <button type="button" disabled={i === media.length - 1} onClick={() => move(i, 1)} className="px-1 disabled:opacity-30" aria-label="Move right">›</button>
                  </span>}
                </div>
                {rp && <button type="button" disabled={busy} onClick={() => crop(i, rp.fix)} title={rp.label}
                  className="mt-0.5 w-full text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1 py-0.5">{rp.action}</button>}
              </div>
            )
          })}
        </div>
      )}
      <div onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files) }}
        className={`rounded-lg border-2 border-dashed px-4 py-5 text-center text-sm ${drag ? 'border-wcs-red bg-wcs-red/5' : 'border-border bg-bg'}`}>
        {progress ? (
          <div className="space-y-1">{progress.map((f, i) => <div key={i} className="h-1.5 rounded bg-border overflow-hidden"><div className="h-full bg-wcs-red transition-all" style={{ width: `${Math.round(f * 100)}%` }} /></div>)}<p className="text-xs text-text-muted">Uploading…</p></div>
        ) : (
          <>
            <p className="text-text-muted">Drop {postType === 'reel' ? 'a video' : 'photos or videos'} here, or</p>
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={`${btnGhost} mt-2`}>Choose files</button>
            <p className="text-[11px] text-text-muted mt-2">Photos are converted to JPEG for Instagram. Videos: MP4 or MOV up to 500 MB.</p>
          </>
        )}
        <input ref={fileRef} type="file" hidden multiple={postType === 'carousel' || postType === 'feed'} accept={accept}
          onChange={e => { add(e.target.files); e.target.value = '' }} />
      </div>
    </div>
  )
}

// ---------- Caption helper ----------

function CaptionAssist({ onPick }) {
  const [open, setOpen] = useState(false)
  const [topic, setTopic] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [options, setOptions] = useState([])
  const run = async () => {
    setBusy(true); setErr('')
    try {
      const r = await marketingHub.generateCopy({ format: 'instagram_caption', brief: { topic }, variations: 3 })
      setOptions(r.generation?.output?.variations || [])
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="text-xs font-semibold text-wcs-red hover:underline">Write with Claude</button>
  return (
    <div className="mt-2 rounded-lg border border-border bg-bg p-3">
      <div className="flex gap-2">
        <input value={topic} onChange={e => setTopic(e.target.value)} placeholder="What is the post about? e.g. New Year free week at Salem"
          className={inputCls} onKeyDown={e => { if (e.key === 'Enter' && topic.trim()) run() }} />
        <button type="button" disabled={busy || !topic.trim()} onClick={run} className={btnPrimary}>{busy ? 'Writing…' : 'Write'}</button>
        <button type="button" onClick={() => setOpen(false)} className={btnGhost}>Close</button>
      </div>
      {err && <p className="text-xs text-wcs-red mt-2">{err}</p>}
      {options.map((o, i) => {
        const text = [o.caption, (o.hashtags || []).map(h => '#' + String(h).replace(/^#/, '')).join(' ')].filter(Boolean).join('\n\n')
        return (
          <button key={i} type="button" onClick={() => { onPick(text); setOpen(false) }}
            className="block w-full text-left mt-2 rounded-md border border-border bg-surface p-2 text-xs whitespace-pre-wrap hover:border-wcs-red">{text}</button>
        )
      })}
      <p className="text-[11px] text-text-muted mt-2">Uses your default brand voice. Click an option to use it.</p>
    </div>
  )
}

// ---------- Composer ----------

// Extra photos/videos sent for this post. For a single-photo post you pick
// the one to use; the one it replaces goes back into the options.
function Options({ post, from, onChange }) {
  const single = post.post_type !== 'carousel'
  const opts = post.options
  const use = (i) => {
    const pick = opts[i]
    const rest = opts.filter((_, j) => j !== i)
    if (single) onChange({ media: [pick], options: [...post.media, ...rest], post_type: post.post_type === 'text' ? 'feed' : post.post_type })
    else if (post.media.length < 10) onChange({ media: [...post.media, pick], options: rest })
  }
  const allAsCarousel = () => {
    const all = [...post.media, ...opts]
    onChange({ post_type: 'carousel', media: all.slice(0, 10), options: all.slice(10) })
  }
  return (
    <div className="mt-4 pt-4 border-t border-border">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
        <p className="text-sm font-semibold text-text-primary">
          {from ? `${from} sent` : 'You have'} {opts.length} more {opts.length === 1 ? 'option' : 'options'}
        </p>
        {single && post.post_type !== 'reel' && post.post_type !== 'story' && opts.every(m => m.type === 'image') && (
          <button type="button" onClick={allAsCarousel} className="text-xs font-semibold text-wcs-red hover:underline">Post them all as a carousel</button>
        )}
      </div>
      <p className="text-xs text-text-muted mb-2">
        {single ? 'Tap the one you like best to post it instead. Options you don\'t use are never posted.' : 'Tap one to add it to the carousel. Options you don\'t use are never posted.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {opts.map((m, i) => (
          <div key={m.path} className="w-28">
            <button type="button" onClick={() => use(i)} title={single ? 'Use this one' : 'Add to carousel'}
              className="group relative block w-28 h-28 rounded-lg overflow-hidden ring-2 ring-transparent hover:ring-wcs-red focus-visible:ring-wcs-red">
              <Thumb m={m} className="w-28 h-28" />
              <span className="absolute inset-x-0 bottom-0 bg-black/70 text-white text-[11px] font-semibold py-1 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                {single ? 'Use this one' : '+ Add'}
              </span>
            </button>
            <button type="button" onClick={() => onChange({ options: opts.filter((_, j) => j !== i) })}
              className="mt-1 w-full text-[10px] text-text-muted hover:text-wcs-red">Remove</button>
          </div>
        ))}
      </div>
    </div>
  )
}

const blank = (pages, day) => {
  const page = pages[0]
  return {
    location_slug: page?.location_slug || 'all', page_id: page?.id || '', page_name: page?.name || '',
    ig_user_id: page?.ig_user_id || '', ig_username: page?.ig_username || '',
    platforms: page?.ig_user_id ? ['facebook', 'instagram'] : ['facebook'],
    title: '', post_type: 'feed', caption: '', first_comment: '', link: '', media: [], options: [], when: defaultWhen(day),
  }
}

export default function SocialComposer({ post: existing, accounts, startDay, onClose, onSaved }) {
  const pages = accounts?.pages || []
  const [post, setPost] = useState(() => (existing
    ? { ...existing, title: existing.title || '', caption: existing.caption || '', first_comment: existing.first_comment || '', link: existing.link || '', media: existing.media || [], options: existing.options || [],
        when: existing.scheduled_at ? toLocalInput(existing.scheduled_at) : defaultWhen() }
    : blank(pages, startDay)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [declining, setDeclining] = useState(false)
  const [note, setNote] = useState('')
  // A new post saved so it can have an upload link keeps being edited here.
  const [draftId, setDraftId] = useState(null)
  const set = (k, v) => setPost(p => ({ ...p, [k]: v }))

  // A submission from an upload link has no Page yet: pick the club's.
  useEffect(() => {
    if (post.page_id || !pages.length) return
    const match = pages.find(p => p.location_slug === post.location_slug) || pages[0]
    if (match) setPost(p => ({ ...p, page_id: match.id, page_name: match.name, ig_user_id: match.ig_user_id || '', ig_username: match.ig_username || '',
      platforms: match.ig_user_id ? p.platforms : p.platforms.filter(x => x !== 'instagram') }))
  }, [pages, post.page_id, post.location_slug])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !busy) close() }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose, busy, draftId]) // eslint-disable-line react-hooks/exhaustive-deps

  const page = pages.find(p => p.id === post.page_id) || (post.page_id ? { id: post.page_id, name: post.page_name, ig_user_id: post.ig_user_id, ig_username: post.ig_username } : null)
  const status = existing?.status || 'new'
  const locked = ['publishing', 'posted', 'partial'].includes(status)
  const problems = useMemo(() => postProblems(post), [post])
  const igOn = post.platforms.includes('instagram')
  const fbOn = post.platforms.includes('facebook')

  const pickPage = (id) => {
    const p = pages.find(x => x.id === id)
    if (!p) return
    setPost(cur => ({
      ...cur, page_id: p.id, page_name: p.name, ig_user_id: p.ig_user_id || '', ig_username: p.ig_username || '',
      location_slug: p.location_slug || cur.location_slug,
      platforms: p.ig_user_id ? cur.platforms : cur.platforms.filter(x => x !== 'instagram'),
    }))
  }
  const togglePlatform = (pl) => setPost(cur => {
    const on = cur.platforms.includes(pl)
    return { ...cur, platforms: on ? cur.platforms.filter(x => x !== pl) : [...cur.platforms, pl] }
  })
  const pickType = (t) => setPost(cur => ({
    ...cur, post_type: t,
    platforms: t === 'text' ? cur.platforms.filter(x => x !== 'instagram') : cur.platforms,
    // Anything the new type can't hold is kept as an option, never thrown away.
    media: t === 'text' ? [] : (t === 'reel' || t === 'story') ? cur.media.slice(0, 1) : cur.media,
    options: t === 'text' ? [...cur.media, ...cur.options] : (t === 'reel' || t === 'story') ? [...cur.media.slice(1), ...cur.options] : cur.options,
  }))

  const payload = () => ({
    title: post.title,
    location_slug: post.location_slug, page_id: post.page_id, page_name: post.page_name, ig_user_id: post.ig_user_id || null,
    ig_username: post.ig_username || null, platforms: post.platforms, post_type: post.post_type, caption: post.caption,
    first_comment: post.first_comment, link: post.link, media: post.media, options: post.options,
  })
  const whenIso = () => new Date(post.when).toISOString()

  const act = async (fn) => {
    setBusy(true); setError('')
    try { const r = await fn(); onSaved?.(r?.post) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const saved = existing || (draftId ? { id: draftId, status: 'draft' } : null)
  const saveDraft = () => act(() => (saved
    ? marketingSocial.updatePost(saved.id, { ...payload(), scheduled_at: post.when ? whenIso() : null })
    : marketingSocial.createPost({ ...payload(), action: 'draft', scheduled_at: post.when ? whenIso() : null })))
  const schedule = (now) => act(() => (saved
    ? (status === 'scheduled' && !now
      ? marketingSocial.updatePost(saved.id, { ...payload(), scheduled_at: whenIso() })
      : marketingSocial.schedulePost(saved.id, { ...payload(), scheduled_at: whenIso(), now }))
    : marketingSocial.createPost({ ...payload(), action: now ? 'now' : 'schedule', scheduled_at: whenIso() })))
  // Closing after a link was made for a new post still refreshes the planner.
  const close = () => (draftId && !existing ? onSaved?.(null) : onClose())

  // The post's upload link. A new post is saved as a draft first so the link
  // has a post to add the files to.
  const [link, setLink] = useState(null)
  const [linkBusy, setLinkBusy] = useState(false)
  const [linkFor, setLinkFor] = useState({ assignee_name: '', assignee_contact: '', brief: '' })
  const [copied, setCopied] = useState(false)
  async function getLink(extra) {
    setLinkBusy(true); setError('')
    try {
      let id = saved?.id
      if (id) await marketingSocial.updatePost(id, { ...payload(), scheduled_at: post.when ? whenIso() : null })
      else { const r = await marketingSocial.createPost({ ...payload(), action: 'draft', scheduled_at: post.when ? whenIso() : null }); id = r.post.id; setDraftId(id) }
      const r = await marketingSocial.postUploadLink(id, extra)
      setLink(r.assignment)
    } catch (e) { setError(e.message) } finally { setLinkBusy(false) }
  }
  const shareText = (a) => `Hi${a.assignee_name ? ' ' + a.assignee_name.split(' ')[0] : ''}! Can you send photos/videos for "${a.title}"? Upload them here: ${a.upload_url}`
  const copyLink = async () => { try { await navigator.clipboard.writeText(link.upload_url); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { window.prompt('Copy this link', link.upload_url) } }

  const results = existing?.results || {}
  const stats = existing?.stats || {}

  return createPortal(
    <div className="shell-pane fixed inset-0 z-[160] bg-bg flex flex-col" role="dialog" aria-modal="true" aria-label="Social post">
      <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-border bg-surface">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-base font-bold text-text-primary truncate">{post.title || (existing ? (locked ? 'Post' : status === 'in_review' ? 'Review submission' : 'Edit post') : 'New post')}</h2>
          {existing && <StatusPill status={status} />}
        </div>
        <button type="button" onClick={close} disabled={busy} className="text-text-muted hover:text-text-primary text-2xl leading-none" aria-label="Close">×</button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto px-5 py-5 grid lg:grid-cols-[1fr_340px] gap-6">
          <div className="space-y-4 min-w-0">
            <ErrorNote error={error} />
            {existing?.error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 whitespace-pre-wrap">{existing.error}</p>}
            {existing?.submitted_by && (
              <div className={`${cardCls} p-3 text-sm`}>
                <span className="font-semibold">From {existing.submitted_by}</span>
                {existing.submitter_note && <p className="text-text-muted mt-1 whitespace-pre-wrap">“{existing.submitter_note}”</p>}
              </div>
            )}

            <section className={`${cardCls} p-4 space-y-3`}>
              <Field label="Post name" hint="Only for you: shown in the planner and on its upload link, never posted.">
                <input className={inputCls} value={post.title} disabled={locked} maxLength={120} onChange={e => set('title', e.target.value)} placeholder="e.g. Salem turf reveal" />
              </Field>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Page">
                  <select className={inputCls} value={post.page_id} disabled={locked} onChange={e => pickPage(e.target.value)}>
                    {!post.page_id && <option value="">Pick a Page</option>}
                    {pages.map(p => <option key={p.id} value={p.id}>{p.name}{p.ig_username ? ` · @${p.ig_username}` : ''}</option>)}
                  </select>
                </Field>
                <Field label="Post to">
                  <div className="flex gap-2">
                    {['facebook', 'instagram'].map(pl => {
                      const disabled = locked || (pl === 'instagram' && (!page?.ig_user_id || post.post_type === 'text'))
                      const on = post.platforms.includes(pl)
                      return (
                        <button key={pl} type="button" disabled={disabled} onClick={() => togglePlatform(pl)} aria-pressed={on}
                          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-sm font-semibold disabled:opacity-40 ${on ? 'border-text-primary bg-text-primary text-white' : 'border-border bg-surface text-text-muted'}`}>
                          <PlatformIcons platforms={[pl]} />{pl === 'facebook' ? 'Facebook' : 'Instagram'}
                        </button>
                      )
                    })}
                  </div>
                </Field>
              </div>
              {page && !page.ig_user_id && <p className="text-[11px] text-text-muted">This Page has no Instagram account linked in Meta Business Settings.</p>}
              <Field label="Type">
                <div className="grid grid-cols-5 gap-2">
                  {POST_TYPES.map(t => (
                    <button key={t.key} type="button" disabled={locked} onClick={() => pickType(t.key)} title={t.hint}
                      className={`px-2 py-2 rounded-lg border text-xs font-semibold ${post.post_type === t.key ? 'border-wcs-red bg-wcs-red/5 text-wcs-red' : 'border-border bg-surface text-text-muted'}`}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </Field>
            </section>

            <section className={`${cardCls} p-4`}>
              <h3 className="text-sm font-bold text-text-primary mb-2">Photos & video</h3>
              {locked
                ? <div className="flex flex-wrap gap-2">{post.media.map(m => <Thumb key={m.path} m={m} className="w-24 h-24" />)}</div>
                : <MediaEditor media={post.media} onChange={v => set('media', v)} postType={post.post_type} igOn={igOn} busy={busy} setBusy={setBusy} setError={setError} />}
              {!locked && post.options.length > 0 && (
                <Options post={post} from={existing?.submitted_by} onChange={(patch) => setPost(cur => ({ ...cur, ...patch }))} />
              )}
            </section>

            {post.post_type !== 'story' && (
              <section className={`${cardCls} p-4 space-y-3`}>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">Caption</span>
                    <span className={`text-[11px] ${igOn && (post.caption.length > IG_CAPTION_MAX || hashtagCount(post.caption) > 30) ? 'text-wcs-red font-semibold' : 'text-text-muted'}`}>
                      {post.caption.length.toLocaleString()}{igOn ? ` / ${IG_CAPTION_MAX.toLocaleString()}` : ''} · {hashtagCount(post.caption)} hashtags
                    </span>
                  </div>
                  <textarea className={`${inputCls} min-h-[140px]`} value={post.caption} disabled={locked} onChange={e => set('caption', e.target.value)}
                    placeholder="Write the caption. Line breaks and emoji are kept." />
                  {!locked && <CaptionAssist onPick={t => set('caption', t)} />}
                </div>
                <Field label="First comment (optional)" hint="Posted right after, e.g. hashtags you'd rather keep out of the caption.">
                  <input className={inputCls} value={post.first_comment} disabled={locked} onChange={e => set('first_comment', e.target.value)} />
                </Field>
                {fbOn && (post.post_type === 'text' || post.post_type === 'feed') && (
                  <Field label="Link (Facebook only, optional)" hint={post.post_type === 'feed' && post.media.length ? 'With a photo, put links in the caption: Facebook shows the photo, not a link card.' : 'Facebook shows a preview card for it.'}>
                    <input className={inputCls} value={post.link} disabled={locked} placeholder="https://" onChange={e => set('link', e.target.value)} />
                  </Field>
                )}
              </section>
            )}

            {!locked && (
              <section className={`${cardCls} p-4`}>
                <Field label="When to post" hint="Your local time. The portal posts it within a minute of this time.">
                  <input type="datetime-local" className={`${inputCls} max-w-xs`} value={post.when} onChange={e => set('when', e.target.value)} />
                </Field>
              </section>
            )}

            {locked && (
              <section className={`${cardCls} p-4 space-y-2`}>
                <h3 className="text-sm font-bold text-text-primary">Where it went</h3>
                {post.platforms.map(pl => {
                  const r = results[pl] || {}
                  const st = stats[pl] || {}
                  return (
                    <div key={pl} className="flex flex-wrap items-center gap-2 text-sm">
                      <PlatformIcons platforms={[pl]} />
                      <span className="font-semibold w-20">{pl === 'facebook' ? 'Facebook' : 'Instagram'}</span>
                      {r.id ? (r.permalink ? <a href={r.permalink} target="_blank" rel="noreferrer" className="text-wcs-red hover:underline">View post ↗</a> : <span>Posted</span>) : <span className="text-red-700">{r.error || 'Not posted'}</span>}
                      {r.comment_error && <span className="text-[11px] text-amber-800">First comment failed: {r.comment_error}</span>}
                      {st && !st.error && Object.keys(st).length > 0 && (
                        <span className="text-xs text-text-muted">
                          {Object.entries(st).filter(([, v]) => v != null).map(([k, v]) => `${Number(v).toLocaleString()} ${k}`).join(' · ')}
                        </span>
                      )}
                    </div>
                  )
                })}
                {existing?.stats_at && <p className="text-[11px] text-text-muted">Stats as of {new Date(existing.stats_at).toLocaleString()}</p>}
              </section>
            )}

            {!locked && (
              <section className={`${cardCls} p-4 space-y-3`}>
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="text-sm font-bold text-text-primary">Get the photos or videos from someone</h3>
                    <p className="text-xs text-text-muted">A link anyone can open on their phone, no login. What they send is added to this post and comes back to you in Review.</p>
                  </div>
                  {!link && <button type="button" className={btnGhost} disabled={linkBusy} onClick={() => getLink()}>{linkBusy ? 'Making link…' : 'Get upload link'}</button>}
                </div>
                {link && (
                  <>
                    <div className="flex items-center gap-2 flex-wrap">
                      <input readOnly className={`${inputCls} flex-1 min-w-0 text-xs`} value={link.upload_url} onFocus={e => e.target.select()} aria-label="Upload link" />
                      <button type="button" className={btnPrimary} onClick={copyLink}>{copied ? 'Copied' : 'Copy'}</button>
                      <a className={btnGhost} href={link.upload_url} target="_blank" rel="noreferrer">Open</a>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <Field label="Who's sending it? (optional)">
                        <input className={inputCls} value={linkFor.assignee_name || link.assignee_name || ''} onChange={e => setLinkFor(f => ({ ...f, assignee_name: e.target.value }))} placeholder="Name" />
                      </Field>
                      <Field label="Their phone or email (optional)">
                        <input className={inputCls} value={linkFor.assignee_contact || link.assignee_contact || ''} onChange={e => setLinkFor(f => ({ ...f, assignee_contact: e.target.value }))} placeholder="503-555-0100 or name@…" />
                      </Field>
                    </div>
                    <Field label="What to shoot (shown on their link, optional)">
                      <textarea className={`${inputCls} min-h-[60px]`} value={linkFor.brief || link.brief || ''} onChange={e => setLinkFor(f => ({ ...f, brief: e.target.value }))} placeholder="e.g. 3–5 vertical photos of the 6am class, daylight" />
                    </Field>
                    <div className="flex items-center gap-2 flex-wrap">
                      {Object.values(linkFor).some(Boolean) && <button type="button" className={btnGhost} disabled={linkBusy} onClick={() => getLink(Object.fromEntries(Object.entries(linkFor).filter(([, v]) => v)))}>{linkBusy ? 'Saving…' : 'Save details'}</button>}
                      {(() => {
                        const contact = linkFor.assignee_contact || link.assignee_contact || ''
                        const a = { ...link, assignee_name: linkFor.assignee_name || link.assignee_name }
                        const phone = /\d{3}.*\d{4}/.test(contact) && !contact.includes('@') ? contact.replace(/[^\d+]/g, '') : ''
                        const email = contact.includes('@') ? contact : ''
                        return (
                          <>
                            <a className={btnGhost} href={`sms:${phone}?&body=${encodeURIComponent(shareText(a))}`}>Text it</a>
                            <a className={btnGhost} href={`mailto:${email}?subject=${encodeURIComponent('Upload: ' + a.title)}&body=${encodeURIComponent(shareText(a))}`}>Email it</a>
                          </>
                        )
                      })()}
                      <span className="text-[11px] text-text-muted">The link stays the same for this post. Manage it under Assignments.</span>
                    </div>
                  </>
                )}
              </section>
            )}

            {problems.length > 0 && !locked && (
              <ul className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 list-disc pl-8 space-y-0.5">
                {problems.map(p => <li key={p}>{p}</li>)}
              </ul>
            )}

          </div>

          <aside className="lg:sticky lg:top-0 self-start">
            <Preview post={post} page={page} />
          </aside>
        </div>
      </div>

      {declining && (
        <div className="border-t border-border bg-amber-50 px-5 py-3 space-y-2">
          <Field label={`Why? ${existing?.submitted_by ? `${existing.submitted_by} sees` : 'They see'} this on their upload link`}>
            <textarea autoFocus className={`${inputCls} min-h-[70px]`} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Can you reshoot in daylight, vertical, without the mirror?" />
          </Field>
          <p className="text-xs text-text-muted">The link opens again so they can send new ones.</p>
          <div className="flex gap-2 justify-end">
            <button type="button" className={btnGhost} onClick={() => setDeclining(false)}>Cancel</button>
            <button type="button" disabled={busy} className={btnPrimary} onClick={() => act(() => marketingSocial.declinePost(existing.id, note))}>{busy ? 'Declining…' : 'Decline'}</button>
          </div>
        </div>
      )}
      <div className={`border-t border-border bg-surface px-5 py-3 flex flex-wrap items-center justify-end gap-2 ${declining ? 'hidden' : ''}`}>
        {saved && !locked && (
          <button type="button" disabled={busy} onClick={() => { if (window.confirm('Delete this post?')) act(() => marketingSocial.deletePost(saved.id)) }}
            className="mr-auto text-xs font-semibold text-wcs-red hover:underline">Delete</button>
        )}
        {locked && (
          <>
            <button type="button" disabled={busy} className={btnGhost} onClick={() => act(() => marketingSocial.duplicatePost(existing.id))}>Duplicate as draft</button>
            {['posted', 'partial'].includes(status) && <button type="button" disabled={busy} className={btnGhost} onClick={() => act(() => marketingSocial.postStats(existing.id))}>Refresh stats</button>}
            {status === 'partial' && <button type="button" disabled={busy} className={btnPrimary} onClick={() => act(() => marketingSocial.retryPost(existing.id))}>Retry the rest</button>}
          </>
        )}
        {!locked && status === 'failed' && <button type="button" disabled={busy} className={btnGhost} onClick={() => act(() => marketingSocial.retryPost(existing.id))}>Retry as it was</button>}
        {!locked && status === 'in_review' && !declining && <button type="button" disabled={busy} className={btnGhost} onClick={() => setDeclining(true)}>Decline…</button>}
        {!locked && status === 'scheduled' && <button type="button" disabled={busy} className={btnGhost} onClick={() => act(() => marketingSocial.unschedulePost(existing.id))}>Move to drafts</button>}
        {!locked && status !== 'scheduled' && <button type="button" disabled={busy} className={btnGhost} onClick={saveDraft}>Save draft</button>}
        {!locked && <button type="button" disabled={busy || problems.length > 0} className={btnGhost} onClick={() => { if (window.confirm('Post this now?')) schedule(true) }}>Post now</button>}
        {!locked && (
          <button type="button" disabled={busy || problems.length > 0 || !post.when} className={btnPrimary} onClick={() => schedule(false)}>
            {busy ? 'Saving…' : status === 'in_review' ? 'Approve & schedule' : status === 'scheduled' ? 'Save changes' : 'Schedule'}
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
