// One idea, in full: script, copy, shot list, production, references, and the
// buttons that turn it into a shoot request, a calendar item or a post draft.
import { useState } from 'react'
import { marketingIdeas } from '../../../lib/api'
import { Modal, cardCls, btnPrimary, btnGhost, inputCls, ymd } from '../ui'

const FORMAT_LABEL = {
  meta_ad: 'Meta ad', reel: 'Reel', social_post: 'Post', carousel: 'Carousel', story: 'Story', flyer: 'Flyer / print',
  email: 'Email', event: 'Event', google_ad: 'Google ad', ugc: 'UGC',
}
const EFFORT_LABEL = { phone: 'Phone only', small_shoot: 'Small shoot', full_production: 'Full production' }
const STATUS_LABEL = { new: 'New', liked: 'Liked', in_production: 'In production', used: 'Used', passed: 'Passed' }

export function FormatBadge({ format }) {
  return <span className="text-[10px] font-bold uppercase tracking-wide text-white bg-[#16181d] rounded px-1.5 py-0.5">{FORMAT_LABEL[format] || format}</span>
}
export function EffortBadge({ effort }) {
  if (!effort) return null
  return <span className="text-[10px] font-bold uppercase tracking-wide text-text-muted border border-border rounded px-1.5 py-0.5">{EFFORT_LABEL[effort]}</span>
}

function CopyBtn({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false)
  if (!text) return null
  return (
    <button type="button" className="text-[11px] font-semibold text-wcs-red hover:underline"
      onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1200) }}>
      {done ? 'Copied' : label}
    </button>
  )
}

function Section({ title, children, action }) {
  return (
    <section className="mt-5">
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-sm font-bold text-text-primary">{title}</h4>
        {action}
      </div>
      {children}
    </section>
  )
}

