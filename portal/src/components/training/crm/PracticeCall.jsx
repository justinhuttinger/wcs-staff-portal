// Practice sales call from the practice GHL: the trainee talks, through the
// browser mic, to an ElevenLabs voice agent playing this contact. It looks
// and works like GHL's own dialer: it rings straight away, you talk, you hang
// up. Then a Call review shows the score on the WCS University rubric, and
// the call is logged as answered (an AI lead always picks up) when you leave
// the review.
//
// Nothing is dialled and nothing reaches the real GHL: the "lead" is an AI.
// Lead settings (call type, difficulty, objection) are kept in this browser
// and apply from the next call.
import { useEffect, useMemo, useRef, useState } from 'react'
import { GModal, Field, Select } from './Form'
import { Icon } from './icons'
import { Avatar } from './ui'
import { fieldValue, fullName } from './crmData'
import { getCallsConfig } from './callsConfig'
import { loadSettings, saveSettings } from './practiceSettings'
import { useAiCall, clock } from '../calls/useAiCall'
import { OBJECTION_LABELS, PERSONALITY_LABELS, DIM_LABEL, shortType } from '../calls/labels'
import { getScripts } from '../calls/clubScripts'
import { pickScript, fillScript } from '../calls/scripts'

function guessType(contact) {
  const tags = (contact.tags || []).map(t => String(t).toLowerCase())
  if (tags.some(t => /expired|lapsed|no.?show/.test(t))) return 'expired_trial'
  if (tags.some(t => /trial|day one|day 1/.test(t))) return 'mid_trial'
  if (tags.some(t => /member/.test(t))) return 'new_member'
  return 'cold_lead'
}

const MicIcon = ({ off }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
)
const ScriptIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" />
  </svg>
)
const HangIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 9c-3.3 0-6.3 1-8.6 2.7-.6.4-.7 1.2-.3 1.8l1.6 2.2c.4.5 1.1.7 1.7.4l2.3-1.1c.5-.2.8-.8.7-1.3l-.3-1.6c1.9-.6 3.9-.6 5.8 0l-.3 1.6c-.1.5.2 1.1.7 1.3l2.3 1.1c.6.3 1.3.1 1.7-.4l1.6-2.2c.4-.6.3-1.4-.3-1.8C18.3 10 15.3 9 12 9z" />
  </svg>
)

function LeadSettings({ cfg, settings, onChange, contact, setup }) {
  const set = (k) => (v) => onChange({ ...settings, [k]: v })
  return (
    <div className="pd-set">
      <Field label="Call type">
        <Select value={settings.call_type} onChange={set('call_type')}
          options={[['auto', `Match the contact (${(cfg.call_types.find(t => t.key === guessType(contact)) || {}).label || 'Cold lead'})`], ...cfg.call_types.map(t => [t.key, t.label])]} />
      </Field>
      <div className="gx-row2">
        <Field label="Lead is" half><Select value={settings.difficulty} onChange={set('difficulty')} options={[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]} /></Field>
        <Field label="Main objection" half><Select value={settings.objection} onChange={set('objection')} options={['random', ...cfg.objections].map(k => [k, OBJECTION_LABELS[k] || k])} /></Field>
      </div>
      <Field label="Personality"><Select value={settings.personality} onChange={set('personality')} options={['random', ...(cfg.personalities || [])].map(k => [k, PERSONALITY_LABELS[k] || k])} /></Field>
      {!setup && <p>Applies from the next call. Voices vary by lead.</p>}
    </div>
  )
}

