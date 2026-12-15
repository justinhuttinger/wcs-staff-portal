import { useEffect, useState } from 'react'
import { marketingHub } from '../../lib/api'
import { PageHeader, ErrorNote, Tabs, Field, inputCls, btnPrimary, btnGhost, cardCls, useHubMeta } from './ui'

const label = (s) => String(s || '').replace(/_/g, ' ')

export default function CopyGenerator({ initialTab = 'write' }) {
  const meta = useHubMeta()
  const [tab, setTab] = useState(initialTab)
  const [voices, setVoices] = useState([])
  const loadVoices = () => marketingHub.voices().then(r => setVoices(r.voices)).catch(() => {})
  useEffect(() => { loadVoices() }, [])
  useEffect(() => { setTab(initialTab) }, [initialTab])

  return (
    <div>
      <PageHeader title="Copy Generator" sub="Claude writes in the brand voice you set up. Every draft is saved to the library.">
        <Tabs value={tab} onChange={setTab} tabs={[{ key: 'write', label: 'Write' }, { key: 'library', label: 'Library' }, { key: 'voice', label: 'Brand voice' }]} />
      </PageHeader>
      {meta && !meta.connections.ai && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">The API service has no ANTHROPIC_API_KEY, so generating is off. Voices and the library still work.</p>
      )}
      {tab === 'write' && <Writer meta={meta} voices={voices} />}
      {tab === 'library' && <Library meta={meta} voices={voices} />}
      {tab === 'voice' && <VoiceEditor voices={voices} onChanged={loadVoices} />}
    </div>
  )
}

// ---------- Write ----------

