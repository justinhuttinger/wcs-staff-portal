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
import { useCallback, useEffect, useRef, useState } from 'react'
import { trainingApi } from '../trainingApi'
import { GModal, Field, Select } from './Form'
import { Icon } from './icons'
import { Avatar } from './ui'
import { fieldValue, fullName } from './crmData'
import { startVoiceCall } from './voiceCall'
import { getCallsConfig } from './callsConfig'
import { loadSettings, saveSettings } from './practiceSettings'

const OBJECTION_LABELS = {
  random: 'Any', cost: 'Price', time: 'No time', spouse: 'Has to ask their partner', intimidated: 'Intimidated by gyms',
  shopping: 'Shopping other gyms', past_gym: 'Never used their last gym', contract: 'No contracts',
}
const PERSONALITY_LABELS = {
  random: 'Any', chatty: 'Chatty', skeptical: 'Skeptical', rushed: 'In a rush', price_first: 'Price first', nervous: 'Nervous beginner',
  ex_athlete: 'Ex-athlete', parent: 'Busy parent', polite_maybe: 'Polite but noncommittal', detail: 'Lots of questions',
}
const DIM_LABEL = (k) => k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.round(s) % 60).padStart(2, '0')}`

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
const KeypadIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {[5, 12, 19].flatMap(y => [5, 12, 19].map(x => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" />))}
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
// autoDial and rings straight away with the last choices.
export default function PracticeCall({ contact, onClose, onLog, onNext, autoDial = false }) {
  const [cfg, setCfg] = useState(null)
  const [phase, setPhase] = useState(autoDial ? 'connecting' : 'setup') // setup | connecting | live | grading | result | error
  const [settings, setSettings] = useState(loadSettings)
  const [showSet, setShowSet] = useState(false)
  const [muted, setMuted] = useState(false)
  const [showNotes, setShowNotes] = useState(false)
  const [notes, setNotes] = useState('')
  const [secs, setSecs] = useState(0)
  const [result, setResult] = useState(null)
  const [err, setErr] = useState('')
  const [typeLabel, setTypeLabel] = useState('')
  const call = useRef(null)
  const ids = useRef({ call: null, conv: null })
  const alive = useRef(true)
  const logged = useRef(false)

  const fail = (m) => { if (alive.current) { setErr(m); setPhase('error') } }

  // ElevenLabs needs a few seconds after hang-up to finish the transcript.
  const grade = async () => {
    setPhase('grading')
    const { call: id, conv } = ids.current
    if (!id || !conv) return fail('The call never connected, so there is nothing to score.')
    for (let i = 0; i < 30 && alive.current; i++) {
      try {
        const r = await trainingApi.finishCall(id, conv)
        if (r && r.status !== 'processing') { if (alive.current) { setResult(r); setPhase('result') } return }
      } catch (e) { return fail(e.message || 'Could not score the call.') }
      await new Promise(r => setTimeout(r, 2000))
    }
    fail('Scoring is taking too long. Your call is saved; try again in a minute.')
  }

  const dial = useCallback(async (c) => {
    const s = loadSettings()
    const callType = s.call_type === 'auto' ? guessType(contact) : s.call_type
    setTypeLabel(((c.call_types.find(t => t.key === callType) || {}).label || '').replace(/\s*\(.*\)/, ''))
    setPhase('connecting'); setSecs(0); setErr(''); setMuted(false); setResult(null)
    logged.current = false
    try {
      const st = await trainingApi.startCall({
        call_type: callType, difficulty: s.difficulty, objection: s.objection === 'random' ? undefined : s.objection, personality: s.personality === 'random' ? undefined : s.personality,
        contact: { first_name: contact.first_name, last_name: contact.last_name, tags: contact.tags || [], source: fieldValue(contact, 'utm_source', new Date()) || fieldValue(contact, 'contact_source', new Date()) || '' },
      })
      if (!alive.current) return
      ids.current = { call: st.call_id, conv: null }
      call.current = await startVoiceCall({
        signedUrl: st.signed_url,
        dynamicVariables: st.dynamic_variables,
        voiceId: st.voice_id,
        onStatus: (x) => {
          if (!alive.current) return
          if (x === 'live') setPhase('live')
          if (x === 'ended') { call.current = null; grade() }
        },
        onConversationId: (id) => { ids.current.conv = id },
        onError: (m) => { call.current?.end(); fail(m) },
      })
      if (!alive.current) call.current?.end()
    } catch (e) {
      call.current?.end()
      fail(e?.name === 'NotAllowedError' ? 'Allow the microphone to make practice calls.' : (e.message || 'Could not start the call.'))
    }
  }, [contact]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ring as soon as the dialer opens, like GHL.
  useEffect(() => {
    alive.current = true
    getCallsConfig().then(c => {
      if (!alive.current) return
      setCfg(c)
      if (c.enabled && autoDial) dial(c)
    })
    return () => { alive.current = false; call.current?.end() }
  }, [dial, autoDial])
  useEffect(() => {
    if (phase !== 'live') return undefined
    const t = setInterval(() => setSecs(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [phase])

  const hangUp = () => { if (call.current) call.current.end(); else if (phase === 'connecting') onClose() }
  const toggleMute = () => { const v = !muted; setMuted(v); call.current?.setMuted?.(v) }
  const changeSettings = (s) => setSettings(saveSettings(s))

  // An AI lead always answers, so a scored call is logged as Answer.
  const logOnce = () => {
    if (logged.current || !result) return
    logged.current = true
    const scored = result.grade && result.status !== 'too_short' ? `Practice call, scored ${result.grade.overall_score}` : 'Practice call'
    onLog('Answer', notes.trim() ? `${scored}. ${notes.trim()}` : scored)
  }
  const done = () => { logOnce(); if (onNext) onNext(); else onClose() }
  const again = () => { setNotes(''); setShowNotes(false); setResult(null); if (autoDial) dial(cfg); else setPhase('setup') }

  if (phase === 'result' && result) {
    return <Review result={result} contact={contact} typeLabel={typeLabel} notes={notes} onAgain={again} onDone={done} doneLabel={onNext ? 'Next contact' : 'Done'} />
  }

  const status = !cfg ? 'Loading…'
    : !cfg.enabled ? 'Calling is off'
      : phase === 'setup' ? 'Practice call with an AI lead'
      : phase === 'connecting' ? 'Calling…'
        : phase === 'live' ? clock(secs)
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
            <button type="button" className="pd-dial" onClick={() => dial(cfg)}><Icon n="phone" size={16} /> Call</button>
          </div>
        </>
      ) : phase === 'error' ? (
        <div className="pd-msg pd-err">
          <p>{err || 'Something went wrong.'}</p>
          <button type="button" className="ghl-btn" onClick={() => dial(cfg)}>Call again</button>
        </div>
      ) : phase === 'grading' ? (
        <p className="pd-msg"><span className="pc-spin" /> Scoring your call…</p>
      ) : (
        <>
          <div className="pd-keys">
            <button type="button" className={muted ? 'on' : ''} onClick={toggleMute} disabled={phase !== 'live'}><MicIcon off={muted} /><span>{muted ? 'Unmute' : 'Mute'}</span></button>
            <button type="button" disabled title="Not used in practice"><KeypadIcon /><span>Keypad</span></button>
            <button type="button" className={showNotes ? 'on' : ''} onClick={() => setShowNotes(v => !v)}><Icon n="note" size={20} /><span>Notes</span></button>
          </div>
          {showNotes && <textarea className="pd-notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes for this call" rows={3} />}
          <div className="pd-end">
            <button type="button" className="pd-hang" aria-label="Hang up" onClick={hangUp}><HangIcon /></button>
          </div>
        </>
      )}
    </div>
  )
}
