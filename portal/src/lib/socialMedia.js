// Browser-side media handling for Marketing → Social and its upload link.
//
// Instagram only takes JPEG photos up to 8 MB, so every photo is re-encoded
// to JPEG here (and scaled down if huge) before it is uploaded. Files go
// straight to storage through a signed URL; the API never carries the bytes.

const MAX_EDGE = 2160
const JPEG_QUALITY = 0.9
const IG_MAX_IMAGE = 8 * 1024 * 1024

export const FEED_MIN = 0.8   // 4:5
export const FEED_MAX = 1.91  // 1.91:1

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not read that photo. Try a JPEG or PNG.'))
    img.src = src
  })
}

function toBlob(canvas, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not convert the photo'))), 'image/jpeg', quality))
}

// Draws (and optionally crops to `ratio`) an image into a JPEG under 8 MB.
async function imageToJpeg(img, ratio) {
  let sx = 0; let sy = 0; let sw = img.naturalWidth; let sh = img.naturalHeight
  if (ratio) {
    const r = sw / sh
    if (r > ratio) { const w = Math.round(sh * ratio); sx = Math.round((sw - w) / 2); sw = w }
    else if (r < ratio) { const h = Math.round(sw / ratio); sy = Math.round((sh - h) / 2); sh = h }
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(sw, sh))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(sw * scale)
  canvas.height = Math.round(sh * scale)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  let q = JPEG_QUALITY
  let blob = await toBlob(canvas, q)
  while (blob.size > IG_MAX_IMAGE && q > 0.5) { q -= 0.1; blob = await toBlob(canvas, q) }
  return { blob, width: canvas.width, height: canvas.height }
}

function videoInfo(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    const url = URL.createObjectURL(file)
    v.preload = 'metadata'
    v.onloadedmetadata = () => { resolve({ width: v.videoWidth, height: v.videoHeight, duration: v.duration }); URL.revokeObjectURL(url) }
    v.onerror = () => { resolve({}); URL.revokeObjectURL(url) }
    v.src = url
  })
}

// File -> { blob, name, mime, type, width, height, duration, preview }
export async function prepareFile(file) {
  if (/^video\//.test(file.type)) {
    const info = await videoInfo(file)
    return { blob: file, name: file.name, mime: file.type, type: 'video', ...info, preview: URL.createObjectURL(file) }
  }
  if (!/^image\//.test(file.type) && !/\.(heic|heif)$/i.test(file.name)) throw new Error(`${file.name} is not a photo or video`)
  const src = URL.createObjectURL(file)
  try {
    const img = await loadImage(src)
    const { blob, width, height } = await imageToJpeg(img)
    return { blob, name: file.name.replace(/\.[^.]+$/, '') + '.jpg', mime: 'image/jpeg', type: 'image', width, height, preview: URL.createObjectURL(blob) }
  } finally { URL.revokeObjectURL(src) }
}

// Re-crops an already-uploaded photo (by URL) to a ratio, as a new file.
export async function cropFromUrl(url, ratio, name = 'photo.jpg') {
  const img = await loadImage(url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now())
  const { blob, width, height } = await imageToJpeg(img, ratio)
  return { blob, name, mime: 'image/jpeg', type: 'image', width, height, preview: URL.createObjectURL(blob) }
}

function putWithProgress(url, blob, mime, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', mime)
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total) }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(
      xhr.status === 413 ? 'That file is too big to upload' : `Upload failed (HTTP ${xhr.status})`)))
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'))
    xhr.send(blob)
  })
}

// prepared: output of prepareFile. sign(files) -> { uploads: [{ path, signedUrl, url, type }] }
// onProgress(index, fraction). Returns media items ready to save on a post.
export async function uploadPrepared(prepared, sign, onProgress) {
  const { uploads } = await sign(prepared.map(p => ({ name: p.name, type: p.mime, size: p.blob.size })))
  const out = []
  for (let i = 0; i < prepared.length; i++) {
    const p = prepared[i]
    const u = uploads[i]
    await putWithProgress(u.signedUrl, p.blob, p.mime, f => onProgress?.(i, f))
    onProgress?.(i, 1)
    out.push({ path: u.path, url: u.url, type: p.type, mime: p.mime, width: p.width || null, height: p.height || null, duration: p.duration ? Math.round(p.duration * 10) / 10 : null, name: p.name })
  }
  return out
}

export function ratioProblem(m) {
  if (!m || m.type !== 'image' || !m.width || !m.height) return null
  const r = m.width / m.height
  if (r < FEED_MIN - 0.005) return { fix: FEED_MIN, label: 'Too tall for the Instagram feed', action: 'Crop to 4:5' }
  if (r > FEED_MAX + 0.005) return { fix: FEED_MAX, label: 'Too wide for the Instagram feed', action: 'Crop to 1.91:1' }
  return null
}

export const POST_TYPES = [
  { key: 'feed', label: 'Post', hint: 'One photo or video in the feed' },
  { key: 'carousel', label: 'Carousel', hint: '2–10 photos people swipe through' },
  { key: 'reel', label: 'Reel', hint: 'One vertical video' },
  { key: 'story', label: 'Story', hint: 'One photo or video, gone in 24 hours' },
  { key: 'text', label: 'Text', hint: 'Facebook only: words and a link' },
]