function Writer({ meta, voices }) {
  const formats = meta?.copyFormats || {}
  const [format, setFormat] = useState('meta_ad')
  const [voiceId, setVoiceId] = useState('')
  const [variations, setVariations] = useState(3)
  const [brief, setBrief] = useState({ goal: '', offer: '', club: '', audience: '', cta: '', tone: '', keywords: '', details: '' })
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setBrief(p => ({ ...p, [k]: e.target.value }))

  async function go() {
    setBusy(true); setError('')
    try { setResult(await marketingHub.generateCopy({ format, voice_id: voiceId || undefined, variations, brief })) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="grid lg:grid-cols-5 gap-4">
      <div className={`${cardCls} p-4 lg:col-span-2 space-y-3 self-start`}>
        <Field label="What are we writing?">
          <select className={inputCls} value={format} onChange={e => setFormat(e.target.value)}>
            {Object.entries(formats).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Voice">
            <select className={inputCls} value={voiceId} onChange={e => setVoiceId(e.target.value)}>
              <option value="">Default voice</option>
              {voices.map(v => <option key={v.id} value={v.id}>{v.name}{v.is_default ? ' (default)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Variations">
            <select className={inputCls} value={variations} onChange={e => setVariations(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6].map(n => <option key={n}>{n}</option>)}</select>
          </Field>
        </div>
        <Field label="Goal"><input className={inputCls} value={brief.goal} onChange={set('goal')} placeholder="Get free-week signups from people who've never been" /></Field>
        <Field label="Offer"><input className={inputCls} value={brief.offer} onChange={set('offer')} placeholder="7 days free, no contract" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Club">
            <select className={inputCls} value={brief.club} onChange={set('club')}>
              <option value="">All clubs</option>
              {(meta?.clubs || []).map(c => <option key={c.slug} value={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Call to action"><input className={inputCls} value={brief.cta} onChange={set('cta')} placeholder="Claim your free week" /></Field>
        </div>
        <Field label="Audience for this piece"><input className={inputCls} value={brief.audience} onChange={set('audience')} placeholder="Parents, 30-50, busy mornings" /></Field>
        <Field label="Tone tweak"><input className={inputCls} value={brief.tone} onChange={set('tone')} placeholder="A bit more playful than usual" /></Field>
        <Field label="Must include"><input className={inputCls} value={brief.keywords} onChange={set('keywords')} placeholder="sauna, 24/7, childcare" /></Field>
        <Field label="Anything else"><textarea className={`${inputCls} min-h-[80px]`} value={brief.details} onChange={set('details')} placeholder="Dates, details, what worked last time…" /></Field>
        <button type="button" className={`${btnPrimary} w-full !py-2.5 !text-sm`} disabled={busy || !meta?.connections?.ai} onClick={go}>{busy ? 'Writing…' : 'Write copy'}</button>
      </div>
      <div className="lg:col-span-3">
        <ErrorNote error={error} />
        {busy && <div className={`${cardCls} p-6 text-sm text-text-muted`}>Claude is writing {variations} version{variations > 1 ? 's' : ''}…</div>}
        {!busy && !result && <div className={`${cardCls} p-6 text-sm text-text-muted`}>Fill in the brief and hit Write. Character limits for each format are checked automatically.</div>}
        {!busy && result && <Variations generation={result.generation} flagged={result.flagged} meta={meta} />}
      </div>
    </div>
  )
}

function Variations({ generation, flagged, meta }) {
  const [fav, setFav] = useState(generation.favorite)
  const limits = meta?.copyFormats?.[generation.format]?.limits || {}
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <p className="text-sm text-text-muted flex-1">{meta?.copyFormats?.[generation.format]?.label} · {generation.output.variations.length} versions</p>
        <button type="button" className={btnGhost} onClick={() => marketingHub.favoriteCopy(generation.id, !fav).then(() => setFav(!fav))}>{fav ? '★ Saved' : '☆ Favorite'}</button>
      </div>
      {generation.output.variations.map((v, i) => (
        <div key={i} className={`${cardCls} p-4`}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-bold uppercase tracking-[0.6px] text-wcs-red">Version {i + 1}{v.angle ? ` · ${v.angle}` : ''}</p>
            <CopyButton text={plain(v)} />
          </div>
          {Object.entries(v).filter(([k]) => k !== 'angle').map(([k, val]) => (
            <div key={k} className="mb-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-muted">{label(k)}</p>
              {Array.isArray(val)
                ? <ul className="space-y-0.5 mt-0.5">{val.map((x, j) => {
                    const text = typeof x === 'string' ? x : `${x.heading}: ${x.body}`
                    const over = limits[k] && text.length > limits[k]
                    return <li key={j} className="text-sm text-text-primary flex items-start gap-2"><span className="flex-1 whitespace-pre-wrap">{k === 'hashtags' ? '#' + text : text}</span>{limits[k] && <span className={`text-[10px] tabular-nums ${over ? 'text-wcs-red font-bold' : 'text-text-muted'}`}>{text.length}/{limits[k]}</span>}</li>
                  })}</ul>
                : <div className="flex items-start gap-2"><p className="text-sm text-text-primary whitespace-pre-wrap flex-1">{val}</p>{limits[k] && <span className={`text-[10px] tabular-nums ${String(val).length > limits[k] ? 'text-wcs-red font-bold' : 'text-text-muted'}`}>{String(val).length}/{limits[k]}</span>}</div>}
            </div>
          ))}
          {flagged?.[i]?.length > 0 && <p className="text-xs text-wcs-red">Some lines run over the limit. Trim before publishing.</p>}
        </div>
      ))}
    </div>
  )
}

function plain(v) {
  return Object.entries(v).filter(([k]) => k !== 'angle').map(([k, val]) => `${label(k).toUpperCase()}\n${Array.isArray(val) ? val.map(x => (typeof x === 'string' ? x : `${x.heading}: ${x.body}`)).join('\n') : val}`).join('\n\n')
}

function CopyButton({ text }) {
  const [done, setDone] = useState(false)
  return <button type="button" className="text-xs font-semibold text-text-muted hover:text-text-primary" onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500) })}>{done ? 'Copied' : 'Copy'}</button>
}

// ---------- Library ----------

function Library({ meta, voices }) {
  const [rows, setRows] = useState(null)
  const [favorites, setFavorites] = useState(false)
  const [format, setFormat] = useState('')
  const [open, setOpen] = useState(null)
  const load = () => marketingHub.copyHistory({ favorites: favorites ? '1' : undefined, format: format || undefined }).then(r => setRows(r.generations)).catch(() => setRows([]))
  useEffect(() => { load() }, [favorites, format]) // eslint-disable-line react-hooks/exhaustive-deps
  const voiceName = (id) => voices.find(v => v.id === id)?.name || 'Default voice'

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <select className={`${inputCls} !w-auto`} value={format} onChange={e => setFormat(e.target.value)}>
          <option value="">All formats</option>
          {Object.entries(meta?.copyFormats || {}).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={favorites} onChange={e => setFavorites(e.target.checked)} /> Favorites only</label>
      </div>
      {!rows && <p className="text-sm text-text-muted">Loading…</p>}
      {rows && !rows.length && <p className={`${cardCls} p-6 text-sm text-text-muted`}>Nothing here yet.</p>}
      <div className="space-y-2">
        {rows?.map(g => (
          <div key={g.id} className={`${cardCls} p-3`}>
            <div className="flex items-center gap-2">
              <button type="button" className="flex-1 text-left" onClick={() => setOpen(o => o === g.id ? null : g.id)}>
                <span className="text-sm font-semibold text-text-primary">{meta?.copyFormats?.[g.format]?.label || g.format}{g.brief?.offer ? ` · ${g.brief.offer}` : g.brief?.goal ? ` · ${g.brief.goal}` : ''}</span>
                <span className="block text-xs text-text-muted">{new Date(g.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {voiceName(g.voice_id)}{g.brief?.club ? ` · ${g.brief.club}` : ''} · {g.output?.variations?.length || 0} versions</span>
              </button>
              <button type="button" className="text-sm" title="Favorite" onClick={() => marketingHub.favoriteCopy(g.id, !g.favorite).then(load)}>{g.favorite ? '★' : '☆'}</button>
              <button type="button" className="text-xs text-text-muted hover:text-wcs-red" onClick={() => confirm('Delete this draft?') && marketingHub.deleteCopy(g.id).then(load)}>Delete</button>
            </div>
            {open === g.id && <div className="mt-3"><Variations generation={g} meta={meta} /></div>}
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------- Brand voice ----------

const EMPTY_VOICE = { name: '', is_default: false, summary: '', audience: '', personality: [], do_list: [], dont_list: [], vocabulary: [], banned_words: [], sample_copy: '', notes: '' }

function VoiceEditor({ voices, onChanged }) {
  const [selected, setSelected] = useState(null)
  const [f, setF] = useState(EMPTY_VOICE)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    if (selected === null && voices.length) setSelected(voices[0].id)
  }, [voices, selected])
  useEffect(() => {
    const v = voices.find(x => x.id === selected)
    setF(v ? { ...EMPTY_VOICE, ...v } : EMPTY_VOICE)
    setMsg('')
  }, [selected, voices])
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  async function save() {
    setSaving(true); setMsg('')
    try {
      if (selected && selected !== 'new') await marketingHub.updateVoice(selected, f)
      else { const r = await marketingHub.createVoice(f); setSelected(r.voice.id) }
      setMsg('Saved'); onChanged()
    } catch (e) { setMsg(e.message) } finally { setSaving(false) }
  }
  async function remove() {
    if (!confirm(`Delete the “${f.name}” voice?`)) return
    await marketingHub.deleteVoice(selected).catch(e => setMsg(e.message))
    setSelected(null); onChanged()
  }

  return (
    <div className="grid lg:grid-cols-4 gap-4">
      <div className={`${cardCls} p-3 self-start`}>
        <p className="text-[11px] font-bold uppercase tracking-[0.6px] text-text-muted mb-2">Voices</p>
        {voices.map(v => (
          <button key={v.id} type="button" onClick={() => setSelected(v.id)} className={`w-full text-left px-2 py-1.5 rounded-lg text-sm ${selected === v.id ? 'bg-bg font-semibold text-text-primary' : 'text-text-muted hover:text-text-primary'}`}>
            {v.name}{v.is_default && <span className="ml-1 text-[10px] text-wcs-red">default</span>}
          </button>
        ))}
        <button type="button" onClick={() => setSelected('new')} className="w-full text-left px-2 py-1.5 rounded-lg text-sm text-wcs-red font-semibold">+ New voice</button>
        <p className="text-[11px] text-text-muted mt-3">Use separate voices for, say, the main brand, a kids program or a recruiting push. The default is used unless you pick one.</p>
      </div>
      <div className={`${cardCls} p-4 lg:col-span-3 space-y-3`}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name"><input className={inputCls} value={f.name} onChange={set('name')} /></Field>
          <label className="flex items-end gap-2 text-sm text-text-primary pb-2"><input type="checkbox" checked={f.is_default} onChange={set('is_default')} /> Default voice</label>
        </div>
        <Field label="Who we are" hint="A paragraph about the brand, as you'd tell a new copywriter."><textarea className={`${inputCls} min-h-[80px]`} value={f.summary || ''} onChange={set('summary')} /></Field>
        <Field label="Who we talk to"><textarea className={`${inputCls} min-h-[60px]`} value={f.audience || ''} onChange={set('audience')} /></Field>
        <div className="grid md:grid-cols-2 gap-3">
          <ListField label="Personality / tone" value={f.personality} onChange={v => setF(p => ({ ...p, personality: v }))} placeholder="warm, direct, a little funny" />
          <ListField label="Words & phrases we use" value={f.vocabulary} onChange={v => setF(p => ({ ...p, vocabulary: v }))} placeholder="community, coaching, show up" />
          <ListField label="Always" value={f.do_list} onChange={v => setF(p => ({ ...p, do_list: v }))} placeholder="Lead with what the member gets" />
          <ListField label="Never" value={f.dont_list} onChange={v => setF(p => ({ ...p, dont_list: v }))} placeholder="Shame, hype, fake urgency" />
          <ListField label="Banned words" value={f.banned_words} onChange={v => setF(p => ({ ...p, banned_words: v }))} placeholder="beach body, crush it" />
        </div>
        <Field label="Copy that sounds like us" hint="Paste a few of your best posts, ads or emails. This teaches the voice more than anything else."><textarea className={`${inputCls} min-h-[140px]`} value={f.sample_copy || ''} onChange={set('sample_copy')} /></Field>
        <Field label="Other notes"><textarea className={`${inputCls} min-h-[60px]`} value={f.notes || ''} onChange={set('notes')} placeholder="Emoji rules, how we write club names, legal lines…" /></Field>
        <div className="flex items-center gap-2">
          {selected && selected !== 'new' && <button type="button" className="text-xs font-semibold text-text-muted hover:text-wcs-red" onClick={remove}>Delete</button>}
          <span className="ml-auto text-xs text-text-muted">{msg}</span>
          <button type="button" className={btnPrimary} disabled={saving || !f.name} onClick={save}>{saving ? 'Saving…' : 'Save voice'}</button>
        </div>
      </div>
    </div>
  )
}

// One item per line.
function ListField({ label: title, value, onChange, placeholder }) {
  return (
    <Field label={title} hint="One per line">
      <textarea className={`${inputCls} min-h-[90px]`} value={(value || []).join('\n')} placeholder={placeholder}
        onChange={e => onChange(e.target.value.split('\n'))}
        onBlur={e => onChange(e.target.value.split('\n').map(s => s.trim()).filter(Boolean))} />
    </Field>
  )
}
