// Turns a ticket attachment into the files Paychex will take. Paychex can't
// open a zip, and new-hire paperwork often arrives as one, so a zip is
// unpacked and each document inside is sent on its own. Pure apart from
// jszip, so it can be unit-tested.

const JSZip = require('jszip')
const { isAllowedFile, contentTypeFor } = require('../routes/hrFilesHelpers')

const MAX_ZIP_ENTRIES = 50
const MAX_UNZIPPED_BYTES = 150 * 1024 * 1024 // guards against a zip bomb

const isZip = name => /\.zip$/i.test(String(name || ''))

function baseName(path) {
  return String(path).split('/').pop()
}

// Folder junk a Mac or Windows zip carries along, never a real document.
function isJunk(path) {
  const base = baseName(path)
  return path.startsWith('__MACOSX/') || base.startsWith('.') || /^(thumbs\.db|desktop\.ini)$/i.test(base)
}

/**
 * Returns { files: [{ name, buffer, contentType }], skipped: [names] }.
 * Throws when the file can't be sent at all (wrong type, unreadable zip).
 */
async function filesForPaychex(fileName, buffer) {
  if (!isZip(fileName)) {
    if (!isAllowedFile(fileName)) throw new Error('Paychex only takes PDF, image, Word, Excel or text files')
    return { files: [{ name: fileName, buffer, contentType: contentTypeFor(fileName) }], skipped: [] }
  }

  let zip
  try {
    zip = await JSZip.loadAsync(buffer)
  } catch {
    throw new Error('The zip file could not be opened')
  }

  const entries = Object.values(zip.files).filter(e => !e.dir && !isJunk(e.name))
  if (entries.length > MAX_ZIP_ENTRIES) throw new Error(`The zip has more than ${MAX_ZIP_ENTRIES} files`)

  const files = []
  const skipped = []
  let total = 0
  for (const e of entries) {
    const name = baseName(e.name)
    if (!isAllowedFile(name)) { skipped.push(name); continue }
    const data = await e.async('nodebuffer')
    total += data.length
    if (total > MAX_UNZIPPED_BYTES) throw new Error('The zip is too large once unpacked')
    files.push({ name, buffer: data, contentType: contentTypeFor(name) })
  }
  if (!files.length) throw new Error('The zip has no PDF, image, Word, Excel or text files in it')
  return { files, skipped }
}

module.exports = { filesForPaychex, isZip, isJunk, baseName }
