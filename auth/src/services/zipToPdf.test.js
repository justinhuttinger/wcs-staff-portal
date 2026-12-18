const { test } = require('node:test')
const assert = require('node:assert/strict')
const zlib = require('node:zlib')
const JSZip = require('jszip')
const { PDFDocument } = require('pdf-lib')
const { combineZipToPdf, combinedName, combineNote, jpegOrientation } = require('./zipToPdf')

// An 8x4 red JPEG (landscape), no EXIF.
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAEAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdAHrB/9k=', 'base64')

// The same JPEG with an EXIF block saying "turn a quarter clockwise" (6).
function withOrientation(jpg, value) {
  const tiff = Buffer.alloc(26)
  tiff.write('MM', 0, 'latin1'); tiff.writeUInt16BE(42, 2); tiff.writeUInt32BE(8, 4)
  tiff.writeUInt16BE(1, 8) // one IFD entry
  tiff.writeUInt16BE(0x0112, 10); tiff.writeUInt16BE(3, 12); tiff.writeUInt32BE(1, 14); tiff.writeUInt16BE(value, 18)
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const seg = Buffer.alloc(4); seg.writeUInt16BE(0xffe1, 0); seg.writeUInt16BE(body.length + 2, 2)
  return Buffer.concat([jpg.subarray(0, 2), seg, body, jpg.subarray(2)])
}

// A w x h grey PNG.
function png(w, h) {
  const crc = buf => { let c, crcs = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcs[n] = c >>> 0 } let x = 0xffffffff; for (const b of buf) x = crcs[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0
  const raw = Buffer.alloc((w + 1) * h, 0x80); for (let y = 0; y < h; y++) raw[y * (w + 1)] = 0
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

async function pdfWithPages(n) {
  const d = await PDFDocument.create()
  for (let i = 0; i < n; i++) d.addPage([612, 792])
  return Buffer.from(await d.save())
}

async function zipOf(entries) {
  const z = new JSZip()
  for (const [name, body] of Object.entries(entries)) z.file(name, body)
  return z.generateAsync({ type: 'nodebuffer' })
}

test('PDFs keep their pages and photos get a page each, in folder order', async () => {
  const buf = await zipOf({
    'Hire/page 10.pdf': await pdfWithPages(1),
    'Hire/page 2.pdf': await pdfWithPages(2),
    'Hire/id.jpg': JPG,
    'Hire/sig.png': png(4, 8),
    'Hire/resume.docx': 'x',
    '__MACOSX/Hire/._id.jpg': 'x',
  })
  const r = await combineZipToPdf(buf)
  assert.deepEqual(r.included, ['id.jpg', 'page 2.pdf', 'page 10.pdf', 'sig.png'])
  assert.deepEqual(r.skipped, [{ name: 'resume.docx', reason: 'not a PDF or photo' }])
  const out = await PDFDocument.load(r.pdf)
  assert.equal(out.getPageCount(), 1 + 2 + 1 + 1)
  // The landscape photo gets a landscape page; the tall PNG a portrait one.
  const sizes = out.getPages().map(p => p.getSize())
  assert.ok(sizes[0].width > sizes[0].height)
  assert.ok(sizes[4].width < sizes[4].height)
})

test('a sideways phone photo is turned upright', async () => {
  const turned = withOrientation(JPG, 6)
  assert.equal(jpegOrientation(turned), 6)
  assert.equal(jpegOrientation(JPG), 1)
  const r = await combineZipToPdf(await zipOf({ 'photo.jpg': turned }))
  const page = (await PDFDocument.load(r.pdf)).getPage(0).getSize()
  // 8x4 stored, shown 4x8 once turned: a portrait page.
  assert.ok(page.width < page.height)
})

test('an unreadable file is left out, not fatal', async () => {
  const r = await combineZipToPdf(await zipOf({ 'a.pdf': await pdfWithPages(1), 'b.pdf': 'not a pdf' }))
  assert.deepEqual(r.included, ['a.pdf'])
  assert.deepEqual(r.skipped, [{ name: 'b.pdf', reason: 'could not be read' }])
})

test('a zip with nothing usable, or a broken zip, is refused', async () => {
  await assert.rejects(combineZipToPdf(await zipOf({ 'a.docx': 'x' })), /Nothing in the zip/)
  await assert.rejects(combineZipToPdf(Buffer.from('nope')), /could not be opened/)
})

test('names and notes', () => {
  assert.equal(combinedName('Paperwork.ZIP'), 'Paperwork.pdf')
  assert.equal(combineNote({ included: ['a', 'b'], skipped: [] }), '2 files combined')
  assert.equal(combineNote({ included: ['a'], skipped: [{ name: 'x.docx' }] }), '1 file combined; left out: x.docx')
})
