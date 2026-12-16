// The page behind a Social assignment's upload link. Whoever has the link
// sees the brief, adds photos or videos (straight to storage) and an optional
// caption idea, and sends them for review. Nothing is posted from here.
import { useEffect, useRef, useState } from 'react'
import { prepareFile, uploadPrepared } from '../lib/socialMedia'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'
const TYPE_HINT = {
  feed: 'One photo or video for a post',
  carousel: 'A few photos for a swipe-through post (up to 10)',
  reel: 'One vertical video (9:16), at least 3 seconds',
  story: 'One vertical photo or video (9:16), under 60 seconds',
}

async function call(path, opts = {}) {
  const res = await fetch(API_URL + '/public/social-upload/' + path, {
    ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong, please try again')
  return data
}

export default function SocialUploadApp({ token }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [files, setFiles] = useState([])      // prepared files
  const [name, setName] = useState('')
  const [caption, setCaption] = useState('')
  const [note, setNote] = useState('')
  const [progress, setProgress] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const input = useRef(null)

  useEffect(() => {
    if (!token) { setError('This link is missing its code. Ask for the link again.'); return }
    call(encodeURIComponent(token)).then(d => { setInfo(d); setName(d.assignee_name || '') }).catch(e => setError(e.message))
  }, [token])

  const add = async (list) => {
    setError(''); setBusy(true)
    try {
      const next = []
      for (const f of Array.from(list || []).slice(0, 10 - files.length)) next.push(await prepareFile(f))
      setFiles(cur => [...cur, ...next].slice(0, 10))
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const send = async () => {
    setError(''); setBusy(true)
    try {
      setProgress(files.map(() => 0))
      const media = await uploadPrepared(files, (f) => call(`${encodeURIComponent(token)}/sign`, { method: 'POST', body: JSON.stringify({ files: f }) }),
        (i, f) => setProgress(p => p && p.map((x, j) => (j === i ? f : x))))
      await call(`${encodeURIComponent(token)}/submit`, { method: 'POST', body: JSON.stringify({ name, caption, note, media }) })
      setSent(true)
      files.forEach(f => URL.revokeObjectURL(f.preview))
      setFiles([]); setCaption(''); setNote('')
    } catch (e) { setError(e.message) } finally { setBusy(false); setProgress(null) }
  }

  const due = info?.due_date ? new Date(info.due_date + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : null

  return (
    <div className="min-h-screen bg-bg px-4 py-8">
      <div className="max-w-lg mx-auto">
        <div className="flex items-center gap-2 mb-6">
          <img src="/wcs-logo.png" alt="" className="w-9 h-9" />
          <span className="text-sm font-bold text-text-primary">West Coast Strength · Marketing</span>
        </div>

        {!info && !error && <p className="text-sm text-text-muted">Loading…</p>}
        {error && !info && <div className="rounded-2xl border border-border bg-surface p-6 text-center"><p className="text-sm text-text-primary">{error}</p></div>}

        {info && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">{info.club}{due ? ` · due ${due}` : ''}</p>
              <h1 className="text-xl font-bold text-text-primary mt-1">{info.title}</h1>
              {info.brief && <p className="text-sm text-text-primary mt-2 whitespace-pre-wrap">{info.brief}</p>}
              <p className="text-xs text-text-muted mt-3">{TYPE_HINT[info.post_type] || ''}</p>
              {info.sent > 0 && !sent && <p className="text-xs text-emerald-700 mt-2">You've already sent {info.sent} batch{info.sent === 1 ? '' : 'es'}. You can send more.</p>}
            </div>

            {info.last_note && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">Changes requested</p>
                <p className="mt-1 whitespace-pre-wrap">{info.last_note}</p>
              </div>
            )}

            {sent ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                <p className="text-lg font-bold text-emerald-800">Sent, thank you!</p>
                <p className="text-sm text-emerald-800 mt-1">Marketing will review it before anything is posted.</p>
                <button type="button" onClick={() => setSent(false)} className="mt-4 text-sm font-semibold text-emerald-800 underline">Send more</button>
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
                <div>
                  {files.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 mb-3">
                      {files.map((f, i) => (
                        <div key={f.preview} className="relative aspect-square rounded-lg overflow-hidden bg-black">
                          {f.type === 'video' ? <video src={f.preview} muted playsInline className="w-full h-full object-cover" /> : <img src={f.preview} alt="" className="w-full h-full object-cover" />}
                          {progress && <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/40"><div className="h-full bg-wcs-red" style={{ width: `${Math.round((progress[i] || 0) * 100)}%` }} /></div>}
                          {!busy && <button type="button" aria-label="Remove" onClick={() => { URL.revokeObjectURL(f.preview); setFiles(cur => cur.filter((_, j) => j !== i)) }}
                            className="absolute top-1 right-1 w-7 h-7 rounded-full bg-black/70 text-white">×</button>}
                        </div>
                      ))}
                    </div>
                  )}
                  {files.length < 10 && (
                    <button type="button" disabled={busy} onClick={() => input.current?.click()}
                      className="w-full rounded-xl border-2 border-dashed border-border bg-bg px-4 py-8 text-sm font-semibold text-text-primary">
                      {busy && !progress ? 'Reading…' : files.length ? '+ Add more' : 'Choose photos or videos'}
                    </button>
                  )}
                  <input ref={input} type="file" hidden multiple accept="image/*,video/mp4,video/quicktime" onChange={e => { add(e.target.files); e.target.value = '' }} />
                  <p className="text-[11px] text-text-muted mt-2">Photos up to 30 MB, videos (MP4 or MOV) up to 500 MB. Shoot in good light and keep the phone steady.</p>
                </div>
                <label className="block">
                  <span className="block text-xs font-semibold text-text-muted mb-1">Your name</span>
                  <input value={name} onChange={e => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-sm" />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-text-muted mb-1">Caption idea (optional)</span>
                  <textarea value={caption} onChange={e => setCaption(e.target.value)} rows={3} className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-sm" />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-text-muted mb-1">Anything we should know? (optional)</span>
                  <input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Members in shot 2 said OK to post" className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-sm" />
                </label>
                {error && <p className="text-sm text-wcs-red">{error}</p>}
                <button type="button" disabled={busy || !files.length} onClick={send}
                  className="w-full rounded-xl bg-wcs-red text-white font-bold py-3 disabled:opacity-50">
                  {progress ? 'Uploading…' : `Send ${files.length || ''} for review`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