export function ideaText(d) {
  const out = [d.title, d.hook && `Hook: ${d.hook}`, d.concept, '']
  if (d.script?.length) { out.push('SCRIPT'); for (const s of d.script) out.push(`${s.part}${s.direction ? ` | ${s.direction}` : ''}${s.words ? `\n  "${s.words}"` : ''}`); out.push('') }
  const c = d.copy || {}
  if (c.headline) out.push(`Headline: ${c.headline}`)
  if (c.primary_text) out.push(`Text: ${c.primary_text}`)
  if (c.caption) out.push(`Caption: ${c.caption}`)
  if (c.cta) out.push(`CTA: ${c.cta}`)
  if (c.hashtags?.length) out.push(c.hashtags.map(t => (t.startsWith('#') ? t : `#${t}`)).join(' '))
  if (d.shot_list?.length) out.push('', 'SHOT LIST', ...d.shot_list.map(s => `- ${s}`))
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export default function IdeaDetail({ idea, onClose, onChange, onRate, onRiff, onDeleted, go }) {
  const d = idea.data || {}
  const c = d.copy || {}
  const p = d.production || {}
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [riff, setRiff] = useState('')
  const [date, setDate] = useState(ymd(new Date(Date.now() + 7 * 86400000)))
  const [notes, setNotes] = useState(idea.notes || '')
  const [shots, setShots] = useState({})

  const save = async (patch) => {
    setError('')
    try { const r = await marketingIdeas.update(idea.id, patch); onChange(r.idea) } catch (e) { setError(e.message) }
  }
  const make = async (kind) => {
    setBusy(kind); setError(''); setNotice('')
    try {
      const r = await marketingIdeas.make(idea.id, { kind, date })
      onChange(r.idea)
      setNotice({ need: 'Added to the Needs List as a shoot / design request.', calendar: `Added to the Calendar on ${date}.`, social: 'A draft post is waiting in Social.' }[kind])
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }
  const tags = (c.hashtags || []).map(t => (t.startsWith('#') ? t : `#${t}`)).join(' ')
  const goTo = { need: 'needs', calendar: 'calendar', social: 'social' }

  return (
    <Modal title="Idea" onClose={onClose} xwide>
      <div className="flex flex-wrap items-center gap-1.5">
        <FormatBadge format={d.format} />
        <EffortBadge effort={p.effort} />
        {d.channels?.map(ch => <span key={ch} className="text-[10px] font-semibold text-text-muted border border-border rounded px-1.5 py-0.5">{ch}</span>)}
        {d.trend && <span className="text-[10px] font-bold uppercase tracking-wide text-violet-700 bg-violet-50 border border-violet-200 rounded px-1.5 py-0.5">Trend: {d.trend}</span>}
      </div>
      <h2 className="text-2xl font-bold text-text-primary mt-2 leading-tight">{d.title}</h2>
      {d.hook && <p className="text-lg text-text-primary mt-2">“{d.hook}”</p>}

      <div className="grid lg:grid-cols-[1fr_300px] gap-6 mt-4">
        <div className="min-w-0">
          <p className="text-sm text-text-primary whitespace-pre-wrap">{d.concept}</p>
          {(d.audience || d.goal) && <p className="text-xs text-text-muted mt-2">{[d.goal && `Goal: ${d.goal}`, d.audience && `For: ${d.audience}`].filter(Boolean).join(' · ')}</p>}
          {d.why_it_works && (
            <div className="mt-3 rounded-lg bg-bg border border-border p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Why it works</p>
              <p className="text-sm text-text-primary mt-1 whitespace-pre-wrap">{d.why_it_works}</p>
            </div>
          )}

          {d.script?.length > 0 && (
            <Section title="Script" action={<CopyBtn text={d.script.map(s => `${s.part}${s.direction ? ` | ${s.direction}` : ''}${s.words ? `\n"${s.words}"` : ''}`).join('\n\n')} label="Copy script" />}>
              <div className="rounded-lg border border-border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-bg text-[11px] uppercase tracking-wide text-text-muted">
                    <tr><th className="text-left px-3 py-2 w-28">Part</th><th className="text-left px-3 py-2">What we see</th><th className="text-left px-3 py-2">Words</th></tr>
                  </thead>
                  <tbody>
                    {d.script.map((s, i) => (
                      <tr key={i} className="border-t border-border align-top">
                        <td className="px-3 py-2 font-semibold text-text-primary">{s.part}</td>
                        <td className="px-3 py-2 text-text-muted whitespace-pre-wrap">{s.direction}</td>
                        <td className="px-3 py-2 text-text-primary whitespace-pre-wrap">{s.words}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          )}

          {(c.headline || c.primary_text || c.caption || c.cta || tags) && (
            <Section title="Copy">
              <div className="space-y-2">
                {[['Headline', c.headline], ['Ad text', c.primary_text], ['Caption', c.caption], ['Call to action', c.cta], ['Hashtags', tags]].filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-border p-3">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">{k}{k === 'Headline' ? ` · ${v.length} chars` : ''}</p>
                      <CopyBtn text={v} />
                    </div>
                    <p className="text-sm text-text-primary mt-1 whitespace-pre-wrap">{v}</p>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {d.shot_list?.length > 0 && (
            <Section title="Shot list" action={<CopyBtn text={d.shot_list.map(s => `- ${s}`).join('\n')} label="Copy list" />}>
              <ul className="space-y-1">
                {d.shot_list.map((s, i) => (
                  <li key={i}>
                    <label className="flex items-start gap-2 text-sm text-text-primary">
                      <input type="checkbox" className="mt-1" checked={!!shots[i]} onChange={e => setShots(x => ({ ...x, [i]: e.target.checked }))} />
                      <span className={shots[i] ? 'line-through text-text-muted' : ''}>{s}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {d.variations?.length > 0 && (
            <Section title="Quick variations">
              <ul className="list-disc pl-5 space-y-1 text-sm text-text-primary">{d.variations.map((v, i) => <li key={i}>{v}</li>)}</ul>
            </Section>
          )}

          {d.references?.length > 0 && (
            <Section title="References">
              <ul className="space-y-2">
                {d.references.map((r, i) => (
                  <li key={i} className="text-sm">
                    {r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-wcs-red hover:underline">{r.title || r.url}</a> : <span className="font-semibold text-text-primary">{r.title}</span>}
                    {r.note && <span className="block text-xs text-text-muted">{r.note}</span>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <aside className="space-y-4">
          <div className={`${cardCls} p-3`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted mb-2">What you need</p>
            <dl className="text-sm space-y-1.5">
              {[['People', p.people], ['Props', p.props], ['Where', p.location], ['Time', p.time_needed]].filter(([, v]) => v).map(([k, v]) => (
                <div key={k}><dt className="text-[11px] text-text-muted">{k}</dt><dd className="text-text-primary">{v}</dd></div>
              ))}
            </dl>
            {d.measure && <p className="text-xs text-text-muted mt-3"><span className="font-semibold text-text-primary">Measure: </span>{d.measure}</p>}
          </div>

          <div className={`${cardCls} p-3 space-y-2`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Make it</p>
            <label className="block text-xs text-text-muted">Date
              <input type="date" className={`${inputCls} mt-1`} value={date} onChange={e => setDate(e.target.value)} />
            </label>
            <button type="button" disabled={!!busy} className={`${btnPrimary} w-full`} onClick={() => make('need')}>{busy === 'need' ? 'Adding…' : 'Request the shoot / design'}</button>
            <button type="button" disabled={!!busy} className={`${btnGhost} w-full`} onClick={() => make('calendar')}>{busy === 'calendar' ? 'Adding…' : 'Put it on the calendar'}</button>
            {['reel', 'social_post', 'carousel', 'story', 'ugc', 'meta_ad'].includes(d.format) && (
              <button type="button" disabled={!!busy} className={`${btnGhost} w-full`} onClick={() => make('social')}>{busy === 'social' ? 'Adding…' : 'Start a social post draft'}</button>
            )}
            <CopyBtn text={ideaText(d)} label="Copy the whole idea" />
            {notice && <p className="text-xs text-emerald-700">{notice}</p>}
            {idea.made?.length > 0 && (
              <ul className="text-[11px] text-text-muted space-y-0.5 pt-1 border-t border-border">
                {idea.made.map((m, i) => (
                  <li key={i}>✓ {({ need: 'Shoot request', calendar: 'Calendar item', social: 'Social draft' })[m.kind]} · {new Date(m.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                    {go && <button type="button" className="ml-1 text-wcs-red hover:underline" onClick={() => go(goTo[m.kind])}>open</button>}</li>
                ))}
              </ul>
            )}
          </div>

          <div className={`${cardCls} p-3 space-y-2`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Riff on it</p>
            <input className={inputCls} value={riff} onChange={e => setRiff(e.target.value)} placeholder="e.g. make it funnier, as an email, for parents" />
            <button type="button" className={`${btnGhost} w-full`} onClick={() => onRiff(riff)}>3 more like this</button>
          </div>

          <div className={`${cardCls} p-3 space-y-2`}>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => onRate(idea, 1)} className={`flex-1 py-1.5 rounded-lg border text-sm ${idea.rating === 1 ? 'border-emerald-600 bg-emerald-50' : 'border-border'}`}>👍 Like</button>
              <button type="button" onClick={() => onRate(idea, -1)} className={`flex-1 py-1.5 rounded-lg border text-sm ${idea.rating === -1 ? 'border-wcs-red bg-wcs-red/5' : 'border-border'}`}>👎 Pass</button>
            </div>
            <label className="block text-xs text-text-muted">Status
              <select className={`${inputCls} mt-1`} value={idea.status} onChange={e => save({ status: e.target.value })}>
                {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="block text-xs text-text-muted">Notes
              <textarea className={`${inputCls} mt-1 min-h-[60px]`} value={notes} onChange={e => setNotes(e.target.value)} onBlur={() => notes !== (idea.notes || '') && save({ notes })} />
            </label>
            <p className="text-[11px] text-text-muted">Likes and passes teach the next round what you want.</p>
            <button type="button" className="text-[11px] text-text-muted hover:text-wcs-red"
              onClick={async () => { if (!window.confirm('Delete this idea?')) return; try { await marketingIdeas.remove(idea.id); onDeleted(idea.id) } catch (e) { setError(e.message) } }}>Delete idea</button>
          </div>
          {error && <p className="text-sm text-wcs-red">{error}</p>}
        </aside>
      </div>
    </Modal>
  )
}
