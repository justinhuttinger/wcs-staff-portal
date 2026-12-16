'use strict'
const test = require('node:test')
const assert = require('node:assert')
const S = require('./socialPost')

const img = (w = 1080, h = 1350) => ({ path: 'a/1.jpg', url: 'https://x/1.jpg', type: 'image', mime: 'image/jpeg', width: w, height: h })
const vid = (duration = 20) => ({ path: 'a/1.mp4', url: 'https://x/1.mp4', type: 'video', mime: 'video/mp4', width: 1080, height: 1920, duration })
const base = { platforms: ['facebook', 'instagram'], page_id: 'p', ig_user_id: 'i', post_type: 'feed', caption: 'hi', media: [img()] }

test('a normal photo post is fine', () => {
  assert.deepStrictEqual(S.postProblems(base), [])
})

test('instagram rejects text-only and wrong ratios', () => {
  assert.ok(S.postProblems({ ...base, post_type: 'text', media: [] }).some(p => /Instagram needs a photo/.test(p)))
  assert.ok(S.postProblems({ ...base, media: [img(1080, 1920)] }).some(p => /4:5/.test(p)))
  assert.deepStrictEqual(S.postProblems({ ...base, platforms: ['facebook'], media: [img(1080, 1920)] }), [])
})

test('carousel, reel and story rules', () => {
  assert.ok(S.postProblems({ ...base, post_type: 'carousel' }).some(p => /at least 2/.test(p)))
  assert.deepStrictEqual(S.postProblems({ ...base, post_type: 'carousel', media: [img(), img()] }), [])
  assert.ok(S.postProblems({ ...base, post_type: 'reel' }).some(p => /needs a video/.test(p)))
  assert.deepStrictEqual(S.postProblems({ ...base, post_type: 'reel', media: [vid()] }), [])
  assert.ok(S.postProblems({ ...base, post_type: 'story', media: [vid(90)] }).some(p => /60 seconds/.test(p)))
})

test('caption limits', () => {
  const tags = Array.from({ length: 31 }, (_, i) => '#t' + i).join(' ')
  assert.ok(S.postProblems({ ...base, caption: tags }).some(p => /30 hashtags/.test(p)))
  assert.strictEqual(S.hashtagCount('a #b c#d #e'), 2)
})

test('plans pick the right endpoints', () => {
  assert.deepStrictEqual(S.igPlan({ post_type: 'feed', media: [vid()] }).item.media_type, 'REELS')
  assert.strictEqual(S.igPlan({ post_type: 'carousel', media: [img(), vid()] }).children.length, 2)
  assert.strictEqual(S.fbPlan({ post_type: 'carousel', media: [img(), img()] }).kind, 'multi_photo')
  assert.strictEqual(S.fbPlan({ post_type: 'text', media: [] }).kind, 'text')
  assert.strictEqual(S.fbPlan({ post_type: 'story', media: [img()] }).kind, 'photo_story')
})

test('final status and media cleaning', () => {
  assert.strictEqual(S.finalStatus(['facebook', 'instagram'], { facebook: { id: 1 }, instagram: { error: 'x' } }), 'partial')
  assert.strictEqual(S.finalStatus(['facebook'], { facebook: { id: 1 } }), 'posted')
  const m = S.cleanMedia([{ path: 'uploads/a/1.jpg' }, { path: 'uploads/b/2.jpg' }, { path: 'uploads/a/../b' }], 'uploads/a/')
  assert.deepStrictEqual(m.map(x => x.path), ['uploads/a/1.jpg'])
})
