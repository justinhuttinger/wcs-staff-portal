// One practice call with an AI voice lead, as a hook: start it, talk, hang
// up, and it fetches the score. Used by the GHL dialer (crm/PracticeCall) and
// the Calls tab on the Training page (calls/CallStudio).
import { useCallback, useEffect, useRef, useState } from 'react'
import { trainingApi } from '../trainingApi'
import { startVoiceCall } from '../crm/voiceCall'

// phase: idle | connecting | live | grading | result | error
export function useAiCall() {
  const [phase, setPhase] = useState('idle')
  const [secs, setSecs] = useState(0)
  const [muted, setMutedState] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [lines, setLines] = useState([])
  const [lead, setLead] = useState(null) // the persona the server picked
  const [result, setResult] = useState(null)
  const [err, setErr] = useState('')
  const call = useRef(null)
  const ids = useRef({ call: null, conv: null })
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; call.current?.end() }
  }, [])
  useEffect(() => {
    if (phase !== 'live') return undefined
    const t = setInterval(() => setSecs(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [phase])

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

  // body: { call_type, difficulty, objection?, personality?, contact }
  const start = useCallback(async (body) => {
    call.current?.end()
    setPhase('connecting'); setSecs(0); setErr(''); setMutedState(false); setSpeaking(false); setLines([]); setResult(null); setLead(null)
    try {
      const st = await trainingApi.startCall(body)
      if (!alive.current) return
      ids.current = { call: st.call_id, conv: null }
      setLead(st.dynamic_variables || null)
      call.current = await startVoiceCall({
        signedUrl: st.signed_url,
        dynamicVariables: st.dynamic_variables,
        voiceId: st.voice_id,
        onStatus: (x) => {
          if (!alive.current) return
          if (x === 'live') setPhase('live')
          if (x === 'ended') { call.current = null; setSpeaking(false); grade() }
        },
        onLine: (l) => { if (alive.current) setLines(ls => [...ls, l].slice(-200)) },
        onSpeaking: (v) => { if (alive.current) setSpeaking(v) },
        onConversationId: (id) => { ids.current.conv = id },
        onError: (m) => { call.current?.end(); fail(m) },
      })
      if (!alive.current) call.current?.end()
    } catch (e) {
      call.current?.end()
      fail(e?.name === 'NotAllowedError' ? 'Allow the microphone to make practice calls.' : (e.message || 'Could not start the call.'))
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // true when there was a live call to hang up.
  const hangUp = () => { if (call.current) { call.current.end(); return true } return false }
  const setMuted = (v) => { setMutedState(v); call.current?.setMuted?.(v) }
  const reset = () => { call.current?.end(); call.current = null; setPhase('idle'); setResult(null); setErr(''); setLines([]); setLead(null) }

  return { phase, secs, muted, speaking, lines, lead, result, err, start, hangUp, setMuted, reset }
}

export const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.round(s) % 60).padStart(2, '0')}`
