import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pcmRate, floatToPcm16Base64, pcm16Base64ToFloat, resample, readEvent } from './voiceCall.js'

test('pcm rate from the audio format name', () => {
  assert.equal(pcmRate('pcm_16000'), 16000)
  assert.equal(pcmRate('pcm_44100'), 44100)
  assert.equal(pcmRate('ulaw_8000'), 16000)
  assert.equal(pcmRate(undefined), 16000)
})

test('16-bit PCM round trip, clipped to [-1, 1]', () => {
  const back = pcm16Base64ToFloat(floatToPcm16Base64(new Float32Array([0, 0.5, -0.5, 1, -1, 3])))
  const want = [0, 0.5, -0.5, 1, -1, 1]
  assert.equal(back.length, 6)
  want.forEach((w, i) => assert.ok(Math.abs(back[i] - w) < 0.001, `sample ${i}`))
  // Little-endian: 0.5 -> 0x3fff -> ff 3f
  assert.equal(floatToPcm16Base64(new Float32Array([0.5])), btoa(String.fromCharCode(0xff, 0x3f)))
})

test('resample keeps the ends and scales the length', () => {
  const r = resample(new Float32Array([0, 1, 0, -1]), 16000, 8000)
  assert.equal(r.length, 2)
  assert.equal(r[0], 0)
  assert.equal(r[1], -1)
  const same = new Float32Array([1, 2])
  assert.equal(resample(same, 16000, 16000), same)
})

test('server events', () => {
  assert.deepEqual(readEvent({ type: 'conversation_initiation_metadata', conversation_initiation_metadata_event: { conversation_id: 'c1', agent_output_audio_format: 'pcm_22050', user_input_audio_format: 'pcm_16000' } }),
    { kind: 'ready', conversationId: 'c1', outRate: 22050, inRate: 16000 })
  assert.deepEqual(readEvent({ type: 'agent_response', agent_response_event: { agent_response: 'Hello?' } }), { kind: 'line', role: 'lead', text: 'Hello?' })
  assert.deepEqual(readEvent({ type: 'user_transcript', user_transcription_event: { user_transcript: 'Hi' } }), { kind: 'line', role: 'you', text: 'Hi' })
  assert.deepEqual(readEvent({ type: 'ping', ping_event: { event_id: 7 } }), { kind: 'ping', eventId: 7 })
  assert.equal(readEvent({ type: 'audio', audio_event: { audio_base_64: 'AA==' } }).b64, 'AA==')
  assert.equal(readEvent({ type: 'interruption' }).kind, 'interrupt')
  assert.equal(readEvent({ type: 'vad_score' }).kind, 'other')
})
