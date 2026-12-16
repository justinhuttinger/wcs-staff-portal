// Practice sales call: the browser side of an ElevenLabs Conversational AI
// session, spoken straight over its WebSocket (no SDK, so no new dependency).
//
// The server hands us a short-lived signed URL (the API key never reaches the
// browser) plus the dynamic variables that tell the agent which lead to play.
// We stream the mic as 16-bit PCM, play the agent's PCM back, and answer pings.
// The conversation id is reported so the server can fetch and grade the
// transcript after hang-up.

// ---- pure helpers (tested in voiceCall.test.mjs) ----

// "pcm_16000" -> 16000. Anything else falls back to 16000.
export function pcmRate(format) {
  const m = /^pcm_(\d{4,6})$/.exec(String(format || ''))
  return m ? Number(m[1]) : 16000
}

// Float32 [-1, 1] -> little-endian Int16 -> base64.
export function floatToPcm16Base64(samples) {
  const bytes = new Uint8Array(samples.length * 2)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

// base64 little-endian Int16 -> Float32.
export function pcm16Base64ToFloat(b64) {
  const bin = atob(b64)
  const n = Math.floor(bin.length / 2)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8)
    if (v >= 0x8000) v -= 0x10000
    out[i] = v / 0x8000
  }
  return out
}

// Linear resample (only used if ElevenLabs asks for a rate other than ours).
export function resample(samples, from, to) {
  if (from === to || !samples.length) return samples
  const n = Math.max(1, Math.round(samples.length * to / from))
  const out = new Float32Array(n)
  const step = (samples.length - 1) / Math.max(1, n - 1)
  for (let i = 0; i < n; i++) {
    const x = i * step
    const j = Math.floor(x)
    const f = x - j
    out[i] = samples[j] * (1 - f) + (samples[Math.min(j + 1, samples.length - 1)] * f)
  }
  return out
}

// One server event -> what the UI and audio player need to do.
export function readEvent(msg) {
  switch (msg && msg.type) {
    case 'conversation_initiation_metadata': {
      const e = msg.conversation_initiation_metadata_event || {}
      return { kind: 'ready', conversationId: e.conversation_id, outRate: pcmRate(e.agent_output_audio_format), inRate: pcmRate(e.user_input_audio_format) }
    }
    case 'audio': return { kind: 'audio', b64: (msg.audio_event || {}).audio_base_64 || '' }
    case 'agent_response': return { kind: 'line', role: 'lead', text: (msg.agent_response_event || {}).agent_response || '' }
    case 'user_transcript': return { kind: 'line', role: 'you', text: (msg.user_transcription_event || {}).user_transcript || '' }
    case 'interruption': return { kind: 'interrupt' }
    case 'ping': return { kind: 'ping', eventId: (msg.ping_event || {}).event_id }
    default: return { kind: 'other' }
  }
}

// ---- the live call ----

const WORKLET = `
class Mic extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (ch) this.port.postMessage(ch.slice(0))
    return true
  }
}
registerProcessor('wcs-mic', Mic)
`

// Starts the call. Returns { end(), setMuted(bool) }. Callbacks:
//   onStatus('connecting' | 'live' | 'ended'), onLine({ role, text }),
//   onSpeaking(bool), onConversationId(id), onError(message)
export async function startVoiceCall({ signedUrl, dynamicVariables, voiceId, onStatus, onLine, onSpeaking, onConversationId, onError }) {
  const RATE = 16000
  let ended = false
  let ready = false
  let inRate = RATE
  let nextAt = 0
  const playing = new Set()
  onStatus?.('connecting')

  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  const Ctx = window.AudioContext || window.webkitAudioContext
  const ctx = new Ctx({ sampleRate: RATE })
  const workletUrl = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
  await ctx.audioWorklet.addModule(workletUrl)
  URL.revokeObjectURL(workletUrl)
  const src = ctx.createMediaStreamSource(stream)
  const mic = new AudioWorkletNode(ctx, 'wcs-mic')
  const mute = ctx.createGain()
  mute.gain.value = 0
  src.connect(mic).connect(mute).connect(ctx.destination)

  const ws = new WebSocket(signedUrl)
  const send = (o) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(o)) }

  // Mic: gather ~100 ms, then send one chunk.
  let buf = []
  let have = 0
  let muted = false
  mic.port.onmessage = (e) => {
    if (!ready || ended) return
    // Muted: keep the stream going with silence so the agent doesn't time out.
    if (muted) e = { data: new Float32Array(e.data.length) }
    buf.push(e.data); have += e.data.length
    if (have < ctx.sampleRate / 10) return
    const all = new Float32Array(have)
    let o = 0
    for (const b of buf) { all.set(b, o); o += b.length }
    buf = []; have = 0
    send({ user_audio_chunk: floatToPcm16Base64(resample(all, ctx.sampleRate, inRate)) })
  }

  const speaking = () => onSpeaking?.(playing.size > 0)
  const stopPlayback = () => {
    for (const s of playing) { try { s.stop() } catch { /* already stopped */ } }
    playing.clear(); nextAt = 0; speaking()
  }
  let outRate = RATE
  const play = (b64) => {
    const pcm = pcm16Base64ToFloat(b64)
    if (!pcm.length) return
    const ab = ctx.createBuffer(1, pcm.length, outRate)
    ab.copyToChannel(pcm, 0)
    const node = ctx.createBufferSource()
    node.buffer = ab
    node.connect(ctx.destination)
    nextAt = Math.max(nextAt, ctx.currentTime + 0.02)
    node.start(nextAt)
    nextAt += ab.duration
    playing.add(node)
    node.onended = () => { playing.delete(node); speaking() }
    speaking()
  }

  const end = () => {
    if (ended) return
    ended = true
    stopPlayback()
    try { ws.close() } catch { /* closed */ }
    stream.getTracks().forEach(t => t.stop())
    try { mic.disconnect(); src.disconnect() } catch { /* gone */ }
    ctx.close().catch(() => {})
    onStatus?.('ended')
  }

  ws.onopen = () => send({
    type: 'conversation_initiation_client_data',
    dynamic_variables: dynamicVariables || {},
    ...(voiceId ? { conversation_config_override: { tts: { voice_id: voiceId } } } : {}),
  })
  ws.onmessage = (e) => {
    let msg
    try { msg = JSON.parse(e.data) } catch { return }
    const ev = readEvent(msg)
    if (ev.kind === 'ready') {
      ready = true; inRate = ev.inRate; outRate = ev.outRate
      onConversationId?.(ev.conversationId)
      onStatus?.('live')
    } else if (ev.kind === 'audio') play(ev.b64)
    else if (ev.kind === 'line' && ev.text.trim()) onLine?.({ role: ev.role, text: ev.text.trim() })
    else if (ev.kind === 'interrupt') stopPlayback()
    else if (ev.kind === 'ping') send({ type: 'pong', event_id: ev.eventId })
  }
  ws.onerror = () => { if (!ended) onError?.('Lost the connection to the practice call.') }
  // The agent can hang up too (end_call). Let its last words finish first.
  ws.onclose = () => {
    if (ended) return
    const wait = Math.max(0, (nextAt - ctx.currentTime) * 1000)
    setTimeout(end, Math.min(wait, 8000))
  }
  if (ctx.state === 'suspended') await ctx.resume()
  return { end, setMuted: (v) => { muted = !!v } }
}