function Review({ result, contact, typeLabel, notes, onAgain, onDone, doneLabel }) {
  const g = result.grade
  const short = result.status === 'too_short'
  return (
    <GModal title="Call review" onClose={onDone} width={600}
      left={<span className="pd-logged"><Icon n="check" size={14} /> Logged as Answer</span>}
      foot={<>
        <button type="button" className="ghl-btn" onClick={onAgain}>Call again</button>
        <button type="button" className="ghl-btn pri" onClick={onDone}>{doneLabel}</button>
      </>}>
      <div className="pd-rv-meta">
        <div><span>Contact</span><b>{fullName(contact)}</b></div>
        <div><span>Call type</span><b>{typeLabel}</b></div>
        <div><span>Duration</span><b>{result.duration_secs ? clock(result.duration_secs) : '—'}</b></div>
        <div><span>Score</span><b>{short ? '—' : `${g.overall_score} / 100`}</b></div>
      </div>
      {short ? (
        <p className="pc-note">That call was too short to score. Have a real conversation and try again.</p>
      ) : (
        <>
          <table className="pd-rv-tbl">
            <thead><tr><th>Area</th><th>Score</th></tr></thead>
            <tbody>
              {Object.entries(g.stage_scores || {}).map(([k, v]) => (
                <tr key={k}><td>{DIM_LABEL(k)}</td><td><span className="pd-bar"><u style={{ width: `${Math.max(0, Math.min(100, v))}%` }} /></span>{v}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="pd-rv-fb"><b>What went well</b><p>{g.strengths}</p></div>
          <div className="pd-rv-fb"><b>Work on next</b><p>{g.improvements}</p></div>
        </>
      )}
      {notes.trim() && <div className="pd-rv-fb"><b>Your notes</b><p>{notes}</p></div>}
      {result.transcript && <details className="pc-tr"><summary>Transcript</summary><pre>{result.transcript}</pre></details>}
    </GModal>
  )
}

// onLog(outcome, note) records the call; onClose leaves. With onNext (the
// Manual Actions queue) the review's main button moves to the next contact.
// The phone icon first asks what kind of call it is (setup); the queue passes
// autoDial and rings straight away with the last choices. The Script button
// shows the club's call script for this kind of call (calls/scripts.js).
export default function PracticeCall({ contact, onClose, onLog, onNext, autoDial = false }) {
  const [cfg, setCfg] = useState(null)
  const [setup, setSetup] = useState(!autoDial)
  const [settings, setSettings] = useState(loadSettings)
  const [showSet, setShowSet] = useState(false)
  const [showNotes, setShowNotes] = useState(false)
  const [showScript, setShowScript] = useState(false)
  const [scripts, setScripts] = useState([])
  const [notes, setNotes] = useState('')
  const [typeKey, setTypeKey] = useState('')
  const logged = useRef(false)
  const c = useAiCall()

  const typeLabel = shortType(((cfg?.call_types || []).find(t => t.key === typeKey) || {}).label || '')

  const dial = () => {
    const s = loadSettings()
    const callType = s.call_type === 'auto' ? guessType(contact) : s.call_type
    setTypeKey(callType); setSetup(false)
    logged.current = false
    c.start({
      call_type: callType, difficulty: s.difficulty, objection: s.objection === 'random' ? undefined : s.objection, personality: s.personality === 'random' ? undefined : s.personality,
      contact: { first_name: contact.first_name, last_name: contact.last_name, tags: contact.tags || [], source: fieldValue(contact, 'utm_source', new Date()) || fieldValue(contact, 'contact_source', new Date()) || '' },
    })
  }

  // Ring as soon as the dialer opens when the queue asks for it, like GHL.
  useEffect(() => {
    let live = true
    getCallsConfig().then(x => { if (!live) return; setCfg(x); if (x.enabled && autoDial) dial() })
    getScripts().then(x => { if (live) setScripts(x) })
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const script = useMemo(() => pickScript(scripts, typeKey || (settings.call_type === 'auto' ? guessType(contact) : settings.call_type)), [scripts, typeKey, settings.call_type, contact])
  const scriptText = fillScript(script.script, { lead: fullName(contact), rep: (c.lead && c.lead.trainee_name) || '' })

  const hangUp = () => { if (!c.hangUp() && c.phase === 'connecting') onClose() }
  const changeSettings = (s) => setSettings(saveSettings(s))

  // An AI lead always answers, so a scored call is logged as Answer.
  const logOnce = () => {
    if (logged.current || !c.result) return
    logged.current = true
    const r = c.result
    const scored = r.grade && r.status !== 'too_short' ? `Practice call, scored ${r.grade.overall_score}` : 'Practice call'
    onLog('Answer', notes.trim() ? `${scored}. ${notes.trim()}` : scored)
  }
  const done = () => { logOnce(); if (onNext) onNext(); else onClose() }
  const again = () => { setNotes(''); setShowNotes(false); if (autoDial) dial(); else { c.reset(); setSetup(true) } }

  if (c.phase === 'result' && c.result) {
    return <Review result={c.result} contact={contact} typeLabel={typeLabel} notes={notes} onAgain={again} onDone={done} doneLabel={onNext ? 'Next contact' : 'Done'} />
  }

  const phase = setup ? 'setup' : c.phase === 'idle' ? 'connecting' : c.phase
  const status = !cfg ? 'Loading…'
    : !cfg.enabled ? 'Calling is off'
      : phase === 'setup' ? 'Practice call with an AI lead'
        : phase === 'connecting' ? 'Calling…'
          : phase === 'live' ? clock(c.secs)
            : phase === 'grading' ? 'Call ended · scoring…'
              : 'Call failed'

  return (
    <div className="pd" role="dialog" aria-label={`Call with ${fullName(contact)}`}>
      <div className="pd-h">
        <Avatar contact={contact} size={36} font={13} />
        <div className="pd-who">
          <b className="trunc">{fullName(contact) || contact.phone}</b>
          <span>{contact.phone || 'Practice line'}</span>
        </div>
        {cfg && cfg.enabled && phase !== 'setup' && (
          <button type="button" className={`pd-ic${showSet ? ' on' : ''}`} aria-label="Lead settings" title="Lead settings" onClick={() => setShowSet(v => !v)}><Icon n="gear" size={18} /></button>
        )}
        {(phase === 'setup' || phase === 'error' || phase === 'grading' || (cfg && !cfg.enabled)) && (
          <button type="button" className="pd-ic" aria-label="Close" onClick={onClose}><Icon n="x" size={18} /></button>
        )}
      </div>
      <div className={`pd-status ${phase}`}><i />{status}</div>
      {showSet && cfg && cfg.enabled && phase !== 'setup' && <LeadSettings cfg={cfg} settings={settings} onChange={changeSettings} contact={contact} />}

      {cfg && !cfg.enabled ? (
        <p className="pd-msg">Practice calls aren&rsquo;t switched on. An admin adds the ElevenLabs keys to the auth server.</p>
      ) : !cfg ? (
        <p className="pd-msg"><span className="pc-spin" /> Loading…</p>
      ) : phase === 'setup' ? (
        <>
          <LeadSettings cfg={cfg} settings={settings} onChange={changeSettings} contact={contact} setup />
          <div className="pd-end">
            <button type="button" className="pd-dial" onClick={dial}><Icon n="phone" size={16} /> Call</button>
          </div>
        </>
      ) : phase === 'error' ? (
        <div className="pd-msg pd-err">
          <p>{c.err || 'Something went wrong.'}</p>
          <button type="button" className="ghl-btn" onClick={dial}>Call again</button>
        </div>
      ) : phase === 'grading' ? (
        <p className="pd-msg"><span className="pc-spin" /> Scoring your call…</p>
      ) : (
        <>
          <div className="pd-keys">
            <button type="button" className={c.muted ? 'on' : ''} onClick={() => c.setMuted(!c.muted)} disabled={phase !== 'live'}><MicIcon off={c.muted} /><span>{c.muted ? 'Unmute' : 'Mute'}</span></button>
            <button type="button" className={showScript ? 'on' : ''} onClick={() => setShowScript(v => !v)}><ScriptIcon /><span>Script</span></button>
            <button type="button" className={showNotes ? 'on' : ''} onClick={() => setShowNotes(v => !v)}><Icon n="note" size={20} /><span>Notes</span></button>
          </div>
          {showScript && <div className="pd-script"><b>{script.name}</b>{scriptText}</div>}
          {showNotes && <textarea className="pd-notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes for this call" rows={3} />}
          <div className="pd-end">
            <button type="button" className="pd-hang" aria-label="Hang up" onClick={hangUp}><HangIcon /></button>
          </div>
        </>
      )}
    </div>
  )
}
