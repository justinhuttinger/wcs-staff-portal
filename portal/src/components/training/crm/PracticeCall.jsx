// Practice sales call from the practice GHL: the trainee talks, through the
// browser mic, to an ElevenLabs voice agent playing this contact. Pick the
// situation and how hard the lead is, call, hang up, get graded on the WCS
// University rubric, then log the call like any other.
//
// Nothing is dialled and nothing reaches the real GHL: the "lead" is an AI.
import { useEffect, useRef, useState } from 'react'
import { trainingApi } from '../trainingApi'
import { GModal, Field, Select } from './Form'
import { Avatar } from './ui'
import { fieldValue, fullName } from './crmData'
import { CALL_OUTCOMES } from '../sim/store'
import { startVoiceCall } from './voiceCall'

const OBJECTION_LABELS = {
  random: 'Surprise me', cost: 'Price', time: 'No time', spouse: 'Has to ask their partner', intimidated: 'Intimidated by gyms',
  shopping: 'Shopping other gyms', past_gym: 'Never used their last gym', contract: 'No contracts',
}
const DIM_LABEL = (k) => k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

function guessType(contact) {
  const tags = (contact.tags || []).map(t => String(t).toLowerCase())
  if (tags.some(t => /expired|lapsed|no.?show/.test(t))) return 'expired_trial'
  if (tags.some(t => /trial|day one|day 1/.test(t))) return 'mid_trial'
  if (tags.some(t => /member/.test(t))) return 'new_member'
  return 'cold_lead'
}

