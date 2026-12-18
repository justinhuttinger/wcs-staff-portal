// Combines the documents in a zip into one PDF, so paperwork that arrives
// zipped can be opened, shared and sent without anyone downloading and
// unpacking it. PDFs keep their pages; JPG and PNG photos become a page each,
// turned the right way up. Anything else (Word, HEIC, ...) can't be put in a
// PDF here and is listed as left out; the original zip is always kept.

const JSZip = require('jszip')
const { PDFDocument, degrees } = require('pdf-lib')
const { isJunk, baseName } = require('./paychexFiles')

const MAX_ZIP_ENTRIES = 100
const MAX_UNZIPPED_BYTES = 150 * 1024 * 1024 // guards against a zip bomb

const PAGE = { w: 612, h: 792 } // US Letter, in points
const MARGIN = 18

const kindOf = name => {
  const ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase()
  if (ext === 'pdf') return 'pdf'
  if (ext === 'jpg' || ext === 'jpeg') return 'jpg'
  if (ext === 'png') return 'png'
  return null
}

/**
 * EXIF orientation of a JPEG (1 = upright, 3 = upside down, 6 = needs a
 * quarter turn clockwise, 8 = a quarter turn counter-clockwise). Phones
 * store photos sideways and rely on this tag, which PDF viewers ignore.
 */
function jpegOrientation(buf) {
  try {
    if (buf.readUInt16BE(0) !== 0xffd8) return 1
    let off = 2
    while (off + 4 < buf.length) {
      const marker = buf.readUInt16BE(off)
      const len = buf.readUInt16BE(off + 2)
      if (marker === 0xffe1 && buf.toString('latin1', off + 4, off + 10) === 'Exif\0\0') {
        const tiff = off + 10
        const little = buf.toString('latin1', tiff, tiff + 2) === 'II'
        const u16 = o => (little ? buf.readUInt16LE(o) : buf.readUInt16BE(o))
        const u32 = o => (little ? buf.readUInt32LE(o) : buf.readUInt32BE(o))
        const ifd = tiff + u32(tiff + 4)
        const count = u16(ifd)
        for (let i = 0; i < count; i++) {
          const entry = ifd + 2 + i * 12
          if (u16(entry) === 0x0112) return u16(entry + 8) || 1
        }
        return 1
      }
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return 1 // start of image data
      off += 2 + len
    }
  } catch { /* unreadable EXIF: treat as upright */ }
  return 1
}

// Map the mirrored orientations onto the nearest plain turn.
const TURN = { 1: 0, 2: 0, 3: 180, 4: 180, 5: 90, 6: 90, 7: 270, 8: 270 }

async function addImagePage(doc, kind, bytes) {
  // A plain copy: pdf-lib misreads a Node Buffer that sits inside a shared pool.
  const raw = new Uint8Array(bytes)
  const img = kind === 'jpg' ? await doc.embedJpg(raw) : await doc.embedPng(raw)
  const turn = kind === 'jpg' ? TURN[jpegOrientation(bytes)] || 0 : 0
  const sideways = turn === 90 || turn === 270
  // How the photo looks once turned upright.
  const shownW = sideways ? img.height : img.width
  const shownH = sideways ? img.width : img.height
  const landscape = shownW > shownH
  const pw = landscape ? PAGE.h : PAGE.w
  const ph = landscape ? PAGE.w : PAGE.h
  const s = Math.min((pw - MARGIN * 2) / shownW, (ph - MARGIN * 2) / shownH, 1)
  const w = img.width * s
  const h = img.height * s
  const left = (pw - shownW * s) / 2
  const bottom = (ph - shownH * s) / 2

  const page = doc.addPage([pw, ph])
  // pdf-lib turns an image about its bottom-left corner, so shift that
  // corner to where the turned photo lands centred on the page.
  if (turn === 90) page.drawImage(img, { x: left, y: bottom + w, width: w, height: h, rotate: degrees(-90) })
  else if (turn === 270) page.drawImage(img, { x: left + h, y: bottom, width: w, height: h, rotate: degrees(90) })
  else if (turn === 180) page.drawImage(img, { x: left + w, y: bottom + h, width: w, height: h, rotate: degrees(180) })
  else page.drawImage(img, { x: left, y: bottom, width: w, height: h })
}

/**
 * Returns { pdf: Buffer, included: [names], skipped: [{ name, reason }] }.
 * Throws when the zip can't be opened or nothing in it can go in a PDF.
 */
async function combineZipToPdf(buffer) {
  let zip
  try {
    zip = await JSZip.loadAsync(buffer)
  } catch {
    throw new Error('The zip file could not be opened')
  }

  // Keep the order the files had in the zip's folders: "page 2" before "page 10".
  const entries = Object.values(zip.files)
    .filter(e => !e.dir && !isJunk(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
  if (entries.length > MAX_ZIP_ENTRIES) throw new Error(`The zip has more than ${MAX_ZIP_ENTRIES} files`)

  const doc = await PDFDocument.create()
  const included = []
  const skipped = []
  let total = 0
  for (const e of entries) {
    const name = baseName(e.name)
    const kind = kindOf(name)
    if (!kind) { skipped.push({ name, reason: 'not a PDF or photo' }); continue }
    const bytes = await e.async('nodebuffer')
    total += bytes.length
    if (total > MAX_UNZIPPED_BYTES) throw new Error('The zip is too large once unpacked')
    try {
      if (kind === 'pdf') {
        const src = await PDFDocument.load(new Uint8Array(bytes), { ignoreEncryption: true })
        const pages = await doc.copyPages(src, src.getPageIndices())
        pages.forEach(p => doc.addPage(p))
      } else {
        await addImagePage(doc, kind, bytes)
      }
      included.push(name)
    } catch {
      skipped.push({ name, reason: 'could not be read' })
    }
  }
  if (!included.length) throw new Error('Nothing in the zip could be put in a PDF')
  const pdf = Buffer.from(await doc.save())
  return { pdf, included, skipped }
}

/** "Paperwork.zip" -> "Paperwork.pdf" */
function combinedName(zipName) {
  return String(zipName || 'files').replace(/\.zip$/i, '') + '.pdf'
}

/** The line shown under the combined PDF: what went in, what was left out. */
function combineNote({ included, skipped }) {
  const parts = [`${included.length} file${included.length === 1 ? '' : 's'} combined`]
  if (skipped.length) parts.push(`left out: ${skipped.map(s => s.name).join(', ')}`)
  return parts.join('; ')
}

module.exports = { combineZipToPdf, combinedName, combineNote, jpegOrientation }
