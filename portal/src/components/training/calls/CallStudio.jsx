// Calls tab on the Training page: sales-call practice with an AI lead, no
// practice GHL needed. Set up the lead, read the club's script, call, then
// get the score on the WCS University rubric. Nothing is dialled; the lead is
// an ElevenLabs voice agent and the call is saved to the trainee's progress.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAiCall, clock } from './useAiCall'
import { getCallsConfig } from '../crm/callsConfig'
import { getScripts } from './clubScripts'
import { pickScript, fillScript } from './scripts'
import { OBJECTION_LABELS, PERSONALITY_LABELS, DIM_LABEL, SOURCES, randomLead, shortType } from './labels'
import { initials } from '../who'

const TYPE_BLURB = {
  cold_lead: 'A new lead who filled out a form. Book the tour.',
  mid_trial: 'A week into their trial and slipping. Book the next visit.',
  expired_trial: 'Trial ended weeks ago. Win them back.',
  new_member: 'Just joined. Set up their Day One.',
}

function Seg({ value, options, onChange, disabled }) {
  return (
    <div className="tr-seg" role="group">
      {options.map(([k, label]) => (
        <button key={k} type="button" disabled={disabled} className={value === k ? 'is-on' : ''} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  )
}

function ScoreRing({ score }) {
  const v = Math.max(0, Math.min(100, Number(score) || 0))
  const tone = v >= 80 ? 'good' : v >= 60 ? 'ok' : 'low'
  return (
    <div className={`tr-ring tr-ring--${tone}`} style={{ '--v': v }}>
      <b>{v}</b><span>/ 100</span>
    </div>
  )
}

export function CallReview({ result, typeLabel, leadName, onAgain, onNew, footer }) {
  const g = result.grade
  const short = result.status === 'too_short' || !g
  return (
    <div className="tr-review">
      <div className="tr-review__top">
        {short ? <div className="tr-ring tr-ring--none"><b>—</b></div> : <ScoreRing score={g.overall_score} />}
        <div>
          <div className="tr-lab">Call review</div>
          <h3 className="tr-h3">{leadName || 'Practice lead'}</h3>
          <div className="tr-muted">{typeLabel}{result.duration_secs ? ` · ${clock(result.duration_secs)}` : ''}</div>
        </div>
      </div>
      {short ? (
        <p className="tr-note">That call was too short to score. Have a real back-and-forth and try again.</p>
      ) : (
        <>
          <div className="tr-bars">
            {Object.entries(g.stage_scores || {}).map(([k, v]) => (
              <div key={k} className="tr-bar">
                <span>{DIM_LABEL(k)}</span>
                <i><u style={{ width: `${Math.max(0, Math.min(100, v))}%` }} /></i>
                <b>{v}</b>
              </div>
            ))}
          </div>
          <div className="tr-fb tr-fb--good"><b>What went well</b><p>{g.strengths}</p></div>
          <div className="tr-fb tr-fb--work"><b>Work on next</b><p>{g.improvements}</p></div>
        </>
      )}
      {result.transcript && <details className="tr-tr"><summary>Transcript</summary><pre>{result.transcript}</pre></details>}
      <div className="tr-review__foot">
        {footer || (
          <>
            <button type="button" className="tp-btn" onClick={onAgain}>Same lead again</button>
            <button type="button" className="tp-btn tp-btn--red" onClick={onNew}>New lead</button>
          </>
        )}
      </div>
    </div>
  )
}

export default function CallStudio({ traineeName = '', clubName = '', onCallDone }) {
  const [cfg, setCfg] = useState(null)
  const [scripts, setScripts] = useState([])
  const [opts, setOpts] = useState({ call_type: 'cold_lead', difficulty: 'medium', objection: 'random', personality: 'random' })
  const [lead, setLead] = useState(() => randomLead())
  const [scriptName, setScriptName] = useState('')
  const [showScript, setShowScript] = useState(true)
  const c = useAiCall()
  // The conversation scrolls in its own box and follows the newest line.
  const liveRef = useRef(null)
  useEffect(() => { const el = liveRef.current; if (el) el.scrollTop = el.scrollHeight }, [c.lines.length])

  useEffect(() => { getCallsConfig().then(setCfg) }, [])
  useEffect(() => { getScripts().then(setScripts) }, [])
  useEffect(() => { if (c.phase === 'result') onCallDone?.() }, [c.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (v) => setOpts(o => ({ ...o, [k]: v }))
  const busy = c.phase === 'connecting' || c.phase === 'live' || c.phase === 'grading'
  const leadName = `${lead.first_name} ${lead.last_name}`.trim()
  const typeLabel = shortType((cfg?.call_types || []).find(t => t.key === opts.call_type)?.label || '')

  // The script: the one picked, else the club's one that fits the call type.
  const script = useMemo(() => {
    const chosen = scriptName && scripts.find(s => s.name === scriptName)
    return chosen || pickScript(scripts, opts.call_type)
  }, [scripts, scriptName, opts.call_type])
  const scriptText = fillScript(script.script, { lead: leadName, rep: traineeName, club: clubName })

  const dial = () => c.start({
    call_type: opts.call_type, difficulty: opts.difficulty,
    objection: opts.objection === 'random' ? undefined : opts.objection,
    personality: opts.personality === 'random' ? undefined : opts.personality,
    contact: { first_name: lead.first_name, last_name: lead.last_name, source: lead.source, tags: [] },
  })
  const newLead = () => { c.reset(); setLead(randomLead()) }

  if (!cfg) return <div className="tp-card tr-pad tr-muted">Loading…</div>
  if (!cfg.enabled) {
    return <div className="tp-card tr-pad"><b>Practice calls aren&rsquo;t switched on.</b><p className="tr-muted">An admin adds the ElevenLabs keys to the auth server.</p></div>
  }

  return (
    <div className="tr-studio">
      {/* Set up the lead */}
      <section className="tp-card tr-pad tr-setup">
        <div className="tr-lab">The call</div>
        <div className="tr-types">
          {cfg.call_types.map(t => (
            <button key={t.key} type="button" disabled={busy} className={`tr-type${opts.call_type === t.key ? ' is-on' : ''}`} onClick={() => { set('call_type')(t.key); setScriptName('') }}>
              <b>{shortType(t.label)}</b><span>{TYPE_BLURB[t.key] || ''}</span>
            </button>
          ))}
        </div>
        <div className="tr-lab">Lead is</div>
        <Seg value={opts.difficulty} onChange={set('difficulty')} disabled={busy} options={[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]} />
        <div className="tr-two">
          <label><span className="tr-lab">Main objection</span>
            <select className="tp-input" disabled={busy} value={opts.objection} onChange={e => set('objection')(e.target.value)}>
              {['random', ...cfg.objections].map(k => <option key={k} value={k}>{OBJECTION_LABELS[k] || k}</option>)}
            </select>
          </label>
          <label><span className="tr-lab">Personality</span>
            <select className="tp-input" disabled={busy} value={opts.personality} onChange={e => set('personality')(e.target.value)}>
              {['random', ...(cfg.personalities || [])].map(k => <option key={k} value={k}>{PERSONALITY_LABELS[k] || k}</option>)}
            </select>
          </label>
        </div>
        <div className="tr-two">
          <label><span className="tr-lab">Lead&rsquo;s name</span>
            <input className="tp-input" disabled={busy} value={leadName} onChange={e => { const [f, ...l] = e.target.value.split(' '); setLead(x => ({ ...x, first_name: f || '', last_name: l.join(' ') })) }} />
          </label>
          <label><span className="tr-lab">Came from</span>
            <select className="tp-input" disabled={busy} value={lead.source} onChange={e => setLead(x => ({ ...x, source: e.target.value }))}>
              {SOURCES.map(s => <option key={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <button type="button" className="tr-link" disabled={busy} onClick={() => setLead(randomLead())}>Shuffle lead</button>
        <p className="tr-muted tr-small">The voice matches the lead&rsquo;s name. Any objection or personality is picked at random.</p>
      </section>

      {/* The phone */}
      <section className="tp-card tr-phone">
        {c.phase === 'result' && c.result ? (
          <CallReview result={c.result} typeLabel={typeLabel} leadName={leadName} onAgain={dial} onNew={newLead} />
        ) : (
          <>
            <div className={`tr-avatar${c.speaking ? ' is-talking' : ''}${c.phase === 'live' ? ' is-live' : ''}`}>{initials(leadName)}</div>
            <h3 className="tr-h3 tr-center">{leadName || 'Practice lead'}</h3>
            <div className="tr-muted tr-center">{typeLabel} · {lead.source}</div>
            <div className={`tr-status tr-status--${c.phase}`}>
              {c.phase === 'idle' ? 'Ready when you are'
                : c.phase === 'connecting' ? 'Calling…'
                  : c.phase === 'live' ? clock(c.secs)
                    : c.phase === 'grading' ? 'Scoring your call…'
                      : c.err || 'Call failed'}
            </div>
            <div className="tr-controls">
              {c.phase === 'live' && (
                <button type="button" className={`tr-round${c.muted ? ' is-on' : ''}`} onClick={() => c.setMuted(!c.muted)}>{c.muted ? 'Unmute' : 'Mute'}</button>
              )}
              {c.phase === 'idle' || c.phase === 'error' ? (
                <button type="button" className="tr-dial" onClick={dial}>Call {lead.first_name || 'lead'}</button>
              ) : c.phase === 'grading' ? (
                <span className="tr-spin" aria-label="Scoring" />
              ) : (
                <button type="button" className="tr-hang" onClick={() => { if (!c.hangUp()) c.reset() }}>{c.phase === 'connecting' ? 'Cancel' : 'Hang up'}</button>
              )}
            </div>
            {c.lines.length > 0 && (
              <div className="tr-live" ref={liveRef} aria-live="polite">
                {c.lines.map((l, i) => <p key={i} className={l.role === 'you' ? 'is-you' : ''}><b>{l.role === 'you' ? 'You' : lead.first_name || 'Lead'}</b>{l.text}</p>)}
              </div>
            )}
            {c.phase === 'idle' && <p className="tr-muted tr-small tr-center">Uses your microphone. Talk like it&rsquo;s a real call; hang up when you&rsquo;re done and you&rsquo;ll get a score.</p>}
          </>
        )}
      </section>

      {/* The script */}
      <section className="tp-card tr-pad tr-script">
        <div className="tr-script__h">
          <div className="tr-lab">Script</div>
          <button type="button" className="tr-link" onClick={() => setShowScript(v => !v)}>{showScript ? 'Hide' : 'Show'}</button>
        </div>
        {showScript && (
          <>
            <select className="tp-input tr-full" value={script.name} onChange={e => setScriptName(e.target.value)}>
              {!scripts.some(s => s.name === script.name) && <option value={script.name}>{script.name}</option>}
              {scripts.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
            <div className="tr-script__body">{scriptText}</div>
            <p className="tr-muted tr-small">{scripts.length ? 'Your club’s scripts from GHL (Workflows & Scripts).' : 'A practice script. Your club’s GHL scripts show here when they’re set up.'}</p>
          </>
        )}
      </section>
    </div>
  )
}