export default function PracticeCall({ contact, onClose, onLog }) {
  const [cfg, setCfg] = useState(null)
  const [phase, setPhase] = useState('setup') // setup | connecting | live | grading | result | error
  const [pick, setPick] = useState({ call_type: guessType(contact), difficulty: 'medium', objection: 'random' })
  const [lines, setLines] = useState([])
  const [speaking, setSpeaking] = useState(false)
  const [secs, setSecs] = useState(0)
  const [result, setResult] = useState(null)
  const [err, setErr] = useState('')
  const call = useRef(null)
  const ids = useRef({ call: null, conv: null })
  const alive = useRef(true)
  const logRef = useRef(null)

  useEffect(() => {
    alive.current = true
    trainingApi.callsConfig().then(c => alive.current && setCfg(c)).catch(() => alive.current && setCfg({ enabled: false }))
    return () => { alive.current = false; call.current?.end() }
  }, [])
  useEffect(() => {
    if (phase !== 'live') return undefined
    const t = setInterval(() => setSecs(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [phase])
  useEffect(() => { logRef.current?.scrollTo(0, 1e6) }, [lines])

  const fail = (m) => { if (alive.current) { setErr(m); setPhase('error') } }

  // ElevenLabs needs a few seconds after hang-up to finish the transcript.
  const grade = async () => {
    setPhase('grading')
    const { call: id, conv } = ids.current
    if (!id || !conv) return fail('The call never connected, so there is nothing to grade.')
    for (let i = 0; i < 30 && alive.current; i++) {
      try {
        const r = await trainingApi.finishCall(id, conv)
        if (r && r.status !== 'processing') { if (alive.current) { setResult(r); setPhase('result') } return }
      } catch (e) { return fail(e.message || 'Could not grade the call.') }
      await new Promise(r => setTimeout(r, 2000))
    }
    fail('Grading is taking too long. Your call is saved; try again in a minute.')
  }

  const start = async () => {
    setPhase('connecting'); setLines([]); setSecs(0); setErr('')
    try {
      const s = await trainingApi.startCall({
        call_type: pick.call_type, difficulty: pick.difficulty, objection: pick.objection === 'random' ? undefined : pick.objection,
        contact: { first_name: contact.first_name, last_name: contact.last_name, tags: contact.tags || [], source: fieldValue(contact, 'utm_source', new Date()) || fieldValue(contact, 'contact_source', new Date()) || '' },
      })
      ids.current = { call: s.call_id, conv: null }
      call.current = await startVoiceCall({
        signedUrl: s.signed_url,
        dynamicVariables: s.dynamic_variables,
        onStatus: (st) => {
          if (!alive.current) return
          if (st === 'live') setPhase('live')
          if (st === 'ended') { call.current = null; grade() }
        },
        onLine: (l) => alive.current && setLines(v => [...v, l]),
        onSpeaking: (b) => alive.current && setSpeaking(b),
        onConversationId: (id) => { ids.current.conv = id },
        onError: (m) => { call.current?.end(); fail(m) },
      })
    } catch (e) {
      call.current?.end()
      fail(e?.name === 'NotAllowedError' ? 'Allow the microphone to practice a call.' : (e.message || 'Could not start the call.'))
    }
  }

  const hangUp = () => call.current?.end()
  const close = () => { call.current?.end(); onClose() }
  const log = (o) => { onLog(o, result && result.score != null ? `Practice call, scored ${result.score}` : 'Practice call'); onClose() }

  let body
  let foot = null
  if (!cfg) body = <p className="pc-note">Loading…</p>
  else if (!cfg.enabled) {
    body = (
      <div className="pc-note">
        <b>Practice calls are not switched on yet.</b>
        <p>An admin adds <code>ELEVENLABS_API_KEY</code> and <code>ELEVENLABS_TRAINING_AGENT_ID</code> to the auth server, then this button starts a voice call with an AI lead.</p>
      </div>
    )
  } else if (phase === 'setup') {
    body = (
      <>
        <p className="pc-note">You will talk to an AI playing <b>{fullName(contact)}</b> through your microphone. Nothing is dialled. Hang up when you are done and the call is graded.</p>
        <Field label="Call type"><Select value={pick.call_type} onChange={(v) => setPick(p => ({ ...p, call_type: v }))} options={cfg.call_types.map(t => [t.key, t.label])} /></Field>
        <div className="gx-row2">
          <Field label="Lead is" half><Select value={pick.difficulty} onChange={(v) => setPick(p => ({ ...p, difficulty: v }))} options={[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]} /></Field>
          <Field label="Main objection" half><Select value={pick.objection} onChange={(v) => setPick(p => ({ ...p, objection: v }))} options={['random', ...cfg.objections].map(k => [k, OBJECTION_LABELS[k] || k])} /></Field>
        </div>
      </>
    )
    foot = <button type="button" className="pc-call" onClick={start}>Start call</button>
  } else if (phase === 'connecting' || phase === 'live') {
    body = (
      <>
        <div className="pc-live">
          <span className={`pc-orb${speaking ? ' talk' : ''}`}><Avatar contact={contact} size={56} font={18} /></span>
          <div>
            <b>{fullName(contact)}</b>
            <span>{phase === 'connecting' ? 'Calling…' : `${clock(secs)} · ${speaking ? 'Talking' : 'Listening'}`}</span>
          </div>
        </div>
        <div className="pc-log" ref={logRef}>
          {lines.length ? lines.map((l, i) => <p key={i} className={l.role}><b>{l.role === 'you' ? 'You' : contact.first_name}</b>{l.text}</p>)
            : <p className="pc-empty">{phase === 'live' ? 'Say hello. The transcript shows here as you talk.' : ''}</p>}
        </div>
      </>
    )
    foot = <button type="button" className="pc-hang" onClick={hangUp}>Hang up</button>
  } else if (phase === 'grading') {
    body = <div className="pc-note pc-grading"><span className="pc-spin" /> Grading your call…</div>
  } else if (phase === 'result' && result) {
    const g = result.grade
    body = result.status === 'too_short'
      ? <p className="pc-note">That call was too short to grade. Have a real conversation and try again.</p>
      : (
        <>
          <div className="pc-score"><b>{g.overall_score}</b><span>/ 100</span><em>{result.duration_secs ? clock(result.duration_secs) : ''}</em></div>
          <div className="pc-dims">
            {Object.entries(g.stage_scores || {}).map(([k, v]) => (
              <div key={k}><span>{DIM_LABEL(k)}</span><i><u style={{ width: `${Math.max(0, Math.min(100, v))}%` }} /></i><b>{v}</b></div>
            ))}
          </div>
          <div className="pc-fb"><b>What went well</b><p>{g.strengths}</p></div>
          <div className="pc-fb"><b>Next time</b><p>{g.improvements}</p></div>
          {result.transcript && <details className="pc-tr"><summary>Transcript</summary><pre>{result.transcript}</pre></details>}
        </>
      )
    foot = (
      <span className="gx-cb-log pc-logbtns">
        <b>Log call</b>
        {CALL_OUTCOMES.map(o => <button key={o} type="button" className={o === 'Not Interested' ? 'ni' : o === 'Answer' ? 'an' : ''} onClick={() => log(o)}>{o}</button>)}
      </span>
    )
  } else {
    body = <p className="pc-note pc-err">{err || 'Something went wrong.'}</p>
    foot = <button type="button" className="pc-call" onClick={() => setPhase('setup')}>Try again</button>
  }

  return (
    <GModal title="Practice call" onClose={close} width={560} foot={foot}
      left={phase === 'setup' || phase === 'result' || phase === 'error' ? <span className="pc-tag">AI lead · practice only</span> : null}>
      {body}
    </GModal>
  )
}
