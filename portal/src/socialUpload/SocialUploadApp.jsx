// The page behind a Social upload link. Whoever has the link sees what's
// wanted, adds photos or videos (straight to storage), and sends them for
// review. Nothing is posted from here. Styled in the portal's WCS theme.
import { useEffect, useRef, useState } from 'react'
import { prepareFile, uploadPrepared } from '../lib/socialMedia'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'
const MAX = 10
const WANT = {
  feed: { what: 'A photo or video for a post', tip: 'Send a few options if you have them. Marketing picks the best one.' },
  carousel: { what: 'A few photos for a swipe-through post', tip: 'Up to 10, in the order you want them shown.' },
  reel: { what: 'A vertical video for a Reel', tip: 'Hold the phone upright, at least 3 seconds. Send a few takes if you have them.' },
  story: { what: 'A vertical photo or video for a Story', tip: 'Hold the phone upright, under 60 seconds. Send a few options if you have them.' },
}

async function call(path, opts = {}) {
  const res = await fetch(API_URL + '/public/social-upload/' + path, {
    ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong, please try again')
  return data
}

const label = 'block text-[11px] font-bold uppercase tracking-[0.08em] text-text-muted mb-1.5'
const field = 'w-full px-3 py-3 rounded-lg border border-border bg-white text-[15px] text-text-primary placeholder:text-text-muted/70 focus:outline-none focus:border-text-primary'

function Header() {
  return (
    <header className="bg-[#16181d] text-white">
      <div className="max-w-lg mx-auto px-5 py-3 flex items-center gap-3">
        <img src="/wcs-logo.png" alt="" className="w-8 h-8 rounded-full bg-white" />
        <span className="text-[12px] font-bold uppercase tracking-[0.14em]">West Coast Strength</span>
      </div>
      <div className="h-1 bg-wcs-red" />
    </header>
  )
}

export default function SocialUploadApp({ token }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [files, setFiles] = useState([])
  const [name, setName] = useState('')
  const [caption, setCaption] = useState('')
  const [note, setNote] = useState('')
  const [progress, setProgress] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(0)
  const input = useRef(null)

  useEffect(() => {
    if (!token) { setError('This link is missing its code. Ask for the link again.'); return }
    call(encodeURIComponent(token)).then(d => {
      setInfo(d)
      setName(d.assignee_name || localStorage.getItem('wcs-upload-name') || '')
    }).catch(e => setError(e.message))
  }, [token])

  const add = async (list) => {
    setError(''); setBusy(true)
    try {
      const next = []
      for (const f of Array.from(list || []).slice(0, MAX - files.length)) next.push(await prepareFile(f))
      setFiles(cur => [...cur, ...next].slice(0, MAX))
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const send = async () => {
    setError(''); setBusy(true)
    try {
      setProgress(files.map(() => 0))
      const media = await uploadPrepared(files, (f) => call(`${encodeURIComponent(token)}/sign`, { method: 'POST', body: JSON.stringify({ files: f }) }),
        (i, f) => setProgress(p => p && p.map((x, j) => (j === i ? f : x))))
      await call(`${encodeURIComponent(token)}/submit`, { method: 'POST', body: JSON.stringify({ name, caption, note, media }) })
      if (name.trim()) localStorage.setItem('wcs-upload-name', name.trim())
      setSent(files.length)
      files.forEach(f => URL.revokeObjectURL(f.preview))
      setFiles([]); setCaption(''); setNote('')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) { setError(e.message) } finally { setBusy(false); setProgress(null) }
  }

  const due = info?.due_date ? new Date(info.due_date + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : null
  const want = WANT[info?.post_type] || WANT.feed
  const single = info && info.post_type !== 'carousel'
  const total = progress ? progress.reduce((a, b) => a + b, 0) / Math.max(1, progress.length) : 0

  return (
    <div className="min-h-screen bg-white">
      <Header />
      <main className="max-w-lg mx-auto px-5 pt-7 pb-16">
        {!info && !error && <p className="text-sm text-text-muted">Loading…</p>}
        {error && !info && (
          <div className="border border-border p-6 text-center rounded-lg">
            <h1 className="text-2xl text-text-primary">Link not working</h1>
            <p className="text-sm text-text-muted mt-2">{error}</p>
          </div>
        )}

        {info && (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-wcs-red">Send photos &amp; videos</p>
            <h1 className="text-[34px] leading-[1.02] text-text-primary mt-2 break-words">{info.title}</h1>
            {(info.club || due) && (
              <div className="flex flex-wrap gap-2 mt-3">
                {info.club && <span className="text-[11px] font-bold uppercase tracking-[0.08em] border border-border px-2 py-1 rounded">{info.club}</span>}
                {due && <span className="text-[11px] font-bold uppercase tracking-[0.08em] bg-[#16181d] text-white px-2 py-1 rounded">Due {due}</span>}
              </div>
            )}

            <section className="mt-6 border-l-4 border-wcs-red pl-4">
              <p className="text-[15px] font-semibold text-text-primary">{want.what}</p>
              {info.brief && <p className="text-[15px] text-text-secondary mt-1.5 whitespace-pre-wrap">{info.brief}</p>}
              <p className="text-[13px] text-text-muted mt-1.5">{want.tip}</p>
            </section>

            {info.last_note && !sent && (
              <section className="mt-5 bg-amber-50 border border-amber-200 rounded-lg p-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-amber-900">Can you try again?</p>
                <p className="text-[15px] text-amber-950 mt-1 whitespace-pre-wrap">{info.last_note}</p>
              </section>
            )}

            {sent ? (
              <section className="mt-8 text-center border border-border rounded-lg px-6 py-10">
                <div className="mx-auto w-14 h-14 rounded-full bg-wcs-red text-white flex items-center justify-center text-2xl">✓</div>
                <h2 className="text-3xl text-text-primary mt-4">Thank you{name.trim() ? `, ${name.trim().split(/\s+/)[0]}` : ''}!</h2>
                <p className="text-[15px] text-text-secondary mt-2">
                  {sent} {sent === 1 ? 'file' : 'files'} sent. Marketing reviews {single && sent > 1 ? 'them and picks the best one' : 'it'} before anything is posted.
                </p>
                <button type="button" onClick={() => setSent(0)} className="mt-6 text-sm font-bold uppercase tracking-[0.08em] text-text-primary underline underline-offset-4">Send more</button>
              </section>
            ) : (
              <section className="mt-7 space-y-6">
                <div>
                  {files.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 mb-3">
                      {files.map((f, i) => (
                        <div key={f.preview} className="relative aspect-square rounded-lg overflow-hidden bg-[#16181d]">
                          {f.type === 'video' ? <video src={f.preview} muted playsInline className="w-full h-full object-cover" /> : <img src={f.preview} alt="" className="w-full h-full object-cover" />}
                          {f.type === 'video' && <span className="absolute bottom-1 left-1 text-[10px] font-bold uppercase bg-black/70 text-white px-1.5 py-0.5 rounded">Video</span>}
                          {!busy && <button type="button" aria-label="Remove" onClick={() => { URL.revokeObjectURL(f.preview); setFiles(cur => cur.filter((_, j) => j !== i)) }}
                            className="absolute top-1 right-1 w-8 h-8 rounded-full bg-black/75 text-white text-lg leading-none">×</button>}
                        </div>
                      ))}
                      {files.length < MAX && !busy && (
                        <button type="button" onClick={() => input.current?.click()}
                          className="aspect-square rounded-lg border-2 border-dashed border-border text-text-muted text-3xl font-light">+</button>
                      )}
                    </div>
                  )}
                  {files.length === 0 && (
                    <button type="button" disabled={busy} onClick={() => input.current?.click()}
                      className="w-full rounded-lg border-2 border-dashed border-[#16181d]/30 bg-[#f4f4f2] px-4 py-10 flex flex-col items-center gap-2 active:bg-[#ebebe8]">
                      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-text-primary" aria-hidden="true">
                        <path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><circle cx="12" cy="13" r="3.5" />
                      </svg>
                      <span className="text-[15px] font-bold uppercase tracking-[0.06em] text-text-primary">{busy ? 'Reading…' : 'Choose photos or videos'}</span>
                      <span className="text-[12px] text-text-muted">From your camera roll · up to {MAX}</span>
                    </button>
                  )}
                  <input ref={input} type="file" hidden multiple accept="image/*,video/mp4,video/quicktime" onChange={e => { add(e.target.files); e.target.value = '' }} />
                  {single && files.length > 1 && (
                    <p className="text-[13px] text-text-secondary mt-2">This is for one {info.post_type === 'feed' ? 'post' : info.post_type}, so these are sent as options and marketing picks one.</p>
                  )}
                </div>

                <label className="block">
                  <span className={label}>Your name</span>
                  <input value={name} onChange={e => setName(e.target.value)} autoComplete="name" placeholder="First and last" className={field} />
                  <span className="block text-[12px] text-text-muted mt-1">So marketing knows who to thank, or ask if something needs a reshoot.</span>
                </label>
                <label className="block">
                  <span className={label}>Caption idea <span className="normal-case tracking-normal font-normal">(optional)</span></span>
                  <textarea value={caption} onChange={e => setCaption(e.target.value)} rows={3} className={field} />
                </label>
                <label className="block">
                  <span className={label}>Anything we should know? <span className="normal-case tracking-normal font-normal">(optional)</span></span>
                  <input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Members in photo 2 said OK to post" className={field} />
                </label>

                {error && <p className="text-sm font-semibold text-wcs-red">{error}</p>}
                <div>
                  <button type="button" disabled={busy || !files.length} onClick={send}
                    className="relative w-full overflow-hidden rounded-lg bg-wcs-red text-white text-[15px] font-bold uppercase tracking-[0.08em] py-4 disabled:opacity-40">
                    {progress && <span className="absolute inset-y-0 left-0 bg-black/20 transition-all" style={{ width: `${Math.round(total * 100)}%` }} />}
                    <span className="relative">{progress ? `Uploading… ${Math.round(total * 100)}%` : files.length ? `Send ${files.length} for review` : 'Add a photo or video first'}</span>
                  </button>
                  <p className="text-[12px] text-text-muted mt-2 text-center">Nothing is posted until marketing approves it. Photos up to 30 MB, videos (MP4 or MOV) up to 500 MB.</p>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
