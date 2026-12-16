// Free-play practice GHL: after you text a contact, they text back.
// sendHook(action) is called for every free-play action; replies arrive via
// deliver(action). A newer text from you before they answer restarts the
// wait, so a burst of texts gets one reply. Changing world (Reset) drops
// anything still pending.
import { useCallback, useEffect, useRef, useState } from 'react'
import { trainingApi } from '../trainingApi'
import { getCallsConfig } from './callsConfig'
import { readDelayMs, replyRequest, typingMs } from './leadReplies.js'
import { loadSettings } from './practiceSettings.js'

export function useLeadReplies({ enabled, worldKey, getState, deliver }) {
  const [on, setOn] = useState(false)
  const [typing, setTyping] = useState(() => new Set())
  const timers = useRef(new Map())
  const gen = useRef(0)

  useEffect(() => {
    if (!enabled) return undefined
    let live = true
    getCallsConfig().then(c => { if (live) setOn(!!c.sms_replies) }).catch(() => {})
    return () => { live = false }
  }, [enabled])

  const setTypingFor = (id, v) => setTyping(s => { const n = new Set(s); if (v) n.add(id); else n.delete(id); return n })

  useEffect(() => {
    gen.current += 1
    for (const t of timers.current.values()) clearTimeout(t)
    timers.current.clear()
    setTyping(new Set())
  }, [worldKey])
  useEffect(() => () => { for (const t of timers.current.values()) clearTimeout(t) }, [])

  const onAction = useCallback((action) => {
    if (!on || action.type !== 'send_message' || !String(action.body || '').trim()) return
    const id = action.contact_id
    const mine = gen.current
    clearTimeout(timers.current.get(id))
    setTypingFor(id, false)
    timers.current.set(id, setTimeout(async () => {
      timers.current.delete(id)
      const req = replyRequest(getState() || {}, id, loadSettings().difficulty)
      if (!req) return
      let reply = null
      try { reply = (await trainingApi.smsReply(req)).reply } catch { return }
      if (!reply || mine !== gen.current) return
      // Something newer came in from you while we waited: answer that instead.
      const latest = replyRequest(getState() || {}, id)
      if (!latest || latest.messages.length !== req.messages.length) return
      setTypingFor(id, true)
      timers.current.set(id, setTimeout(() => {
        timers.current.delete(id)
        setTypingFor(id, false)
        if (mine === gen.current) deliver({ type: 'receive_message', contact_id: id, body: reply })
      }, typingMs(reply)))
    }, readDelayMs()))
  }, [on, getState, deliver])

  return { onAction, typing, enabled: on }
}
