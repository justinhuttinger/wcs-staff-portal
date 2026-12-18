// ABC Financial member data scraper — runs as Electron preload script
// Has full DOM access (same-origin not an issue in Electron)

const { ipcRenderer } = require('electron')

// WCS ABC app only: the check-in alert cues below are off in the Portal app.
// (ABC's own sounds are muted for the whole tab in tabs.js.)
const IS_ABC_APP = (() => {
  try { return ipcRenderer.sendSync('wcs-app-mode') === 'abc' } catch (e) { return false }
})()

// Login overlay for ABC
let overlayEl = null
function showABCOverlay() {
  if (overlayEl) return
  overlayEl = document.createElement('div')
  overlayEl.innerHTML = `
    <div style="position:fixed;inset:0;z-index:999999;background:#f4f5f7;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:'Inter',-apple-system,sans-serif;">
      <div style="position:relative;width:100px;height:100px;margin-bottom:24px;"><img src="data:image/png;base64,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" style="width:80px;height:80px;position:absolute;top:10px;left:10px;border-radius:50%;" /><div style="position:absolute;inset:0;border:3px solid #e2e4e8;border-top-color:#e53e3e;border-radius:50%;animation:wcs-spin 0.8s linear infinite;"></div></div>
      <p style="font-size:16px;font-weight:600;color:#1a1a2e;margin-bottom:8px;">Signing you in</p>
      <p style="font-size:13px;color:#8b90a5;">ABC Financial</p>
      <style>@keyframes wcs-spin{to{transform:rotate(360deg)}}</style>
    </div>`
  document.body.appendChild(overlayEl)
  setTimeout(() => { if (overlayEl) { overlayEl.remove(); overlayEl = null } }, 5000)
}

// Auto-fill ABC login form with vault credentials
let autoFilled = false
async function tryAutoFill() {
  if (autoFilled) return
  try {
    const creds = await ipcRenderer.invoke('get-credentials', 'abc')
    if (!creds) return

    // Look for any password field on the page (not just in forms)
    const passwordField = document.querySelector('input[type="password"]')
    if (!passwordField || !passwordField.offsetParent) return

    showABCOverlay()

    // Find username field nearby
    const container = passwordField.closest('form') || document.body
    const usernameField = container.querySelector('input[type="email"], input[type="text"], input[name*="user" i], input[name*="User"], input[name*="email" i], #Username, #username')
    if (!usernameField) return
    if (usernameField.value && passwordField.value) return

    // Use native input setter to bypass framework bindings (React/Angular)
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set

    usernameField.focus()
    nativeInputValueSetter.call(usernameField, creds.username)
    usernameField.dispatchEvent(new Event('input', { bubbles: true }))
    usernameField.dispatchEvent(new Event('change', { bubbles: true }))

    passwordField.focus()
    nativeInputValueSetter.call(passwordField, creds.password)
    passwordField.dispatchEvent(new Event('input', { bubbles: true }))
    passwordField.dispatchEvent(new Event('change', { bubbles: true }))
    autoFilled = true

    // Submit
    setTimeout(() => {
      const submitBtn = container.querySelector('button[type="submit"], input[type="submit"], button:not([type])')
      if (submitBtn) submitBtn.click()
      else if (container.tagName === 'FORM') container.submit()
    }, 100)

    console.log('[WCS Scraper] Auto-filled ABC login')
  } catch (err) {
    console.log('[WCS Scraper] Auto-fill skipped:', err.message)
  }
}

let memberData = {}

const fieldSelectors = {
  firstName:   ['#firstName', '[name="personalSection.firstName.value"]'],
  lastName:    ['#lastName',  '[name="personalSection.lastName.value"]'],
  email:       ['#email', '#emailAddress', '[name="personalSection.email.value"]', '[name="personalSection.emailAddress.value"]'],
  phone:       ['#cellNumber', '#homeNumber', '#homePhone', '#phone',
                '[name="personalSection.cellNumber.value"]',
                '[name="personalSection.homeNumber.value"]',
                '[name="personalSection.homePhone.value"]'],
  salesperson: ['#salesPersonIdInput', '[name="agreementSection.salesPersonName"]'],
}

function getDoc() {
  try {
    const mainFrame = document.querySelector('#main')
    if (mainFrame && mainFrame.contentDocument && mainFrame.contentDocument.body) {
      return mainFrame.contentDocument
    }
  } catch(e) {}
  return document
}

function scrapeAll() {
  const doc = getDoc()
  let changed = false
  Object.entries(fieldSelectors).forEach(([key, selectors]) => {
    for (const sel of selectors) {
      try {
        const el = doc.querySelector(sel)
        if (el && el.value && el.value.trim().length > 1) {
          const newVal = el.value.trim()
          const oldVal = memberData[key] || ''
          if (newVal.length >= oldVal.length && newVal !== oldVal) {
            memberData[key] = newVal
            changed = true
          }
          break
        }
      } catch(e) {}
    }
  })

  if (changed && Object.keys(memberData).length > 0) {
    ipcRenderer.send('abc-member-data', { ...memberData })
  }
}

// --- Post-signup Next Steps trigger -----------------------------------------
// Signing an agreement loads StandAloneAgreementPdfCommand.pml in #main. Then
// ABC opens POS (PointOfSaleCommand3.pml, referrer = that PDF) with a pending
// sale for the due-today amount. Paying it doesn't reload the page:
// page.pendingPosTransactionActive turns false and #lastSaleReceiptNumber
// gets a "<club>-n-n" receipt number.
//
// WCS ABC: the PDF only arms the popup; main opens it once that pending sale is
// paid (signup-trigger.js). Portal app: the PDF opens it, as before.

// POS sale state from the POS frame's `page` object + the last receipt text.
function posSaleState(page, receiptText) {
  const pendingId = (page && page.pendingTransactionId) ? String(page.pendingTransactionId) : ''
  const active = !!(page && page.pendingPosTransactionActive === true)
  const paid = !!pendingId && !active && /^\d+-\d+-\d+$/.test(String(receiptText || '').trim())
  return { pendingId, active, paid }
}

// Due-today total on the agreement form (Payment Amounts first-month rows), or
// null when it can't be read. Only an exact 0 lets the popup skip POS.
function readDueToday(doc) {
  if (!doc) return null
  const inputs = [...doc.querySelectorAll('#agreementForm input[id^="pay"][id$="FIRST_MONTH_CODE"], #agreementForm input[name^="pay"][name$="FIRST_MONTH_CODE"]')]
  if (!inputs.length) return null
  let sum = 0
  for (const el of inputs) {
    const raw = String(el.value || '').replace(/[$,\s]/g, '')
    if (!/^-?\d+(\.\d+)?$/.test(raw)) return null
    sum += Number(raw)
  }
  return Math.round(sum * 100) / 100
}

let lastDueToday = null
let afterSignedPdf = false
const posSent = { pending: '', paid: '' }

function trackDueToday() {
  const doc = eaeDoc(/^\/eae\/[a-z]+\.spr$/i)
  if (!doc) return
  const due = readDueToday(doc)
  if (due !== null) lastDueToday = due
}

function watchPosSale() {
  if (!afterSignedPdf) return
  let frame, doc
  try {
    frame = document.querySelector('#main')
    doc = frame && frame.contentDocument
  } catch (e) { return }
  if (!doc || !/^\/PointOfSaleCommand3\.pml$/i.test(doc.location.pathname)) return
  if (!/StandAloneAgreementPdfCommand/i.test(doc.referrer || '')) return
  const receipt = doc.getElementById('lastSaleReceiptNumber')
  const state = posSaleState(frame.contentWindow && frame.contentWindow.page, receipt && receipt.textContent)
  if (!state.pendingId) return
  if (state.active && posSent.pending !== state.pendingId) {
    posSent.pending = state.pendingId
    ipcRenderer.send('abc-pos-pending', { saleId: state.pendingId })
  }
  if (state.paid && posSent.paid !== state.pendingId) {
    posSent.paid = state.pendingId
    afterSignedPdf = false
    ipcRenderer.send('abc-pos-paid', { saleId: state.pendingId, receipt: receipt.textContent.trim() })
  }
}

// Watch #main iframe for confirmation page
function watchMainFrame() {
  const mainFrame = document.querySelector('#main')
  if (!mainFrame || mainFrame._wcsWatching) return
  mainFrame._wcsWatching = true
  mainFrame.addEventListener('load', () => {
    try {
      const doc = mainFrame.contentDocument
      const url = doc && doc.location.href
      if (url && url.includes('StandAloneAgreementPdfCommand.pml')) {
        scrapeAll() // Final scrape
        const staffName = scrapeStaffName()
        const data = staffName ? { ...memberData, staffName } : { ...memberData }
        if (IS_ABC_APP) {
          ipcRenderer.send('abc-signup-armed', { ...data, dueToday: lastDueToday })
          afterSignedPdf = true
        } else {
          ipcRenderer.send('abc-signup-detected', data)
        }
        lastDueToday = null
        memberData = {} // Reset for next signup
      } else if (IS_ABC_APP && afterSignedPdf && doc) {
        // $0 due today: ABC has no POS sale to wait for.
        const page = mainFrame.contentWindow && mainFrame.contentWindow.page
        const isPendingPos = /^\/PointOfSaleCommand3\.pml$/i.test(doc.location.pathname) &&
          !!(page && page.pendingPosTransactionActive === true)
        ipcRenderer.send('abc-main-page', { isPendingPos })
        if (!/^\/PointOfSaleCommand3\.pml$/i.test(doc.location.pathname)) afterSignedPdf = false
      }
    } catch(e) {}
  })
}

// ── Member profile: "Book Day One" button ───────────────────────────────────
// ABC's member screens render inside the #main iframe (sometimes nested
// further). Unlike scrapeAll() above, which accumulates across a signup, this
// reads the page FRESH on every call so the popup never carries a previous
// member's details.

function collectDocs() {
  const docs = [document]
  for (let i = 0; i < docs.length && docs.length < 10; i++) {
    let frames = []
    try { frames = docs[i].querySelectorAll('iframe, frame') } catch (e) {}
    frames.forEach(f => {
      try { if (f.contentDocument && f.contentDocument.body) docs.push(f.contentDocument) } catch (e) {}
    })
  }
  return docs
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const profileLabels = {
  firstName: /^first\s*name\s*:?\*?$/i,
  lastName:  /^last\s*name\s*:?\*?$/i,
  email:     /^e-?mail(\s*address)?\s*:?\*?$/i,
  phone:     /^(cell|mobile)(\s*(phone|number|#))?\s*:?\*?$/i,
  homePhone: /^(home\s*)?phone(\s*(number|#))?\s*:?\*?$/i,
}

function isValid(key, v) {
  if (!v) return false
  if (key === 'email') return EMAIL_RE.test(v)
  if (key === 'phone' || key === 'homePhone') return v.replace(/\D/g, '').length >= 10
  return v.length > 1 && v.length < 60 && !/:$/.test(v)
}

// The ABC shell's member search box reuses id="firstName"/"lastName"
// (name="memberSearchFirstName"), so search inputs never count as profile data.
function isSearchInput(el) {
  return !!el && ((el.name || '').indexOf('memberSearch') === 0 ||
    (el.classList && el.classList.contains('search-input')))
}

function readField(el) {
  if (!el || isSearchInput(el)) return ''
  // Hidden edit dialogs on the member record hold stale/other-member values.
  if (el.closest && el.closest('.modal, .fake-modal-bootstrap')) return ''
  if ('value' in el && typeof el.value === 'string' && el.tagName !== 'BUTTON') return el.value.trim()
  const input = el.querySelector && el.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea')
  if (input) return isSearchInput(input) ? '' : (input.value || '').trim()
  return (el.textContent || '').replace(/\s+/g, ' ').trim()
}

// Label-based lookup: find a short element whose text is the label, then read
// the field it belongs to (label[for], the next cell, or the next sibling).
function findByLabel(doc, re) {
  const candidates = doc.querySelectorAll('label, td, th, span, div, dt, b, strong')
  for (const el of candidates) {
    if (el.children.length > 2) continue
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim()
    if (!text || text.length > 30 || !re.test(text)) continue
    if (el.tagName === 'LABEL' && el.htmlFor) {
      const target = doc.getElementById(el.htmlFor)
      if (target) return readField(target)
    }
    const cell = el.closest('td, th, dt')
    const next = (cell || el).nextElementSibling
    if (next) {
      const v = readField(next)
      if (v) return v
    }
  }
  return ''
}

// ABC member record (Personal tab, inside the #main frame) tags each value with
// data-automation-id. Empty values render as "--". Hidden edit dialogs in the
// same frame reuse similar fields, so anything inside a modal is skipped.
function readRecord(doc, id) {
  for (const el of doc.querySelectorAll(`[data-automation-id="${id}"]`)) {
    if (el.closest('.modal, .fake-modal-bootstrap')) continue
    const v = readField(el)
    if (v && v !== '--') return v
  }
  return ''
}

// WCS club name -> ABC club number, longest numbers first so '7655' (Eugene)
// can't shadow a longer prefix. This preload is sandboxed and can't read
// clubs.json itself, so main.js hands the map over (see 'wcs-club-numbers').
const CLUB_NUMBERS = (() => {
  try { return ipcRenderer.sendSync('wcs-club-numbers') || {} } catch (e) { return {} }
})()

// ABC shows names in caps ("JANE  DOE"); title-case them for the booking form.
function tidyName(s) {
  return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])\S/g, c => c.toUpperCase()) : s
}

function scrapeRecord(doc, out) {
  if (!out.firstName || !out.lastName) {
    // Personal tab uses "name"; the member Dashboard header uses "memberFullName".
    const full = readRecord(doc, 'name') || readRecord(doc, 'memberFullName')
    const parts = (full || '').split(/\s+/).filter(Boolean)
    // Drop a lone middle initial: "JANE Q DOE" -> Jane / Doe
    if (parts.length > 2 && /^[A-Za-z]\.?$/.test(parts[1])) parts.splice(1, 1)
    if (parts.length >= 2) {
      out.firstName = out.firstName || tidyName(parts[0])
      out.lastName = out.lastName || tidyName(parts.slice(1).join(' '))
    }
  }
  const email = readRecord(doc, 'emailAddress')
  if (!out.email && isValid('email', email)) out.email = email
  const cell = readRecord(doc, 'cellPhone')
  const primary = readRecord(doc, 'homePhone')    // labelled "Primary Phone"
  if (!out.cellPhone && isValid('phone', cell)) out.cellPhone = cell
  if (!out.primaryPhone && isValid('phone', primary)) out.primaryPhone = primary
  if (!out.phone) out.phone = out.cellPhone || out.primaryPhone || ''
  if (!out.barcode) out.barcode = readRecord(doc, 'barcode')
  if (!out.birthday) out.birthday = readRecord(doc, 'birthday')   // "Date of Birth"
  // Agreement numbers start with the home club number (3093503785 -> 30935 Salem).
  if (!out.agreementNumber) {
    const a = (readRecord(doc, 'agreementNumber') || findByLabel(doc, /^agreement\s*(#|number)$/i) || '').replace(/\D/g, '')
    if (a.length >= 8) {
      out.agreementNumber = a
      const hit = Object.entries(CLUB_NUMBERS).find(([, num]) => a.startsWith(num))
      if (hit) out.homeClub = hit[0]
    }
  }
  // The Dashboard's Personal card has no automation ids: <dt>BIRTHDAY</dt><dd>…</dd>
  if (!out.birthday) {
    const b = findByLabel(doc, /^(birthday|date of birth)$/i)
    if (b && b !== '--') out.birthday = b
  }
}

function scrapeProfile() {
  const out = {}
  const docs = collectDocs()
  for (const doc of docs) {
    try { scrapeRecord(doc, out) } catch (e) {}
  }
  const keys = ['firstName', 'lastName', 'email', 'phone']
  for (const doc of docs) {
    for (const key of keys) {
      if (out[key]) continue
      for (const sel of fieldSelectors[key]) {
        try {
          for (const el of doc.querySelectorAll(sel)) {
            const v = readField(el)
            if (isValid(key, v)) { out[key] = v; break }
          }
          if (out[key]) break
        } catch (e) {}
      }
    }
  }
  for (const doc of docs) {
    for (const key of Object.keys(profileLabels)) {
      const target = key === 'homePhone' ? 'phone' : key
      if (out[target]) continue
      try {
        const v = findByLabel(doc, profileLabels[key])
        if (isValid(key, v)) out[target] = v
      } catch (e) {}
    }
  }
  return out
}

// The ABC employee signed in to this workstation. ABC pages set
// `var userMonitoringInfo = {..."employeeName":"First M Last",...}` in the
// shell and/or the #main frame. contextIsolation is off for ABC tabs, so the
// page's globals are readable; inline script text is the fallback. Used as the
// staff name when the launcher has no portal sign-in (WCS ABC app).
const EMPLOYEE_RE = /"employeeName"\s*:\s*"([^"]+)"/
function scrapeStaffName() {
  for (const doc of collectDocs()) {
    try {
      const info = doc.defaultView && doc.defaultView.userMonitoringInfo
      if (info && info.employeeName) return String(info.employeeName).trim()
    } catch (e) {}
    try {
      for (const s of doc.querySelectorAll('script:not([src])')) {
        const m = EMPLOYEE_RE.exec(s.textContent || '')
        if (m) return m[1].trim()
      }
    } catch (e) {}
  }
  return ''
}

// Prohibition for our buttons. @font-face can't be declared inside a shadow
// root, and ABC's CSP could block a font URL, so the bytes come from main and
// are registered on each document (top shell, and the #main frame, which is
// a new document on every navigation) as a FontFace.
const DISPLAY_FONT = "'WCS Prohibition','Inter',-apple-system,'Segoe UI',sans-serif"
let displayFontBytes
function ensureDisplayFont(doc) {
  try {
    if (!doc || doc.__wcsFont) return
    doc.__wcsFont = true
    if (displayFontBytes === undefined) displayFontBytes = ipcRenderer.sendSync('wcs-display-font') || null
    if (!displayFontBytes) return
    // Regular, upright Prohibition only: no italic or oblique (Justin, 2026-12-16).
    const face = new doc.defaultView.FontFace('WCS Prohibition', displayFontBytes, { style: 'normal' })
    doc.fonts.add(face)
    face.load().catch((err) => console.log('[WCS font] load failed in ' + doc.location.pathname + ': ' + err))
  } catch (e) { console.log('[WCS font] error: ' + e.message) }
}

// Actions toolbar: a collapsed "Actions" tab that expands into a list of member
// actions. Add future actions to TOOLBAR_ACTIONS.
// Line icons for the Quick Links tiles and the Actions menu, in the portal's
// WCS look (Justin, 2026-12-16: red line icons in place of emoji). Constant
// markup: never build these from page data.
const WCS_ICON_PATHS = {
  shield: 'M10 2.5 4 5v4.5c0 3.8 2.6 6.6 6 8 3.4-1.4 6-4.2 6-8V5zM7.5 10l1.8 1.8L12.8 8',
  star: 'm10 2.8 2.2 4.6 5 .6-3.7 3.4 1 5-4.5-2.5-4.5 2.5 1-5L2.8 8l5-.6z',
  calPlus: 'M3.5 5h13v12h-13zM3.5 8.5h13M7 3v3.5M13 3v3.5M10 11v4M8 13h4',
  tour: 'M2.5 10h2M15.5 10h2M4.5 7v6M15.5 7v6M6.5 5.5v9M13.5 5.5v9M6.5 10h7',
  cal: 'M3.5 5h13v12h-13zM3.5 8.5h13M7 3v3.5M13 3v3.5M7 11.5h1.5M11.5 11.5H13M7 14.5h1.5',
  cancel: 'M5 2.5h7l3.5 3.5v11.5H5zM12 2.5V6h3.5M8 10.5l4 4M12 10.5l-4 4',
  briefcase: 'M3 7h14v9.5H3zM7.5 7V5h5v2M3 11h14',
  wrench: 'M12.5 3a3.5 3.5 0 0 0-3.3 4.6L3.5 13.3a1.4 1.4 0 0 0 2 2l5.7-5.7A3.5 3.5 0 0 0 16 6.3l-2 2-2-.3-.3-2 2-2a3.5 3.5 0 0 0-1.2-1',
}
function wcsIcon(name) {
  return '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + WCS_ICON_PATHS[name] + '"/></svg>'
}

const TOOLBAR_ACTIONS = [
  {
    id: 'dayone', icon: 'calPlus', label: 'Book Day One',
    title: 'Open the Day One booking widget prefilled with this member',
    run(data) { ipcRenderer.send('abc-book-day-one', data) },
  },
  {
    id: 'vip', icon: 'star', label: 'VIPs',
    title: "Open this club's staff VIP referral form with this member as the referrer",
    run(data) { ipcRenderer.send('abc-open-vip', data) },
  },
  {
    id: 'cancel', icon: 'cancel', label: 'Cancel Tool',
    title: "Open the Cancel Tool with this member's barcode, email and home club filled in",
    run(data) { ipcRenderer.send('abc-open-cancel-tool', data) },
  },
  // WCS ABC admin: only on ABC's Settings page, only for ADMIN_ABC_NAMES.
  {
    id: 'admin', icon: 'wrench', label: 'Admin', admin: true,
    title: "Change this PC's club and ABC URL",
    run() { ipcRenderer.send('abc-open-admin') },
  },
]

// ABC employees (as logged in to ABC, middle initials ignored) who get the
// Admin action. Gated on the ABC login, since WCS ABC has no portal sign-in.
const ADMIN_ABC_NAMES = ['justin huttinger']

function isAdminStaff() {
  const name = String(scrapeStaffName() || '').toLowerCase()
    .split(/\s+/).filter(p => p.length > 1).join(' ')
  return ADMIN_ABC_NAMES.includes(name)
}

function onSettingsPage() {
  try {
    const frame = document.querySelector('#main')
    const href = frame && frame.contentWindow && frame.contentWindow.location.href
    return /SettingsMenuCommand\.pml/i.test(href || '')
  } catch (e) {
    return false
  }
}

let toolbarHost = null
let toolbarOpen = false
function ensureToolbar() {
  if (toolbarHost && document.body.contains(toolbarHost)) return toolbarHost
  toolbarHost = document.createElement('div')
  toolbarHost.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:999998;display:none;'
  const root = toolbarHost.attachShadow({ mode: 'closed' })
  root.innerHTML = `
    <style>
      /* Font on .bar, not :host: ABC's page CSS targets the host div from
         outside and beats a :host rule, which is why Actions kept ABC's font.
         The portal's WCS look (2026-12-16): ink, white, one red, near-square
         edges, hairlines, red line icons. */
      .bar,.bar *{font-style:normal;font-synthesis:none}
      .bar{display:flex;flex-direction:column;align-items:flex-end;gap:8px;
        font:400 20px ${DISPLAY_FONT};letter-spacing:.03em;color:#16181d}
      .actions{display:none;flex-direction:column;min-width:230px;background:#fff;
        border:1px solid #16181d;border-radius:4px;box-shadow:0 10px 30px rgba(0,0,0,.18);overflow:hidden}
      .bar.open .actions{display:flex}
      .who{padding:10px 14px 8px;border-bottom:2px solid #16181d;font:800 10.5px/1.2 'Inter','Segoe UI',Arial,sans-serif;
        letter-spacing:.14em;text-transform:uppercase;color:rgba(22,24,29,.62);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:300px}
      .who:empty{display:none}
      .action{display:flex;align-items:center;gap:12px;padding:10px 16px 10px 10px;border:0;border-bottom:1px solid rgba(0,0,0,.08);
        background:#fff;color:#16181d;font:inherit;text-transform:uppercase;cursor:pointer;white-space:nowrap;text-align:left}
      .action:last-child{border-bottom:0}
      .action:hover,.action:focus-visible{background:#f4f4f2;outline:none}
      .ico{width:36px;height:36px;border-radius:4px;background:#f4f4f2;color:#ff0000;display:grid;place-items:center;flex:none}
      .action:hover .ico{background:#fff}
      .toggle{display:flex;align-items:center;gap:10px;height:48px;padding:0 20px;border:0;border-radius:4px;
        background:#16181d;color:#fff;font:inherit;font-size:21px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25)}
      .toggle:hover{background:#000}
      .mark{width:8px;height:8px;background:#ff0000}
      .chev{display:inline-flex;transition:transform .15s;transform:rotate(180deg)}
      .bar.open .chev{transform:none}
    </style>
    <div class="bar">
      <div class="actions"><div class="who"></div></div>
      <button type="button" class="toggle" title="Member actions"><span class="mark"></span><span>ACTIONS</span><span class="chev"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 9l4-5 4 5" fill="none" stroke="#fff" stroke-width="2"/></svg></span></button>
    </div>`
  const bar = root.querySelector('.bar')
  const actions = root.querySelector('.actions')
  const buttons = []
  for (const a of TOOLBAR_ACTIONS) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'action'
    btn.dataset.admin = a.admin ? '1' : ''
    btn.title = a.title
    btn.innerHTML = '<span class="ico">' + wcsIcon(a.icon) + '</span>'
    btn.appendChild(document.createTextNode(a.label))
    btn.addEventListener('click', () => {
      const data = scrapeProfile()
      const staffName = scrapeStaffName()
      if (staffName) data.staffName = staffName
      console.log('[WCS Scraper] ' + a.label + ':', JSON.stringify(data))
      a.run(data)
      toolbarOpen = false
      bar.classList.remove('open')
    })
    actions.appendChild(btn)
    buttons.push(btn)
  }
  toolbarHost._buttons = buttons
  toolbarHost._who = root.querySelector('.who')
  toolbarHost._mode = null
  root.querySelector('.toggle').addEventListener('click', () => {
    toolbarOpen = !toolbarOpen
    bar.classList.toggle('open', toolbarOpen)
  })
  bar.classList.toggle('open', toolbarOpen)
  ensureDisplayFont(document)
  document.body.appendChild(toolbarHost)
  return toolbarHost
}

// Sit just left of ABC's check-in panel (#checkin-panel) when it is showing.
function positionToolbar(host) {
  let right = 20
  const panel = document.getElementById('checkin-panel')
  if (panel && panel.offsetParent) {
    const rect = panel.getBoundingClientRect()
    if (rect.width > 0 && rect.left > 0) right = Math.max(20, window.innerWidth - rect.left + 16)
  }
  host.style.right = right + 'px'
}

// ABC's Agreement Entry (new member sign-up: /eae.spr, /eae/<step>.spr) has
// name, email and phone fields, but it isn't a member record (Justin,
// 2026-12-03: no Actions on the payment plan sign-up screen).
function isSignupPath(pathname) {
  return /^\/eae(\.spr|\/[a-z]+\.spr)$/i.test(String(pathname || ''))
}

function onSignupPage() {
  try {
    const frame = document.querySelector('#main')
    const doc = frame && frame.contentDocument
    return !!doc && isSignupPath(doc.location.pathname)
  } catch (e) {
    return false
  }
}

// Show the toolbar only when the page looks like a member record: a first and
// last name plus a way to reach them. Hidden on the login screen and on the
// sign-up screens.
function updateToolbar() {
  if (!document.body) return
  const host = ensureToolbar()
  // Only a VISIBLE password field means the login screen: the ABC shell keeps
  // a hidden password-type input (employeeClockInBarcode) on every page.
  const onLogin = Array.from(document.querySelectorAll('input[type="password"]')).some(el => el.offsetParent)
  const d = onLogin || onSignupPage() ? {} : scrapeProfile()
  const memberMode = !!(d.firstName && d.lastName && (d.email || d.phone))
  // WCS ABC only: the Admin action on the Settings page for admins.
  const adminMode = !onLogin && !memberMode && IS_ABC_APP && onSettingsPage() && isAdminStaff()
  const show = memberMode || adminMode
  host.style.display = show ? 'block' : 'none'
  if (!show) return
  // Which member the menu acts on; textContent only. Blank on the admin menu.
  const who = memberMode ? ('For ' + d.firstName + ' ' + d.lastName) : ''
  if (host._who && host._who.textContent !== who) host._who.textContent = who
  // Member pages show the member actions; the Settings page shows only Admin.
  if (host._mode !== adminMode) {
    host._mode = adminMode
    host._buttons.forEach(b => { b.style.display = (b.dataset.admin === '1') === adminMode ? '' : 'none' })
  }
  positionToolbar(host)
}

// --- Club Home quick buttons (WCS ABC) ---------------------------------------
// ABC's Club Home (ClubHomeCommand.pml in #main) has a club announcements card
// that WCS uses for "IMPORTANT LINKS". We cover that card with big buttons for
// the same jobs (Justin, 2026-09-29). Anchored on ABC's stable data-abc-id
// (its class names are generated), re-attached if ABC re-renders the card, and
// simply absent if ABC ever drops it.
const CLUB_HOME_BUTTONS = [
  { label: 'Insurance Verification', icon: 'shield', run: () => ipcRenderer.send('abc-open-link', 'insurance') },
  { label: 'VIPs', icon: 'star', run: () => ipcRenderer.send('abc-open-vip', withStaff({})) },
  { label: 'Book Day One', icon: 'calPlus', primary: true, run: () => ipcRenderer.send('abc-book-day-one', withStaff({})) },
  { label: 'Book Tour', icon: 'tour', run: () => ipcRenderer.send('abc-book-tour', withStaff({})) },
  { label: 'See Calendar', icon: 'cal', run: () => ipcRenderer.send('abc-open-calendar') },
  { label: 'Cancel Form', icon: 'cancel', run: () => ipcRenderer.send('abc-open-cancel-tool', withStaff({})) },
  { label: 'Paychex', icon: 'briefcase', run: () => ipcRenderer.send('abc-open-link', 'paychex') },
]

function updateClubHomeButtons() {
  let doc
  try {
    const frame = document.querySelector('#main')
    doc = frame && frame.contentDocument
    if (!doc || !/ClubHomeCommand\.pml/i.test(doc.location.href)) return
  } catch (e) {
    return
  }
  const card = doc.querySelector('[data-abc-id="announcements-widget"]')
  if (!card) return
  const placed = card.querySelector(':scope > [data-wcs-club-home]')
  if (placed) {
    fitClubHomeCard(card, placed)
    return
  }

  ensureDisplayFont(doc)
  if (doc.defaultView.getComputedStyle(card).position === 'static') card.style.position = 'relative'
  const host = doc.createElement('div')
  host.setAttribute('data-wcs-club-home', '')
  host.style.cssText = 'position:absolute;inset:0;z-index:5;'
  const root = host.attachShadow({ mode: 'closed' })
  root.innerHTML = '<style>' +
    ':host{font-family:' + DISPLAY_FONT + '}' +
    // The portal's WCS look (Justin, 2026-12-16): white tiles, hairline
    // border, red line icon in a grey square, display-font label; the one
    // primary tile (Book Day One) is ink with a red icon square.
    '.panel,.panel *{font-style:normal;font-synthesis:none;}' +
    '.panel{box-sizing:border-box;height:100%;overflow-y:auto;background:#fff;border-radius:inherit;padding:20px 24px;display:flex;flex-direction:column;gap:14px;font-family:' + DISPLAY_FONT + ';}' +
    '.title{margin:0;padding-bottom:8px;border-bottom:2px solid #16181d;font-size:24px;font-weight:400;line-height:1;letter-spacing:.04em;color:#16181d;}' +
    '.grid{display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:78px;gap:10px;align-content:start;}' +
    '.btn{display:flex;align-items:center;gap:12px;min-width:0;border:1px solid rgba(0,0,0,.14);border-radius:4px;' +
    'background:#fff;color:#16181d;font-weight:400;font-size:19px;letter-spacing:.03em;line-height:1;text-transform:uppercase;font-family:inherit;cursor:pointer;padding:10px 14px;text-align:left;' +
    'transition:background .12s,border-color .12s;}' +
    '.btn:hover,.btn:focus-visible{background:#f4f4f2;border-color:#16181d;outline:none;}.btn:active{transform:scale(.98);}' +
    '.i{width:40px;height:40px;border-radius:4px;background:#f4f4f2;color:#ff0000;display:grid;place-items:center;flex:none;}' +
    '.btn:hover .i{background:#fff;}' +
    '.btn.primary{background:#16181d;border-color:#16181d;color:#fff;}.btn.primary:hover{background:#000;}' +
    '.btn.primary .i{background:#ff0000;color:#fff;}' +
    '.lbl{min-width:0;}' +
    // Narrow card (small screens): smaller label and icon so words never split.
    '.grid{container-type:inline-size;}' +
    '@container (max-width:780px){.btn{font-size:16px;gap:9px;padding:8px 10px;}.i{width:32px;height:32px;}}' +
    '.btn[disabled]{background:#f4f4f2;color:#6b6f78;cursor:not-allowed;}' +
    '.soon{font-size:11px;font-weight:600;opacity:.8;}' +
    '</style><div class="panel"><h3 class="title">QUICK LINKS</h3><div class="grid"></div></div>'
  const grid = root.querySelector('.grid')
  for (const b of CLUB_HOME_BUTTONS) {
    const btn = doc.createElement('button')
    btn.type = 'button'
    btn.className = b.primary ? 'btn primary' : 'btn'
    const icon = doc.createElement('span')
    icon.className = 'i'
    icon.innerHTML = wcsIcon(b.icon)
    btn.appendChild(icon)
    const label = doc.createElement('span')
    label.className = 'lbl'
    label.textContent = b.label
    btn.appendChild(label)
    if (b.soon) {
      btn.disabled = true
      const soon = doc.createElement('span')
      soon.className = 'soon'
      soon.textContent = 'Coming soon'
      btn.appendChild(soon)
    } else {
      btn.addEventListener('click', () => b.run())
    }
    grid.appendChild(btn)
  }
  host._panel = root.querySelector('.panel')
  host._grid = grid
  card.appendChild(host)
  fitClubHomeCard(card, host)
}

// The buttons sit over ABC's announcements card, so the card's own height
// (set by whatever announcement text is under it) used to decide how much
// showed: a short announcement cut off the second row (2026-12-16). Grow the
// card to fit every button; checked every tick, as ABC can re-render it.
function fitClubHomeCard(card, host) {
  const panel = host._panel
  const grid = host._grid
  if (!panel || !grid) return
  const win = card.ownerDocument.defaultView
  const pad = parseFloat(win.getComputedStyle(panel).paddingBottom) || 0
  // min-height counts the card's own padding too unless it is border-box.
  const cs = win.getComputedStyle(card)
  const own = cs.boxSizing === 'border-box' ? 0 : (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
  const need = Math.ceil(grid.getBoundingClientRect().bottom - panel.getBoundingClientRect().top + pad - own)
  if (need > 0 && Math.abs((parseFloat(card.style.minHeight) || 0) - need) > 1) card.style.minHeight = need + 'px'
}

// --- Club Home memo card (WCS ABC) ---------------------------------------------
// This club's live monthly memo, under Quick Links, in the grid cells of ABC's
// Upcoming Events and Point of Sale cards. Those two are hidden only while there
// is a memo: no memo, or no connection, puts them straight back. Text only ever
// goes in through textContent.
const CLUB_HOME_MEMO_REPLACES = ['upcoming-events', 'point-of-sale']
const MEMO_REFRESH_MS = 10 * 60 * 1000
let clubMemo = null
let clubMemoKey = ''

function refreshClubMemo() {
  ipcRenderer.invoke('club-memo:get').then((res) => {
    clubMemo = (res && res.memo) || null
    clubMemoKey = clubMemo ? JSON.stringify(clubMemo) : ''
  }).catch(() => {})
}

function memoSection(doc, title, items) {
  const section = doc.createElement('div')
  section.className = 'section'
  if (title) {
    const h = doc.createElement('h4')
    h.className = 'section-title'
    h.textContent = title
    section.appendChild(h)
  }
  const grid = doc.createElement('div')
  grid.className = 'items'
  for (const item of items) {
    const box = doc.createElement('div')
    box.className = 'item'
    const t = doc.createElement('h5')
    t.textContent = item.title || ''
    box.appendChild(t)
    const lines = String(item.description || '').split('\n').map(l => l.trim()).filter(Boolean)
    for (const line of lines) {
      const p = doc.createElement('p')
      p.textContent = line
      box.appendChild(p)
    }
    grid.appendChild(box)
  }
  section.appendChild(grid)
  return section
}

function setReplacedCardsHidden(doc, hidden) {
  for (const id of CLUB_HOME_MEMO_REPLACES) {
    const card = doc.querySelector(`[data-abc-id="${id}"]`)
    if (card) card.style.display = hidden ? 'none' : ''
  }
}

function updateClubHomeMemo() {
  let doc
  try {
    const frame = document.querySelector('#main')
    doc = frame && frame.contentDocument
    if (!doc || !/ClubHomeCommand\.pml/i.test(doc.location.href)) return
  } catch (e) {
    return
  }
  const existing = doc.querySelector('[data-wcs-club-memo]')
  if (!clubMemo) {
    if (existing) existing.remove()
    setReplacedCardsHidden(doc, false)
    return
  }
  if (existing && existing.getAttribute('data-wcs-club-memo') === clubMemoKey) {
    // ABC can re-render its cards, which would bring them back.
    setReplacedCardsHidden(doc, true)
    return
  }
  const anchor = doc.querySelector('[data-abc-id="upcoming-events"]')
  if (!anchor || !anchor.parentElement) return
  if (existing) existing.remove()

  ensureDisplayFont(doc)
  const host = doc.createElement('div')
  host.setAttribute('data-wcs-club-memo', clubMemoKey)
  host.style.cssText = 'grid-row:2;grid-column:1 / 3;min-width:0;min-height:0;'
  const root = host.attachShadow({ mode: 'closed' })
  root.innerHTML = '<style>' +
    ':host{display:block;font-family:Roboto,Arial,sans-serif;color:#111;}' +
    '.card{box-sizing:border-box;height:100%;display:flex;flex-direction:column;background:#fff;border-radius:8px;padding:20px 24px;}' +
    '.title{margin:0 0 14px;padding-bottom:8px;border-bottom:3px solid #111;font-family:' + DISPLAY_FONT + ';font-size:30px;font-weight:400;line-height:1;text-transform:uppercase;}' +
    '.scroll{flex:1;min-height:0;overflow-y:auto;padding-right:8px;}' +
    '.section+.section{margin-top:16px;}' +
    '.section-title{margin:0 0 10px;font-family:' + DISPLAY_FONT + ';font-size:22px;font-weight:400;text-transform:uppercase;}' +
    '.items{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px 20px;}' +
    '.item h5{margin:0 0 6px;padding-bottom:3px;border-bottom:3px solid #ff0000;font-family:' + DISPLAY_FONT + ';font-size:20px;font-weight:400;line-height:1.1;text-transform:uppercase;}' +
    '.item p{margin:0 0 6px;font-size:14px;line-height:1.35;}' +
    '</style><div class="card"><h3 class="title"></h3><div class="scroll"></div></div>'
  const monthDate = new Date(String(clubMemo.month) + 'T12:00:00')
  root.querySelector('.title').textContent = 'Memo - ' + monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const scroll = root.querySelector('.scroll')
  scroll.appendChild(memoSection(doc, '', clubMemo.main_items || []))
  if ((clubMemo.club_items || []).length) {
    scroll.appendChild(memoSection(doc, (clubMemo.club_name || 'Club') + ' Notes', clubMemo.club_items))
  }
  anchor.parentElement.insertBefore(host, anchor)
  setReplacedCardsHidden(doc, true)
}

// --- Electronic Agreement Entry: plan picker + billing (WCS ABC) ---------------
// Two ABC screens in #main (mapped live 2026-11-17, Justin):
//  1. /eae.spr "Select an Agreement Plan": one long dropdown of every plan. We
//     put a step picker over it (Type > Term > Card/Bank). Every plan stays
//     reachable. Picking sets ABC's real #paymentPlan and fires its own change
//     handler, which submits the form exactly as a manual pick does.
//  2. /eae/create.spr Billing Info: Primary ABC Billing is locked to the
//     plan's method (a "- CC" plan = Credit Card, "- ACH" = EFT, anything else
//     keeps both), and the Club Account is always on and always "same as
//     Primary ABC Billing", with its controls hidden ("no one ever changes it").
// Plan names follow "<n>. <Type> - <Term> - <CC|ACH>", e.g.
// "1. Single - 1 Year - ACH", "0. SAMEDAYSALE - Family - Month to Month - CC",
// "7. PIF Single - 3 Months", "8. Single - Donation", "Z - STAFF".
const PLAN_MAIN_TYPES = ['Single', 'Family', 'Youth', 'PIF Single', 'PIF Youth', 'Active and Fit', 'Insurance', 'Donation']
const ABC_BILLING_CC = '2FA840F9B8C4199FE040010A88015549'
const ABC_BILLING_EFT = '2FA840F9B8C3199FE040010A88015549'

// extraTypes: tab names added in Admin > WCS ABC Plan Picker, treated like the
// built-in types (their own tab even without CC/ACH).
function parsePlanName(name, extraTypes) {
  const raw = String(name || '').replace(/\s+/g, ' ').trim()
  const parts = raw.replace(/^\d+\.\s*/, '').split(/\s+-\s+/).map(p => p.trim()).filter(Boolean)
  const plan = { name: raw, sameDay: false, type: '', term: '', pay: '', group: 'Other' }
  if (!parts.length) return plan
  if (/^(SAMEDAYSALE|SAME DAY SALE)$/i.test(parts[0])) { plan.sameDay = true; parts.shift() }
  const last = (parts[parts.length - 1] || '').toUpperCase()
  if (parts.length > 1 && (last === 'CC' || last === 'ACH')) { plan.pay = last; parts.pop() }
  plan.type = parts.shift() || ''
  plan.term = parts.join(' - ')
  if (/^donation$/i.test(plan.term)) { plan.term = plan.type; plan.type = 'Donation' }
  const main = PLAN_MAIN_TYPES.concat(extraTypes || []).find(t => t.toLowerCase() === plan.type.toLowerCase())
  if (main) {
    plan.group = main
  } else if (plan.pay && plan.term) {
    // A type we don't know that still bills by card or bank is a promo
    // ("6. 27c to Join - Single - 1 Year - CC"): its own tab, no code change.
    plan.group = plan.type
  } else {
    // One-off plans (Gympass, Staff, Corp paid, PT non-member): list by name.
    plan.term = raw.replace(/^[.\dZ]+\.?\s*-?\s*/i, '').trim() || raw
  }
  return plan
}

// "1 Year" before "Month to Month"; PIF "1 Month" < "3 Months" < "12 Months".
function termSortKey(term) {
  const m = /^(\d+)\s*(year|month)/i.exec(String(term || ''))
  if (!m) return 100000
  return Number(m[1]) * (/year/i.test(m[2]) ? 12 : 1)
}

// The choices left at a step: distinct values of `key` among `plans`, in a
// sensible order (Type: ABC's own numbering, i.e. first appearance; Term:
// length; Pay: card first).
// tabOrder: tab names in the admin's order; tabs it doesn't list follow in
// ABC order, and Other is always last.
function planChoices(plans, key, tabOrder) {
  const seen = []
  for (const p of plans) if (!seen.includes(p[key])) seen.push(p[key])
  if (key === 'group') {
    const order = (tabOrder || []).map(t => String(t).toLowerCase())
    const rank = (g, i) => g === 'Other' ? 1e9 : (order.includes(g.toLowerCase()) ? order.indexOf(g.toLowerCase()) : 1e6 + i)
    return seen.map((v, i) => ({ v, r: rank(v, i) })).sort((a, b) => a.r - b.r).map(x => x.v)
  }
  if (key === 'term') {
    return seen.map((v, i) => ({ v, i })).sort((a, b) => (termSortKey(a.v) - termSortKey(b.v)) || (a.i - b.i)).map(x => x.v)
  }
  if (key === 'pay') return seen.sort((a, b) => ['CC', 'ACH', ''].indexOf(a) - ['CC', 'ACH', ''].indexOf(b))
  return seen
}

// --- Plan picker settings (Admin > WCS ABC Plan Picker) ---------------------
// cfg = { tabs: [{ name, label, hidden, start, end }], plans: [{ match, hidden,
// start, end }] }, or null for the built-in rules. Dates are YYYY-MM-DD on this
// PC's calendar: shown from `start`, gone from `end` (the "remove on" day).
function pickerDay(date) {
  const d = date || new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

function pickerRuleLive(rule, day) {
  if (!rule || rule.hidden) return false
  if (rule.start && day < rule.start) return false
  if (rule.end && day >= rule.end) return false
  return true
}

function pickerTab(cfg, group) {
  const g = String(group || '').toLowerCase()
  return ((cfg && cfg.tabs) || []).find(t => t && String(t.name || '').toLowerCase() === g) || null
}

// Tab names the admin added, for parsePlanName.
function pickerTypes(cfg) {
  return ((cfg && cfg.tabs) || []).map(t => t && String(t.name || '').trim()).filter(Boolean)
}

function pickerTabLabel(cfg, group) {
  const tab = pickerTab(cfg, group)
  return (tab && String(tab.label || '').trim()) || group
}

// Categories (Admin > WCS ABC Plans, per club): when a club has them, they
// replace the tabs guessed from plan names. cfg.categories = [{ name, active:
// 'on' | 'off' | 'dates', start, end, plans: [plan name, ...] }], in tab order.
// A plan in no category goes to Other; a category that is off (or outside its
// dates) takes its plans away. Term and payment still come from the name.
function pickerHasCategories(cfg) {
  return !!(cfg && Array.isArray(cfg.categories) && cfg.categories.length)
}

function pickerCategoryLive(cat, day) {
  if (!cat || cat.active === 'off') return false
  if (cat.active === 'on') return true
  return pickerRuleLive({ start: cat.start, end: cat.end }, day)
}

function pickerPlanKey(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().toLowerCase()
}

function pickerCategorize(plans, cfg, day) {
  const byPlan = new Map()
  for (const cat of cfg.categories) {
    for (const n of cat.plans || []) if (!byPlan.has(pickerPlanKey(n))) byPlan.set(pickerPlanKey(n), cat)
  }
  const out = []
  for (const p of plans) {
    const cat = byPlan.get(pickerPlanKey(p.name))
    if (!cat) out.push(Object.assign({}, p, { group: 'Other' }))
    else if (pickerCategoryLive(cat, day)) out.push(Object.assign({}, p, { group: cat.name }))
  }
  return out
}

// Tab names in order: the club's categories, else the admin's tab list.
function pickerOrder(cfg) {
  return pickerHasCategories(cfg) ? cfg.categories.map(c => c.name) : pickerTypes(cfg)
}

// Plans staff can pick today, each in its tab.
function pickerPlans(plans, cfg, day) {
  return pickerHasCategories(cfg) ? pickerCategorize(plans, cfg, day) : pickerFilter(plans, cfg, day)
}

// Plans staff can pick today: a plan goes when its tab, or any plan rule whose
// text is in its name, is hidden or outside its dates.
function pickerFilter(plans, cfg, day) {
  if (!cfg) return plans
  const rules = (cfg.plans || []).filter(r => r && String(r.match || '').trim())
  return plans.filter(p => {
    const tab = pickerTab(cfg, p.group)
    if (tab && !pickerRuleLive(tab, day)) return false
    const name = String(p.name || '').toLowerCase()
    return rules.every(r => !name.includes(String(r.match).trim().toLowerCase()) || pickerRuleLive(r, day))
  })
}

function eaeDoc(re) {
  try {
    const frame = document.querySelector('#main')
    const doc = frame && frame.contentDocument
    if (doc && re.test(doc.location.pathname)) return doc
  } catch (e) {}
  return null
}

// Fire ABC's own jQuery change handlers (contextIsolation is off for ABC tabs,
// so the frame's jQuery is reachable). `skipInline` leaves out an inline
// onchange, e.g. changeAbcBilling's "Are you sure?" dialog.
function fireAbcChange(doc, el, skipInline) {
  const $ = doc.defaultView && doc.defaultView.jQuery
  const inline = el.onchange
  if (skipInline) el.onchange = null
  try {
    if ($) $(el).trigger('change')
    else el.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }))
  } finally {
    if (skipInline) el.onchange = inline
  }
}

// The portal's WCS look (Justin, 2026-12-16), shared by the plan picker and
// the PT picker: ink, white, one red, near-square edges, hairlines, the
// display face for titles and choices. No lift on hover: tiles invert to the
// grey band with an ink edge, the way the portal's tool tiles do.
const PLAN_PICKER_CSS =
  ':host{display:block;font-family:Roboto,Arial,sans-serif;color:#16181d;}' +
  '*{box-sizing:border-box;font-style:normal;font-synthesis:none;}' +
  '.card{background:#fff;border:1px solid rgba(0,0,0,.12);border-radius:4px;padding:24px 28px 26px;margin-bottom:16px;}' +
  '.top{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;padding-bottom:10px;border-bottom:2px solid #16181d;}' +
  '.title{margin:0;font-family:' + DISPLAY_FONT + ';font-size:30px;font-weight:400;line-height:1;letter-spacing:.02em;text-transform:uppercase;}' +
  '.links{display:flex;gap:18px;}' +
  '.link{background:none;border:0;padding:0;color:rgba(22,24,29,.62);font:600 13px Roboto,Arial,sans-serif;cursor:pointer;}' +
  '.link:hover{color:#16181d;text-decoration:underline;}' +
  // Stepper
  '.steps{display:flex;gap:6px;margin:18px 0 22px;padding:0;list-style:none;}' +
  '.step{flex:1;display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:4px;background:#f4f4f2;min-width:0;}' +
  '.step.done{cursor:pointer;}.step.done:hover{background:#eaeae7;}' +
  '.step.now{background:#fff;box-shadow:inset 0 0 0 1px #16181d,inset 0 -3px 0 #ff0000;}' +
  '.dot{flex:none;width:26px;height:26px;border-radius:3px;display:grid;place-items:center;font:700 13px Roboto,Arial,sans-serif;background:#d6d5d1;color:#fff;}' +
  '.step.done .dot{background:#16181d;}.step.now .dot{background:#ff0000;}' +
  '.slabel{display:flex;flex-direction:column;min-width:0;}' +
  '.sname{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:rgba(22,24,29,.62);}' +
  '.sval{font-size:14px;font-weight:700;color:#16181d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
  '.step.now .sname{color:#d00000;}' +
  // Question + tiles
  '.qrow{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px;}' +
  '.q{margin:0;font-size:16px;font-weight:700;}' +
  '.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;}' +
  '.tile{position:relative;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:5px;min-height:84px;padding:14px 16px;border:1px solid rgba(0,0,0,.14);border-radius:4px;background:#fff;color:#16181d;text-align:left;cursor:pointer;' +
  'font-family:Roboto,Arial,sans-serif;transition:background .12s,border-color .12s;}' +
  '.tile:hover{background:#f4f4f2;border-color:#16181d;}' +
  '.tile:active{transform:scale(.99);}' +
  '.tile:focus-visible{outline:2px solid #ff0000;outline-offset:2px;}' +
  '.tname{font-family:' + DISPLAY_FONT + ';font-size:21px;font-weight:400;line-height:1.05;letter-spacing:.02em;text-transform:uppercase;}' +
  '.tsub{font-size:12.5px;color:rgba(22,24,29,.66);line-height:1.3;}' +
  '.ticon{width:26px;height:26px;color:#ff0000;margin-bottom:2px;}' +
  '.tile.wide{grid-column:1/-1;min-height:56px;}' +
  '.tile.plain{min-height:64px;}' +
  // Same Day Sale switch
  '.switch{display:inline-flex;align-items:center;gap:10px;font-size:14px;font-weight:600;cursor:pointer;user-select:none;}' +
  '.switch input{position:absolute;opacity:0;pointer-events:none;}' +
  '.track{position:relative;width:40px;height:22px;border-radius:11px;background:#d6d5d1;transition:background .15s;}' +
  '.track::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .15s;}' +
  '.switch input:checked+.track{background:#ff0000;}.switch input:checked+.track::after{transform:translateX(18px);}' +
  '.switch input:focus-visible+.track{outline:2px solid #16181d;outline-offset:2px;}' +
  // Collapsed "Plan: X  Change plan" bar
  '.current{display:flex;flex-direction:column;gap:2px;}' +
  '.clabel{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:rgba(22,24,29,.62);}' +
  '.cname{font-family:' + DISPLAY_FONT + ';font-size:22px;font-weight:400;line-height:1.05;text-transform:uppercase;}' +
  '.btn{border:0;border-radius:4px;background:#16181d;color:#fff;padding:10px 18px;font:400 17px ' + DISPLAY_FONT + ';letter-spacing:.03em;text-transform:uppercase;cursor:pointer;}' +
  '.btn:hover{background:#000;}' +
  '.btn.primary{background:#ff0000;}.btn.primary:hover{background:#cc0000;}' +
  '.btn:focus-visible{outline:2px solid #ff0000;outline-offset:2px;}' +
  '.card.compact{padding:18px 22px;}.card.compact .top{border-bottom:0;padding-bottom:0;align-items:center;}' +
  '.busy{display:flex;align-items:center;gap:12px;font-size:15px;font-weight:600;padding:10px 0;}' +
  '.spin{width:20px;height:20px;border-radius:50%;border:3px solid #eee;border-top-color:#ff0000;animation:spin .8s linear infinite;}' +
  '@keyframes spin{to{transform:rotate(360deg);}}'

// Plan types whose second step is an access level, not a length (Justin).
const ACCESS_LEVEL_GROUPS = ['Active and Fit', 'Insurance']
const PAY_LABELS = { CC: 'Credit Card', ACH: 'Bank (ACH)', '': 'No billing method' }
const PAY_SUBS = { CC: 'Dues charged to a card', ACH: 'Dues drafted from a bank', '': '' }
const PAY_ICONS = {
  CC: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>',
  ACH: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.5 12 4l9 5.5M4.5 10v8M9.5 10v8M14.5 10v8M19.5 10v8M3 20h18"/></svg>',
}

// Settings from the portal (main process: abc-plan-picker.js). The picker
// waits for the first answer, up to PICKER_CFG_WAIT_MS, so a promo that has
// ended never flashes up before its rule arrives.
const PICKER_CFG_REFRESH_MS = 5 * 60 * 1000
const PICKER_CFG_WAIT_MS = 6000
let pickerCfg = null
let pickerCfgLoaded = false
let pickerCfgAskedAt = 0
let pickerListSent = ''

function refreshPickerConfig() {
  if (!pickerCfgAskedAt) pickerCfgAskedAt = Date.now()
  ipcRenderer.invoke('abc-plan-picker:get').then((res) => {
    pickerCfg = (res && res.config) || null
  }).catch(() => {}).finally(() => { pickerCfgLoaded = true })
}

function pickerCfgReady() {
  return pickerCfgLoaded || (pickerCfgAskedAt && Date.now() - pickerCfgAskedAt > PICKER_CFG_WAIT_MS)
}

// Tell the portal which plans this club has (once per distinct list), for the
// admin page's preview.
function reportPlanList(names) {
  const key = names.join('\n')
  if (key === pickerListSent) return
  pickerListSent = key
  try { ipcRenderer.send('abc-plan-list', names) } catch (e) {}
}

// The picker. On the plan screen (/eae.spr) it replaces ABC's plan box
// outright. On the agreement form (/eae/*.spr) ABC's Plan tab shows the plan
// dropdowns again: we hide that box and show "Plan: <name>  Change plan",
// which opens the same picker.
function updatePlanPicker() {
  const doc = eaeDoc(/^\/eae(\.spr|\/[a-z]+\.spr)$/i)
  if (!doc) return
  const select = doc.getElementById('paymentPlan')
  if (!select) return
  const onPlanScreen = /^\/eae\.spr$/i.test(doc.location.pathname)
  const box = onPlanScreen ? doc.getElementById('selectPlanForm') : select.closest('.framebackground')
  if (!box || !box.parentElement) return
  if (doc.querySelector('[data-wcs-plan-picker]')) {
    if (box.style.display !== 'none' && !box._wcsShowAbc) box.style.display = 'none'
    return
  }
  if (!pickerCfgReady()) return
  const cfg = pickerCfg
  const abcOptions = [...select.options].filter(o => o.value)
  if (onPlanScreen) reportPlanList(abcOptions.map(o => o.text.replace(/\s+/g, ' ').trim()))
  const tabOrder = pickerOrder(cfg)
  const plans = pickerPlans(abcOptions.map((o, i) => Object.assign(parsePlanName(o.text, pickerTypes(cfg)), { id: o.value, idx: i })), cfg, pickerDay())
  if (!plans.length) return
  const current = select.selectedIndex >= 0 && select.options[select.selectedIndex].value
    ? select.options[select.selectedIndex].text.trim() : ''

  ensureDisplayFont(doc)
  const host = doc.createElement('div')
  host.setAttribute('data-wcs-plan-picker', '')
  host.style.cssText = onPlanScreen ? '' : 'max-width:860px;'
  const root = host.attachShadow({ mode: 'closed' })
  root.innerHTML = '<style>' + PLAN_PICKER_CSS + '</style><div class="card"></div>'
  const card = root.querySelector('.card')
  const hasSameDay = plans.some(p => p.sameDay)
  const state = { sameDay: false, picks: {}, open: onPlanScreen || !current }
  const STEPS = [['group', 'Membership', 'Pick a membership type'], ['term', 'Term', 'How long?'], ['pay', 'Payment', 'How will they pay?']]

  function make(tag, cls, text) {
    const e = doc.createElement(tag)
    if (cls) e.className = cls
    if (text != null) e.textContent = text
    return e
  }
  function button(cls, text, onClick) {
    const b = make('button', cls, text)
    b.type = 'button'
    b.addEventListener('click', onClick)
    return b
  }

  function choose(plan) {
    if (plan.id === select.value && !onPlanScreen) { state.open = false; state.picks = {}; render(); return }
    card.className = 'card'
    card.textContent = ''
    const busy = make('div', 'busy')
    busy.appendChild(make('span', 'spin'))
    busy.appendChild(doc.createTextNode('Loading ' + plan.name + '...'))
    card.appendChild(busy)
    const category = doc.getElementById('paymentPlanCategory')
    if (category && category.value !== 'All') category.value = 'All'
    select.value = plan.id
    fireAbcChange(doc, select, false)
  }

  function showAbcList(show) {
    box._wcsShowAbc = show
    box.style.display = show ? '' : 'none'
    host.style.display = show ? 'none' : ''
  }

  // Only payment tiles get a small grey line (Justin: not membership or term).
  function subFor(key, value) {
    return key === 'pay' ? PAY_SUBS[value] || '' : ''
  }

  function render() {
    card.textContent = ''
    if (!state.open) {
      card.className = 'card compact'
      const top = make('div', 'top')
      const cur = make('div', 'current')
      cur.appendChild(make('span', 'clabel', 'Plan'))
      cur.appendChild(make('span', 'cname', current))
      top.appendChild(cur)
      top.appendChild(button('btn', 'Change plan', () => { state.open = true; render() }))
      card.appendChild(top)
      return
    }
    card.className = 'card'

    const top = make('div', 'top')
    top.appendChild(make('h3', 'title', onPlanScreen ? 'Choose a plan' : 'Change plan'))
    const links = make('div', 'links')
    if (!onPlanScreen && current) links.appendChild(button('link', 'Keep current plan', () => { state.open = false; state.picks = {}; render() }))
    links.appendChild(button('link', 'Use ABC plan list', () => showAbcList(true)))
    top.appendChild(links)
    card.appendChild(top)

    // Walk the steps; the first one with more than one option is the question.
    let pool = plans.filter(p => p.sameDay === state.sameDay)
    const auto = {}
    // Step 2 is "Access" for Active and Fit / Insurance, "Term" otherwise.
    const stepText = (key, name, label) => {
      const group = 'group' in state.picks ? state.picks.group : auto.group
      if (key === 'term' && ACCESS_LEVEL_GROUPS.includes(group)) return ['Access', 'Which access level?']
      return [name, label]
    }
    let question = null
    for (const [key, baseName, baseLabel] of STEPS.concat([['id', 'Plan', 'Pick the plan']])) {
      if (key in state.picks) { pool = pool.filter(p => p[key] === state.picks[key]); continue }
      const options = planChoices(pool, key, tabOrder)
      if (options.length <= 1) { auto[key] = options[0]; continue }
      const [name, label] = stepText(key, baseName, baseLabel)
      question = { key, name, label, options }
      break
    }
    if (!question) {
      if (pool.length) choose(pool[0])
      else { state.picks = {}; render() }
      return
    }

    // Stepper: done steps show the pick and jump back when clicked.
    const steps = make('ol', 'steps')
    const qIndex = STEPS.findIndex(s => s[0] === question.key)
    STEPS.forEach(([key, baseName, baseLabel], i) => {
      const [name] = stepText(key, baseName, baseLabel)
      const isNow = key === question.key
      const isDone = qIndex === -1 || i < qIndex
      const li = make('li', 'step' + (isNow ? ' now' : isDone ? ' done' : ''))
      li.appendChild(make('span', 'dot', isDone ? '✓' : String(i + 1)))
      const lab = make('span', 'slabel')
      lab.appendChild(make('span', 'sname', name))
      let val = ''
      if (isDone) {
        const v = key in state.picks ? state.picks[key] : auto[key]
        val = key === 'pay' ? (v ? PAY_LABELS[v] : 'None') : key === 'group' && v ? pickerTabLabel(cfg, v) : (v || '-')
        if (key === 'group' && state.sameDay) val = 'Same Day · ' + val
      } else if (isNow) {
        val = 'Choose below'
      }
      if (val) lab.appendChild(make('span', 'sval', val))
      li.appendChild(lab)
      if (isDone) {
        li.title = 'Change ' + name.toLowerCase()
        li.addEventListener('click', () => {
          for (const [k] of STEPS.slice(i)) delete state.picks[k]
          delete state.picks.id
          render()
        })
      }
      steps.appendChild(li)
    })
    card.appendChild(steps)

    const qrow = make('div', 'qrow')
    qrow.appendChild(make('p', 'q', question.label))
    if (hasSameDay && question.key === 'group') {
      const sw = make('label', 'switch')
      const cb = make('input')
      cb.type = 'checkbox'
      cb.checked = state.sameDay
      cb.addEventListener('change', () => { state.sameDay = cb.checked; state.picks = {}; render() })
      sw.appendChild(cb)
      sw.appendChild(make('span', 'track'))
      sw.appendChild(doc.createTextNode('Same Day Sale'))
      qrow.appendChild(sw)
    }
    card.appendChild(qrow)

    const grid = make('div', 'grid')
    for (const value of question.options) {
      const tile = button('tile' + (question.key === 'id' ? ' wide' : ''), null, () => { state.picks[question.key] = value; render() })
      if (question.key === 'pay' && PAY_ICONS[value]) {
        const icon = make('span', 'ticon')
        icon.innerHTML = PAY_ICONS[value] // static markup above, never page text
        tile.appendChild(icon)
      }
      let text = value
      if (question.key === 'pay') text = PAY_LABELS[value] || value
      if (question.key === 'group') text = pickerTabLabel(cfg, value)
      if (question.key === 'id') text = (plans.find(p => p.id === value) || {}).name || value
      tile.appendChild(make('span', 'tname', text))
      const sub = subFor(question.key, value)
      if (sub) tile.appendChild(make('span', 'tsub', sub))
      else tile.classList.add('plain')
      grid.appendChild(tile)
    }
    card.appendChild(grid)
  }

  render()
  box.parentElement.insertBefore(host, box)
  showAbcList(false)
}

function updateAgreementBilling() {
  const doc = eaeDoc(/^\/eae\/[a-z]+\.spr$/i)
  if (!doc || !doc.getElementById('agreementForm')) return

  // Primary ABC Billing follows the plan.
  const planSel = doc.getElementById('paymentPlan')
  const billing = doc.getElementById('abcBillingPaymentMethod')
  if (planSel && billing && planSel.selectedIndex >= 0) {
    const pay = parsePlanName(planSel.options[planSel.selectedIndex].text).pay
    const want = pay === 'CC' ? ABC_BILLING_CC : pay === 'ACH' ? ABC_BILLING_EFT : ''
    let has = false
    for (const o of billing.options) {
      const off = !!want && o.value !== want
      if (o.hidden !== off) o.hidden = off
      if (o.disabled !== off) o.disabled = off
      if (o.value === want) has = true
    }
    if (want && has && billing.value !== want) {
      billing.value = want
      fireAbcChange(doc, billing, true)
    }
  }

  // Club Account is left to ABC (not forced on, not hidden). Forcing it on
  // with "same as Primary ABC Billing" made ABC reject sales with no club
  // account charges ("club account cannot be $0").
}

// --- Sell PT: recurring service picker --------------------------------------
// Member Services tab gets a "Sell PT" button (left of Print Summary) that opens
// ABC's recurring service wizard, the same way ABC's own "+" does. On the
// wizard, a stepped picker replaces the Plan dropdown, then asks for the
// trainer (ABC "Service Employee") and commission employee and fills both in,
// so staff don't touch ABC's own setup fields (Justin, 2026-12-03).
//
// Plan names (Salem 2026-12-03): "PAID IN FULL 60", "SINGLE 2XWEEK M2M",
// "PARTNER 1XWEEK 3MONTH", "GROUP TRAINING 3XWEEK", "STUDIO X 1XWEEK",
// "ONLINE TRAINING".
const PT_TYPE_ORDER = ['Single', 'Partner', 'Group Training', 'Studio X']

function parsePtPlan(name) {
  const raw = String(name || '').replace(/\s+/g, ' ').trim()
  const plan = { name: raw, kind: 'Recurring', type: '', freq: '', term: '', termMonths: null }
  if (/^(PAID IN FULL|PIF)\b/i.test(raw)) {
    plan.kind = 'PIF'
    plan.type = 'PIF'
    return plan
  }
  const m = /^(.*?)\s+(\d+)\s*X\s*WEEK(?:\s+(.*))?$/i.exec(raw)
  const title = (s) => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/\bX\b/, 'X')
  if (!m) {
    plan.type = title(raw)
    return plan
  }
  plan.type = title(m[1])
  plan.freq = m[2] + 'x a week'
  const term = (m[3] || '').trim()
  if (/^M2M$/i.test(term)) { plan.term = 'Month to Month'; plan.termMonths = 0 }
  else if (/^\d+\s*MONTHS?$/i.test(term)) {
    plan.termMonths = parseInt(term, 10)
    plan.term = plan.termMonths + (plan.termMonths === 1 ? ' month' : ' months')
  } else if (term) plan.term = title(term)
  return plan
}

// Choices left at a step, in selling order: PIF first; Single, Partner, Group,
// Studio X, then any other type in ABC order; 1x < 2x < 3x; Month to Month,
// then shortest term first.
function ptChoices(plans, key) {
  const seen = []
  for (const p of plans) if (!seen.includes(p[key])) seen.push(p[key])
  if (key === 'kind') return seen.sort((a, b) => (a !== 'PIF') - (b !== 'PIF'))
  if (key === 'type') {
    const rank = (t) => { const i = PT_TYPE_ORDER.indexOf(t); return i === -1 ? PT_TYPE_ORDER.length : i }
    return seen.map((v, i) => ({ v, i })).sort((a, b) => (rank(a.v) - rank(b.v)) || (a.i - b.i)).map(x => x.v)
  }
  if (key === 'freq') return seen.sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0))
  if (key === 'term') {
    const months = (t) => { const p = plans.find(x => x.term === t); return p && p.termMonths != null ? p.termMonths : 999 }
    return seen.sort((a, b) => months(a) - months(b))
  }
  return seen
}

// A new service (no plan yet) or one we just picked opens the picker. An
// existing service only shows the compact bar: nothing changes unless staff
// click Change.
function ptPickerShouldOpen(planValue, justPicked) {
  return justPicked || !planValue || planValue === 'None'
}

// Employee search: every word of the query must appear in the name.
function filterEmployees(list, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean)
  const out = []
  for (const e of list || []) {
    // ABC sends selectable:false on every employee (its dialog ignores it),
    // so only the 'Select One' placeholder is dropped.
    if (!e || !e.id || e.id === 'Select One') continue
    const name = String(e.name || '').toLowerCase()
    if (words.every(w => name.includes(w))) out.push(e)
    if (out.length >= 50) break
  }
  return out
}

// ABC only fills the member on a recurring service when the member's club
// account allows charges (Allow Club Charge Privilege = Yes).
function ptClubAccountOk(memberId, privilegeText) {
  return !!String(memberId || '').trim() && /^yes$/i.test(String(privilegeText || '').trim())
}

// The finished picker's summary rows: [stepKey, label, value]. Steps with no
// value (a PIF has no frequency or term, Group Training has no term) are left out.
function ptSummaryRows(plan) {
  if (!plan || !plan.name) return []
  if (plan.kind === 'PIF') return [['kind', 'Type', 'Paid in Full'], ['id', 'Package', plan.name]]
  const rows = [['kind', 'Type', 'Recurring'], ['type', 'Who', plan.type]]
  if (plan.freq) rows.push(['freq', 'How often', plan.freq])
  if (plan.term) rows.push(['term', 'Term', plan.term])
  return rows
}

// Which card / bank account to put on the club account, from ABC's
// getEditClubAccountSetup.spr answer. Keeps the option already on the club
// account if it is a real card or bank account; else the first card, else the
// first bank account (EFT). null when the member has neither on file.
function ptClubAccountPlan(setup) {
  if (!setup) return null
  const methods = setup.paymentMethods || []
  const options = (setup.paymentOptions || []).filter(o => o && o.id && o.id !== 'None')
  const current = options.find(o => o.id === setup.paymentOptionId)
  const codes = current ? [current.abcCode] : ['CREDIT', 'EFT']
  for (const code of codes) {
    const method = methods.find(m => m.abcCode === code)
    const option = current || options.find(o => o.abcCode === code)
    if (method && option) return { methodId: method.id, optionId: option.id, label: method.name + ' ' + option.name }
  }
  return null
}

// What Turn on club charges saves: club charges allowed, billed via ABC, a
// one-cent limit (Justin, 2026-12-03).
const PT_CLUB_LIMIT = '0.01'

const PT_STEPS = [['kind', 'Type', 'PIF or recurring?'], ['type', 'Who', 'Who is training?'], ['freq', 'How often', 'How many times a week?'], ['term', 'Term', 'How long?']]
const PT_KIND_LABELS = { PIF: 'Paid in Full', Recurring: 'Recurring' }
const PT_KIND_SUBS = { PIF: 'One payment for a package', Recurring: 'Billed on a schedule' }
const PT_JUST_PICKED = 'wcsPtJustPicked'
const PT_MEMBER = 'wcsPtMember'
// Set by the blocked screen's Go to Billing: { id, tries }. The member page
// then opens its Billing tab and points at the club account card.
const PT_GO_BILLING = 'wcsPtGoBilling'
const PT_BILLING_TAB = 5
// Focus mode: on step 1 of the wizard only the picker shows (ABC's own setup
// fields stay in the form, hidden); ABC's footer (Next / Cancel) stays.
const PT_FOCUS_CSS = 'html.wcs-pt-focus .bodyContainer > :not([data-wcs-pt-picker]){display:none !important;}'

const PT_PICKER_CSS = PLAN_PICKER_CSS +
  '.search{width:100%;padding:12px 14px;border:1px solid rgba(0,0,0,.2);border-radius:4px;font:500 15px Roboto,Arial,sans-serif;color:#16181d;outline:none;margin-bottom:10px;}' +
  '.search:focus{border-color:#16181d;box-shadow:inset 0 -2px 0 #ff0000;}' +
  '.results{display:flex;flex-direction:column;gap:6px;max-height:280px;overflow:auto;}' +
  '.result{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border:1px solid rgba(0,0,0,.14);border-radius:4px;background:#fff;color:#16181d;font:600 15px Roboto,Arial,sans-serif;text-align:left;cursor:pointer;}' +
  '.result:hover,.result.hi{background:#f4f4f2;border-color:#16181d;}' +
  '.result.same{border-style:dashed;}' +
  '.note{font-size:13px;color:rgba(22,24,29,.66);margin:6px 0 0;}' +
  '.err{font-size:13px;color:#c00;margin:8px 0 0;font-weight:600;}' +
  '.sum{display:flex;gap:28px;flex-wrap:wrap;}' +
  '.sum .current{min-width:0;}' +
  '.btns{display:flex;gap:8px;flex-wrap:wrap;}' +
  '.who{margin:6px 0 0;font-size:15px;color:rgba(22,24,29,.66);}.who b{color:#16181d;}' +
  '.alert{margin:18px 0 0;padding:16px 18px;border-radius:4px;background:#fff1f1;border:1px solid #ff0000;box-shadow:inset 3px 0 0 #ff0000;}' +
  '.alert h4{margin:0 0 6px;font-family:' + DISPLAY_FONT + ';font-weight:400;font-size:20px;text-transform:uppercase;color:#c00;}.alert p{margin:0 0 12px;font-size:14px;line-height:1.45;}' +
  '.summary{display:flex;flex-direction:column;margin:18px 0 0;border:1px solid rgba(0,0,0,.14);border-radius:4px;overflow:hidden;}' +
  '.srow{display:flex;align-items:center;gap:16px;padding:12px 16px;border-top:1px solid rgba(0,0,0,.08);}.srow:first-child{border-top:0;}' +
  '.slab{width:120px;flex:none;font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:rgba(22,24,29,.62);}' +
  '.sv{flex:1;font-size:16px;font-weight:700;}.sv.none{color:#c00;font-weight:600;}' +
  '.edit{background:none;border:0;color:#d00000;font:700 13px Roboto,Arial,sans-serif;cursor:pointer;padding:4px 0;}.edit:hover{text-decoration:underline;}' +
  '.ready{margin:14px 0 0;font-size:14px;font-weight:600;color:#1a7f37;}'

// The wizard opened from a member page keeps the member page's URL
// (AgreementCommand.pml), so go by its own fields and bean, not the path.
function isRecurringServiceDoc(doc) {
  if (!doc || !doc.getElementById('planId') || !doc.getElementById('changedPlan')) return false
  const page = doc.defaultView && doc.defaultView.page
  return /RecurringServiceCommand/i.test(doc.location.pathname) ||
    !!(page && (/RecurringService/i.test(page.beanName || '') || page.storeCommand === 'RecurringServiceCommand'))
}

function mainDoc() {
  try {
    const frame = document.querySelector('#main')
    return frame && frame.contentDocument
  } catch (e) { return null }
}

// ABC's DWR calls (the wizard frame's RecurringServiceRpc), as a promise.
function ptRpc(win, name, ...args) {
  return new Promise((resolve, reject) => {
    const rpc = win && win.RecurringServiceRpc
    if (!rpc || typeof rpc[name] !== 'function') { reject(new Error('ABC ' + name + ' is not available')); return }
    try {
      rpc[name](...args, { callback: resolve, errorHandler: (msg) => reject(new Error(String(msg || 'ABC error'))), timeout: 15000 })
    } catch (e) { reject(e) }
  })
}

function updateSellPtButton() {
  const doc = mainDoc()
  if (!doc || !doc.querySelector('.agreement-service-page')) return
  const print = doc.getElementById('printSummaryButton')
  if (!print || doc.querySelector('[data-wcs-sell-pt]')) return
  const btn = doc.createElement('button')
  btn.type = 'button'
  btn.setAttribute('data-wcs-sell-pt', '')
  btn.className = 'button-theme-bootstrap button-secondary button-medium margin-left-8px'
  btn.textContent = 'Sell PT'
  btn.title = 'Sell a personal training package or recurring service to this member'
  // WCS red with white text (Justin), on ABC's own button row, in the
  // portal's WCS look: display face, uppercase, near-square corners.
  // ABC's button theme sets its own colours, so these must be !important.
  ensureDisplayFont(doc)
  btn.style.setProperty('font-family', DISPLAY_FONT, 'important')
  btn.style.setProperty('font-size', '17px', 'important')
  btn.style.setProperty('font-weight', '400', 'important')
  btn.style.setProperty('letter-spacing', '.03em', 'important')
  btn.style.setProperty('text-transform', 'uppercase', 'important')
  btn.style.setProperty('font-style', 'normal', 'important')
  btn.style.setProperty('font-synthesis', 'none', 'important')
  btn.style.setProperty('border-radius', '4px', 'important')
  const paint = (bg) => {
    btn.style.setProperty('background', bg, 'important')
    btn.style.setProperty('border-color', bg, 'important')
    btn.style.setProperty('color', '#fff', 'important')
  }
  paint('#ff0000')
  btn.addEventListener('mouseenter', () => paint('#cc0000'))
  btn.addEventListener('mouseleave', () => paint('#ff0000'))
  btn.addEventListener('click', (e) => {
    e.preventDefault()
    const form = doc.forms.formWizard
    const memberId = form && form.selectedMemberId && form.selectedMemberId.value
    const changePage = doc.getElementById('changePageUrl')
    const action = doc.getElementById('userAction')
    if (!memberId || !changePage || !action) { console.log('[WCS Sell PT] member page fields not found'); return }
    // The wizard leaves the member blank when the club account can't be
    // charged: remember who this was for, to say so by name.
    const title = doc.querySelector('.member-detail__title, .breadcrumb-item.active')
    try { doc.defaultView.sessionStorage.setItem(PT_MEMBER, JSON.stringify({ id: memberId, name: title ? title.textContent.replace(/\s+/g, ' ').trim() : '' })) } catch (err) {}
    changePage.value = '/RecurringServiceCommand.pml?wizardFirstLoad=1&command=AgreementCommand&startingMemberId=' + encodeURIComponent(memberId)
    action.value = 'refresh'
    form.submit()
  })
  print.parentElement.insertBefore(btn, print)
}

// After Go to Billing: open the member's Billing tab, then outline the club
// account card with a note and its Edit button. Once Allow Club Charge
// Privilege reads Yes, the note offers the way back to Services.
function updatePtBillingGuide() {
  const doc = mainDoc()
  if (!doc) return
  const win = doc.defaultView
  let store = null
  try { store = win.sessionStorage } catch (e) { return }
  // The member dashboard opens pages with gotoPage('Billing'); the other
  // member pages have a sidebar that uses wizardChangeTab(5).
  const openPage = (name, tabNo) => {
    if (typeof win.gotoPage === 'function' && doc.querySelector('[onclick*="gotoPage(\'' + name + '\')"]')) { win.gotoPage(name); return true }
    if (doc.querySelector('.sidebar-item-' + tabNo) && typeof win.wizardChangeTab === 'function') { win.wizardChangeTab(tabNo); return true }
    return false
  }
  const raw = store && store.getItem(PT_GO_BILLING)
  if (raw) {
    let go = {}
    try { go = JSON.parse(raw) || {} } catch (e) {}
    if (!doc.querySelector('[data-automation-id="clubAccountForm"]')) {
      // Wait for a page change already asked for; two asks at most, so a
      // refused change can't loop the page. Give up after 30 seconds.
      const now = Date.now()
      if (go.at && now - go.at < 8000) return
      if ((go.tries || 0) >= 2 || (go.started && now - go.started > 30000)) { store.removeItem(PT_GO_BILLING); return }
      if (!openPage('Billing', PT_BILLING_TAB)) return
      store.setItem(PT_GO_BILLING, JSON.stringify({ id: go.id, tries: (go.tries || 0) + 1, at: now, started: go.started || now }))
      return
    }
    const form = doc.querySelector('[data-automation-id="clubAccountForm"]')
    if (!form) return
    store.removeItem(PT_GO_BILLING)
    const cardEl = form.closest('.card') || form
    cardEl.setAttribute('data-wcs-pt-billing', '')
    cardEl.style.setProperty('outline', '3px solid #ff0000', 'important')
    cardEl.style.setProperty('outline-offset', '2px')
    const note = doc.createElement('div')
    note.setAttribute('data-wcs-pt-billing-note', '')
    note.style.cssText = 'margin:0 0 14px;padding:12px 14px;border-radius:8px;background:#fff1f1;border:1.5px solid #ff0000;font:14px/1.45 Roboto,Arial,sans-serif;color:#242128;'
    form.insertBefore(note, form.firstChild)
    cardEl.scrollIntoView({ block: 'center' })
  }
  const note = doc.querySelector('[data-wcs-pt-billing-note]')
  if (!note) return
  const value = doc.querySelector('[data-automation-id="clubAccountFormAllowCharge"]')
  const ok = !!value && /^yes$/i.test(value.textContent.trim())
  if (note.dataset.ok === String(ok)) return
  note.dataset.ok = String(ok)
  note.textContent = ''
  const text = doc.createElement('div')
  text.style.cssText = 'margin:0 0 10px;font-weight:600;'
  text.textContent = ok
    ? 'Club charges are on. Go back to Services and click Sell PT.'
    : 'To sell PT: click Edit, set Allow Club Charge Privilege to Yes, and save.'
  note.appendChild(text)
  const btn = doc.createElement('button')
  btn.type = 'button'
  btn.textContent = ok ? 'Back to Services' : 'Edit club account'
  btn.style.cssText = 'background:#ff0000;border:0;color:#fff;font:600 13px Roboto,Arial,sans-serif;padding:8px 14px;border-radius:6px;cursor:pointer;'
  btn.addEventListener('click', () => {
    if (ok) openPage('Services', 4)
    else if (typeof win.launchEditClubAccountDialog === 'function') win.launchEditClubAccountDialog()
  })
  note.appendChild(btn)
}

function updatePtPicker() {
  const doc = mainDoc()
  if (!isRecurringServiceDoc(doc)) return
  const win = doc.defaultView
  const select = doc.getElementById('planId')
  const planRow = select.closest('tr')
  if (!planRow) return
  if (doc.querySelector('[data-wcs-pt-picker]')) {
    if (planRow.style.display !== 'none' && !planRow._wcsShowAbc) planRow.style.display = 'none'
    return
  }
  const footer = doc.getElementById('pageFooter')
  if (footer && !/Step 1 of/i.test(footer.textContent)) return
  const plans = [...select.options].filter(o => o.value && o.value !== 'None').map((o, i) => Object.assign(parsePtPlan(o.text), { id: o.value, idx: i }))
  if (!plans.length) return
  const body = doc.querySelector('.bodyContainer')
  if (!body) return

  let store = null
  try { store = win.sessionStorage } catch (e) {}
  const justPicked = !!store && !!select.value && store.getItem(PT_JUST_PICKED) === select.value
  const currentName = select.value && select.value !== 'None' ? select.options[select.selectedIndex].text.trim() : ''
  const serviceName = () => { const v = (doc.getElementById('serviceEmployeeName') || {}).value; return v && v !== 'None' ? v : '' }
  const commissionName = () => { const t = ((doc.getElementById('commission') || {}).textContent || '').trim(); return t && t !== 'None' ? t : '' }
  let remembered = {}
  try { remembered = JSON.parse((store && store.getItem(PT_MEMBER)) || '{}') || {} } catch (e) {}
  const memberIdEl = doc.getElementById('memberId')
  const memberId = (memberIdEl && memberIdEl.value) || ''
  const memberName = (((doc.getElementById('memberName') || {}).value || '').replace(/\s+/g, ' ').trim()) || remembered.name || ''
  const privCell = [...doc.querySelectorAll('label')].find(l => /^Allow Club Charge Privilege:?$/i.test(l.textContent.trim()))
  const privText = privCell ? ((privCell.closest('td') || {}).nextElementSibling || {}).textContent : ''
  const clubOk = ptClubAccountOk(memberId, privText)

  ensureDisplayFont(doc)
  const host = doc.createElement('div')
  host.setAttribute('data-wcs-pt-picker', '')
  host.style.cssText = 'display:block;max-width:1040px;margin:18px auto;padding:0 18px;'
  const root = host.attachShadow({ mode: 'closed' })
  root.innerHTML = '<style>' + PT_PICKER_CSS + '</style><div class="card"></div>'
  const card = root.querySelector('.card')
  // phase: plan | trainer | commission | done
  const state = {
    phase: ptPickerShouldOpen(select.value, false) ? 'plan' : justPicked ? 'trainer' : 'done',
    picks: {}, trainer: null, error: '', employees: null,
  }

  function make(tag, cls, text) {
    const e = doc.createElement(tag)
    if (cls) e.className = cls
    if (text != null) e.textContent = text
    return e
  }
  function button(cls, text, onClick) {
    const b = make('button', cls, text)
    b.type = 'button'
    b.addEventListener('click', onClick)
    return b
  }
  function busy(text) {
    card.className = 'card'
    card.textContent = ''
    const b = make('div', 'busy')
    b.appendChild(make('span', 'spin'))
    b.appendChild(doc.createTextNode(text))
    card.appendChild(b)
  }
  function showAbcRow(show) {
    planRow._wcsShowAbc = show
    planRow.style.display = show ? '' : 'none'
    host.style.display = show ? 'none' : ''
    doc.documentElement.classList.toggle('wcs-pt-focus', !show)
  }
  function header(title) {
    const top = make('div', 'top')
    const head = make('div')
    head.appendChild(make('h3', 'title', title))
    const who = make('p', 'who')
    who.appendChild(doc.createTextNode('Member: '))
    who.appendChild(make('b', null, memberName || 'Unknown member'))
    head.appendChild(who)
    top.appendChild(head)
    const links = make('div', 'links')
    if (state.phase === 'plan' && currentName) links.appendChild(button('link', 'Keep current plan', () => { state.phase = 'done'; state.picks = {}; render() }))
    if (state.phase !== 'plan') links.appendChild(button('link', 'Skip for now', () => { finish(); render() }))
    links.appendChild(button('link', 'Use ABC fields', () => showAbcRow(true)))
    top.appendChild(links)
    card.appendChild(top)
  }

  function choosePlan(plan) {
    busy('Loading ' + plan.name + '...')
    try { if (store) store.setItem(PT_JUST_PICKED, plan.id) } catch (e) {}
    select.value = plan.id
    const changed = doc.getElementById('changedPlan')
    if (changed) changed.value = '1'
    if (typeof win.wizardRefreshForm === 'function') win.wizardRefreshForm()
    else fireAbcChange(doc, select, false)
  }

  function finish() {
    state.phase = 'done'
    try { if (store) store.removeItem(PT_JUST_PICKED) } catch (e) {}
  }

  function loadEmployees() {
    if (state.employees) return Promise.resolve(state.employees)
    return ptRpc(win, 'getCommissionEmployees', 'All', '').then(list => { state.employees = list || []; return state.employees })
  }

  function setTrainer(emp) {
    if (typeof win.setServiceEmployeeCallback !== 'function') throw new Error('ABC service employee field not found')
    win.setServiceEmployeeCallback([emp.id], [emp.name])
    state.trainer = emp
  }

  function setCommission(emp) {
    busy('Saving commission...')
    ptRpc(win, 'startSetCommissions')
      .then(() => ptRpc(win, 'putCommissionEmployees', emp.id, '100', emp.name))
      .then((res) => {
        const message = res && res[0]
        const label = res && res[1]
        if (message) throw new Error(String(message))
        const link = doc.getElementById('commission')
        if (link && label != null) link.innerHTML = label // ABC's own label markup (its dialog does the same)
        finish()
        render()
      })
      .catch((err) => { state.error = 'Couldn\'t set the commission: ' + err.message + '. Use ABC\'s Commissions link instead.'; render() })
  }

  // Searchable employee list (trainer / commission).
  function renderSearch(title, question, onPick, extra) {
    header(title)
    const steps = make('ol', 'steps')
    const labels = [['Plan', currentName || '-'], ['Trainer', state.trainer ? state.trainer.name : serviceName()], ['Commission', commissionName()]]
    const nowIdx = state.phase === 'trainer' ? 1 : 2
    labels.forEach(([name, val], i) => {
      const li = make('li', 'step' + (i === nowIdx ? ' now' : i < nowIdx ? ' done' : ''))
      li.appendChild(make('span', 'dot', i < nowIdx ? '✓' : String(i + 1)))
      const lab = make('span', 'slabel')
      lab.appendChild(make('span', 'sname', name))
      lab.appendChild(make('span', 'sval', i === nowIdx ? 'Choose below' : (val || '-')))
      li.appendChild(lab)
      if (i < nowIdx) {
        li.title = 'Change ' + name.toLowerCase()
        li.addEventListener('click', () => { state.error = ''; state.phase = i === 0 ? 'plan' : 'trainer'; render() })
      }
      steps.appendChild(li)
    })
    card.appendChild(steps)
    const qrow = make('div', 'qrow')
    qrow.appendChild(make('p', 'q', question))
    card.appendChild(qrow)
    if (extra) card.appendChild(extra)
    const input = make('input', 'search')
    input.type = 'search'
    input.placeholder = 'Search by name'
    input.autocomplete = 'off'
    card.appendChild(input)
    const results = make('div', 'results')
    card.appendChild(results)
    if (state.error) card.appendChild(make('p', 'err', state.error))
    let hi = 0
    let shown = []
    function draw() {
      results.textContent = ''
      if (!state.employees) { results.appendChild(make('p', 'note', 'Loading staff...')); return }
      shown = filterEmployees(state.employees, input.value)
      if (!shown.length) { results.appendChild(make('p', 'note', 'No one matches "' + input.value + '".')); return }
      hi = Math.min(hi, shown.length - 1)
      shown.forEach((emp, i) => {
        const r = button('result' + (i === hi ? ' hi' : ''), emp.name, () => onPick(emp))
        results.appendChild(r)
      })
    }
    input.addEventListener('input', () => { hi = 0; draw() })
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); hi = Math.min(hi + 1, shown.length - 1); draw() }
      else if (e.key === 'ArrowUp') { e.preventDefault(); hi = Math.max(hi - 1, 0); draw() }
      else if (e.key === 'Enter') { e.preventDefault(); if (shown[hi]) onPick(shown[hi]) }
      e.stopPropagation()
    })
    draw()
    loadEmployees().then(draw).catch((err) => {
      results.textContent = ''
      results.appendChild(make('p', 'err', 'Couldn\'t load staff: ' + err.message + '. Use ABC\'s fields instead.'))
    })
    setTimeout(() => input.focus(), 0)
  }

  function renderPlan() {
    header(currentName ? 'Change PT plan' : 'Sell PT')
    let pool = plans
    const auto = {}
    let question = null
    for (const [key, name, label] of PT_STEPS.concat([['id', 'Package', 'Pick the package']])) {
      if (key in state.picks) { pool = pool.filter(p => p[key] === state.picks[key]); continue }
      const options = ptChoices(pool, key).filter(v => v !== '')
      if (options.length <= 1) { auto[key] = options[0]; continue }
      question = { key, name: key === 'id' ? 'Package' : name, label: key === 'id' && pool[0] && pool[0].kind === 'PIF' ? 'Which package?' : label, options }
      break
    }
    if (!question) {
      if (pool.length) choosePlan(pool[0])
      else { state.picks = {}; render() }
      return
    }
    // PIF has no "who / how often / term": its steps are Type then Package.
    const kind = state.picks.kind || auto.kind
    const stepList = kind === 'PIF' ? [PT_STEPS[0], ['id', 'Package', '']] : PT_STEPS
    const steps = make('ol', 'steps')
    const qIndex = stepList.findIndex(s => s[0] === question.key)
    stepList.forEach(([key, name], i) => {
      const isNow = key === question.key
      const isDone = qIndex === -1 || i < qIndex
      const li = make('li', 'step' + (isNow ? ' now' : isDone ? ' done' : ''))
      li.appendChild(make('span', 'dot', isDone ? '✓' : String(i + 1)))
      const lab = make('span', 'slabel')
      lab.appendChild(make('span', 'sname', name))
      let val = ''
      if (isDone) {
        const v = key in state.picks ? state.picks[key] : auto[key]
        val = key === 'kind' ? (PT_KIND_LABELS[v] || v) : (v || '-')
      } else if (isNow) val = 'Choose below'
      if (val) lab.appendChild(make('span', 'sval', val))
      li.appendChild(lab)
      if (isDone) {
        li.title = 'Change ' + name.toLowerCase()
        li.addEventListener('click', () => {
          for (const [k] of stepList.slice(i)) delete state.picks[k]
          delete state.picks.id
          render()
        })
      }
      steps.appendChild(li)
    })
    card.appendChild(steps)
    const qrow = make('div', 'qrow')
    qrow.appendChild(make('p', 'q', question.label))
    card.appendChild(qrow)
    const grid = make('div', 'grid')
    for (const value of question.options) {
      const tile = button('tile' + (question.key === 'id' ? ' wide' : ''), null, () => { state.picks[question.key] = value; render() })
      let text = value
      if (question.key === 'kind') text = PT_KIND_LABELS[value] || value
      if (question.key === 'id') text = (plans.find(p => p.id === value) || {}).name || value
      tile.appendChild(make('span', 'tname', text))
      const sub = question.key === 'kind' ? PT_KIND_SUBS[value] : ''
      if (sub) tile.appendChild(make('span', 'tsub', sub))
      else tile.classList.add('plain')
      grid.appendChild(tile)
    }
    card.appendChild(grid)
  }

  // Done: every step with an Edit, then staff click ABC's Next below.
  function renderDone() {
    header('Sell PT')
    const plan = currentName ? parsePtPlan(currentName) : null
    const box = make('div', 'summary')
    const row = (label, value, onEdit) => {
      const r = make('div', 'srow')
      r.appendChild(make('span', 'slab', label))
      r.appendChild(make('span', 'sv' + (value ? '' : ' none'), value || 'Not set'))
      r.appendChild(button('edit', value ? 'Edit' : 'Set', onEdit))
      box.appendChild(r)
    }
    const rows = ptSummaryRows(plan)
    if (!rows.length) row('Plan', '', () => { state.phase = 'plan'; state.picks = {}; render() })
    rows.forEach(([key, label, value], i) => row(label, value, () => {
      // Re-ask from this step, keeping the picks before it.
      state.picks = {}
      for (const [k] of rows.slice(0, i)) state.picks[k] = plan[k]
      state.phase = 'plan'
      render()
    }))
    row('Trainer', serviceName(), () => { state.phase = 'trainer'; state.error = ''; render() })
    row('Commission', commissionName(), () => { state.phase = 'commission'; state.error = ''; render() })
    card.appendChild(box)
    if (state.error) card.appendChild(make('p', 'err', state.error))
    else if (plan && serviceName() && commissionName()) card.appendChild(make('p', 'ready', 'All set. Click Next below to continue.'))
  }

  // Turn on club charges: ABC's own permission check (a manager can approve),
  // then the same save its Club Account dialog makes, with the card or bank
  // account already on file, then reopen this wizard for the member.
  function enableClubCharges(id) {
    const fail = (msg) => { state.error = msg + ' Use Go to Billing instead.'; render() }
    const run = () => {
      busy('Turning on club charges...')
      win.$.ajax({
        type: 'POST', url: '/editMember/getEditClubAccountSetup.spr', data: { memberId: id }, dataType: 'json', cache: false, timeout: 15000,
        success: (setup) => {
          const plan = ptClubAccountPlan(setup)
          if (!plan) { fail('There is no card or bank account on file for this member.'); return }
          try {
            win.AgreementRpc.updateMemberClubAccount(id, plan.methodId, plan.optionId, '1', '1', PT_CLUB_LIMIT, {
              callback: (message) => {
                if (message && String(message).trim()) { fail('ABC said: ' + message + '.'); return }
                console.log('[WCS Sell PT] club charges on for', id, 'with', plan.label)
                try { if (store) store.removeItem(PT_JUST_PICKED) } catch (e) {}
                win.location.href = '/RecurringServiceCommand.pml?wizardFirstLoad=1&command=AgreementCommand&startingMemberId=' + encodeURIComponent(id)
              },
              errorHandler: (msg) => fail('Couldn\'t save the club account (' + (msg || 'ABC error') + ').'),
              timeout: 15000,
            })
          } catch (err) { fail('Couldn\'t save the club account (' + err.message + ').') }
        },
        error: () => fail('Couldn\'t load the club account.'),
      })
    }
    state.error = ''
    // ABC asks the server whether this employee has the club account
    // permission and, if not, shows its manager override box. Never call
    // this without that check.
    const host = win.parent
    if (!host || typeof host.authorizeActionByName !== 'function') { fail('ABC\'s permission check is not available.'); return }
    host.authorizeActionByName('mem_edit_club_account_billing', run, win.page && win.page.beanName)
  }

  // No member on the service: ABC needs club account charges allowed first.
  function renderBlocked() {
    header('Sell PT')
    const alert = make('div', 'alert')
    alert.appendChild(make('h4', null, 'Turn on club account charges first'))
    alert.appendChild(make('p', null, (memberName || 'This member') + ' can\'t be sold a recurring service until their club account allows charges. ' +
      'Go to their Billing page, click Edit on Club Account, set Allow Club Charge Privilege to Yes and save. Then go back to Services and click Sell PT again.'))
    const id = memberId || remembered.id
    const btns = make('div', 'btns')
    alert.appendChild(btns)
    if (state.error) alert.appendChild(make('p', 'err', state.error))
    if (id && win.AgreementRpc && typeof win.AgreementRpc.updateMemberClubAccount === 'function' && win.$) {
      btns.appendChild(button('btn primary', 'Turn on club charges', () => enableClubCharges(id)))
    }
    if (id && typeof win.goMemberPage === 'function') {
      btns.appendChild(button('btn', 'Go to Billing', () => {
        try {
          if (store) {
            store.removeItem(PT_JUST_PICKED)
            store.setItem(PT_GO_BILLING, JSON.stringify({ id, tries: 0 }))
          }
        } catch (e) {}
        win.goMemberPage(id, 'RecurringServiceCommand')
      }))
    }
    card.appendChild(alert)
  }

  function render() {
    card.textContent = ''
    card.className = 'card'
    if (!clubOk) return renderBlocked()
    if (state.phase === 'plan') return renderPlan()
    if (state.phase === 'trainer') {
      return renderSearch('Who is the trainer?', 'Pick the trainer for these sessions', (emp) => {
        try { setTrainer(emp); state.error = ''; state.phase = 'commission' } catch (err) { state.error = err.message }
        render()
      })
    }
    if (state.phase === 'commission') {
      const same = state.trainer
        ? button('result same', 'Same as trainer: ' + state.trainer.name, () => setCommission(state.trainer))
        : null
      return renderSearch('Who gets the commission?', same ? 'Same as the trainer, or search for someone else' : 'Search for the commission employee', setCommission, same)
    }
    return renderDone()
  }

  if (!doc.getElementById('wcs-pt-focus-css')) {
    const st = doc.createElement('style')
    st.id = 'wcs-pt-focus-css'
    st.textContent = PT_FOCUS_CSS
    ;(doc.head || doc.documentElement).appendChild(st)
  }
  render()
  body.insertBefore(host, body.firstChild)
  showAbcRow(false)
}

// --- Check-in alert cues ----------------------------------------------------
// ABC's check-in feed (right-hand panel of the main shell) adds one
// `.checkin-card[cilid]` per check-in, with a `.datatrak-alert <severity>` tag
// per alert (e.g. "PAYMENT OVERDUE 12 DAYS", "MEMBER IS MINOR"). When a NEW
// card arrives with alerts, play a sound and show a banner (red alerts also
// flash the screen edge) so the front desk can't miss it. Cards already in the feed
// when the page loads are the baseline and never cue.
//
// Only two kinds of alert cue:
//   red         = past due / overdue balance, cancelled, expired, RFC / return
//                 for collections: BEEP BEEP BEEP + flashing red edge + banner
//   blue-double = need photo / DOB / address: double chime + blue banner
// Every other alert (minor, already checked in, prospect, ...) gets no cue.
const RED_ALERT_RE = /overdue|past due|balance due|cancel|expired|\bRFC\b|collections?/i
const IGNORE_ALERT_RE = /manual check ?in|free drink/i
// Missing member info: blue banner + the chime twice. Nothing else cues.
const NEED_INFO_RE = /need (photo|dob|date of birth|birth ?date|address)/i
const IGNORE_SEVERITIES = ['success', 'dark'] // ABC's green / grey info tags

function alertLevel(el) {
  const text = (el.textContent || '').trim()
  if (!text || IGNORE_ALERT_RE.test(text)) return null
  if (RED_ALERT_RE.test(text)) return 'red'
  if (IGNORE_SEVERITIES.some(c => el.classList.contains(c))) return null
  // Missing member info gets the double chime; every other alert gets no cue.
  return NEED_INFO_RE.test(text) ? 'blue-double' : null
}

// Only cue check-ins that just happened. The feed loads OLDER check-ins as
// staff scroll, and those are unseen too, so "unseen" alone isn't enough: the
// card's check-in time (`.timesince[title="YYYY-MM-DD HH:MM:SS"]`, club local
// time) must be within FRESH_MS of now. Cards without a readable time only
// cue if they're at the top of the feed.
const FRESH_MS = 2 * 60 * 1000
function isFreshCheckin(card) {
  const t = card.querySelector('.timesince[title]')
  const m = t && /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(t.getAttribute('title'))
  if (m) {
    const at = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime()
    return Math.abs(Date.now() - at) <= FRESH_MS
  }
  const first = card.parentElement && card.parentElement.querySelector('.checkin-card[cilid]')
  return first === card
}

// Staff-typed ABC alerts ("Member Message Alert"): the check-in card shows
// only the short message; the full note is in ABC's API. For a new check-in
// whose alerts include text that isn't a known system alert, ask for the
// member's staff alerts (main: member-alerts.js). PURPLE ones get the intense
// beep and a purple banner with the full note (Justin, 2026-09-29). Add
// colours to CUE_MESSAGE_COLORS to cue more.
const SYSTEM_ALERT_RE = /overdue|past due|balance|cancel|expire|\bRFC\b|collections?|need (photo|dob|date of birth|birth ?date|address|email)|access restriction|already checked|minor|manual check ?in|free drink|recurring service|agreement|pending pos|freeze|frozen|credit card|celebrate/i
const CUE_MESSAGE_COLORS = /purple/i
const messageChecked = new Set()
// OFF until Justin is ready to launch purple alerts (2026-09-29). The whole
// flow is built and was tested end to end (ABC note lookup, blocking box,
// initials, purple_alert_acks log, migration 217 applied): set this to true
// and release to turn it on. While false, check-ins make no alert lookups.
const PURPLE_ALERTS_ENABLED = false

function checkMemberMessages(card, cilid) {
  if (!PURPLE_ALERTS_ENABLED) return
  if (messageChecked.has(cilid)) return
  const memberId = (card.getAttribute('memberid') || '').toLowerCase()
  if (!/^[0-9a-f]{32}$/.test(memberId)) return
  const texts = [...card.querySelectorAll('.datatrak-alert')].map(a => (a.textContent || '').trim()).filter(Boolean)
  if (!texts.some(t => !SYSTEM_ALERT_RE.test(t))) return
  messageChecked.add(cilid)
  const title = card.querySelector('.title')
  const name = title ? tidyName(title.textContent.trim()) : ''
  ipcRenderer.invoke('abc-member-alerts', memberId).then(res => {
    const alerts = ((res && res.alerts) || []).filter(a => CUE_MESSAGE_COLORS.test(a.color || ''))
    if (alerts.length) showPurpleAck({ memberId, name, alerts })
  }).catch(() => {})
}

// --- PURPLE: blocking acknowledgement -----------------------------------------
// Purple is serious (Justin, 2026-09-29). Instead of a banner: a box in the
// middle of a dimmed, click-blocked screen, the intense beep every 10s, and it
// only closes when staff type their initials and confirm. Each close is
// logged server-side (purple_alert_acks) with the ABC login and times. If the
// server can't be reached twice, it can be closed anyway so the desk isn't
// stuck, and that's written to the app log.
const PURPLE_BEEP_MS = 10 * 1000
const purpleQueue = []
let purpleHost = null
let purpleRoot = null
let purpleBeep = null
let purpleCurrent = null

function showPurpleAck(item) {
  purpleQueue.push(item)
  if (!purpleCurrent) nextPurple()
}

function ensurePurpleHost() {
  if (purpleHost) return
  ensureDisplayFont(document)
  purpleHost = document.createElement('div')
  purpleHost.id = 'wcs-purple-ack'
  purpleHost.style.cssText = 'position:fixed;inset:0;z-index:2147483647;'
  purpleRoot = purpleHost.attachShadow({ mode: 'closed' })
  purpleRoot.innerHTML = '<style>' +
    ".veil{position:fixed;inset:0;background:rgba(30,0,50,.78);display:flex;align-items:center;justify-content:center;font-family:'Inter',-apple-system,'Segoe UI',sans-serif;}" +
    '.box{width:min(620px,92vw);background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 0 0 6px #9f3cf5,0 30px 80px rgba(0,0,0,.6);animation:ring 1.2s ease-in-out infinite;}' +
    '@keyframes ring{0%,100%{box-shadow:0 0 0 6px #9f3cf5,0 30px 80px rgba(0,0,0,.6)}50%{box-shadow:0 0 0 14px rgba(159,60,245,.55),0 30px 80px rgba(0,0,0,.6)}}' +
    '.head{background:#6b21a8;color:#fff;padding:18px 24px;}' +
    '.kicker{font-family:' + DISPLAY_FONT + ';font-size:22px;letter-spacing:.06em;}' +
    '.name{font-size:26px;font-weight:800;margin-top:2px;}' +
    '.body{padding:20px 24px;color:#1a1a2e;}' +
    '.alert{border-left:5px solid #6b21a8;background:#f5efff;border-radius:8px;padding:12px 14px;margin-bottom:10px;}' +
    '.msg{font-weight:800;font-size:17px;}' +
    '.note{font-size:16px;margin-top:6px;white-space:pre-wrap;line-height:1.4;}' +
    '.ack{display:flex;gap:10px;align-items:center;margin-top:16px;flex-wrap:wrap;}' +
    '.ack label{font-weight:700;font-size:14px;}' +
    '.ack input{width:110px;border:2px solid #6b21a8;border-radius:8px;padding:9px 10px;font-size:18px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;}' +
    '.ack button{border:0;border-radius:10px;padding:11px 18px;background:#6b21a8;color:#fff;font-weight:800;font-size:15px;cursor:pointer;}' +
    '.ack button:disabled{opacity:.4;cursor:not-allowed;}' +
    '.ack button.skip{background:#e2e8f0;color:#1a1a2e;}' +
    '.status{font-size:13px;font-weight:700;color:#9b2c2c;margin-top:8px;min-height:16px;}' +
    '.more{font-size:12px;color:#6e6e73;margin-top:6px;}' +
    '</style><div class="veil"><div class="box"><div class="head"><div class="kicker">PURPLE ALERT</div><div class="name"></div></div>' +
    '<div class="body"><div class="alerts"></div>' +
    '<div class="ack"><label for="i">Your initials</label><input id="i" maxlength="4" autocomplete="off" spellcheck="false">' +
    '<button type="button" class="ok" disabled>I\'ve read this</button><button type="button" class="skip" hidden>Close without saving</button></div>' +
    '<div class="status"></div><div class="more"></div></div></div></div>'
  // Typing initials must not reach ABC's keyboard shortcuts.
  for (const type of ['keydown', 'keyup', 'keypress']) purpleHost.addEventListener(type, e => e.stopPropagation())
  const input = purpleRoot.getElementById('i')
  const ok = purpleRoot.querySelector('.ok')
  const valid = () => input.value.replace(/[^A-Za-z]/g, '').length >= 2
  input.addEventListener('input', () => { ok.disabled = !valid() })
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && valid()) submitPurple() })
  ok.addEventListener('click', submitPurple)
  purpleRoot.querySelector('.skip').addEventListener('click', () => {
    console.log('[WCS purple] closed WITHOUT saving (server unreachable) member=' + (purpleCurrent && purpleCurrent.memberId))
    nextPurple()
  })
  document.documentElement.appendChild(purpleHost)
}

function nextPurple() {
  purpleCurrent = purpleQueue.shift() || null
  if (!purpleCurrent) {
    clearInterval(purpleBeep)
    purpleBeep = null
    if (purpleHost) purpleHost.style.display = 'none'
    return
  }
  ensurePurpleHost()
  purpleCurrent.shownAt = new Date().toISOString()
  purpleCurrent.failures = 0
  purpleRoot.querySelector('.name').textContent = purpleCurrent.name || 'Member'
  const list = purpleRoot.querySelector('.alerts')
  list.textContent = ''
  for (const a of purpleCurrent.alerts) {
    const box = document.createElement('div')
    box.className = 'alert'
    const msg = document.createElement('div')
    msg.className = 'msg'
    msg.textContent = a.message
    box.appendChild(msg)
    if (a.note && a.note.toLowerCase() !== String(a.message).toLowerCase()) {
      const note = document.createElement('div')
      note.className = 'note'
      note.textContent = a.note
      box.appendChild(note)
    }
    list.appendChild(box)
  }
  const input = purpleRoot.getElementById('i')
  input.value = ''
  purpleRoot.querySelector('.ok').disabled = true
  purpleRoot.querySelector('.skip').hidden = true
  purpleRoot.querySelector('.status').textContent = ''
  purpleRoot.querySelector('.more').textContent = purpleQueue.length ? `${purpleQueue.length} more purple alert(s) waiting` : ''
  purpleHost.style.display = ''
  setTimeout(() => input.focus(), 50)
  playCue('red')
  clearInterval(purpleBeep)
  purpleBeep = setInterval(() => playCue('red'), PURPLE_BEEP_MS)
}

async function submitPurple() {
  const item = purpleCurrent
  if (!item) return
  const input = purpleRoot.getElementById('i')
  const ok = purpleRoot.querySelector('.ok')
  const status = purpleRoot.querySelector('.status')
  const initials = input.value.replace(/[^A-Za-z]/g, '').toUpperCase()
  if (initials.length < 2) return
  ok.disabled = true
  status.textContent = 'Saving…'
  const staffName = scrapeStaffName()
  let failed = null
  for (const a of item.alerts) {
    let r
    try {
      r = await ipcRenderer.invoke('abc-member-alert-ack', {
        memberId: item.memberId, memberName: item.name, alertId: a.alertId, message: a.message, note: a.note,
        initials, staffName, shownAt: item.shownAt,
      })
    } catch (e) {
      r = { ok: false, error: 'Save failed' }
    }
    if (!r || !r.ok) { failed = (r && r.error) || 'Save failed'; break }
  }
  if (!failed) { nextPurple(); return }
  item.failures = (item.failures || 0) + 1
  ok.disabled = false
  status.textContent = '⚠ ' + failed + '. Try again.'
  // Don't trap the desk if the server is down; the close is logged locally.
  if (item.failures >= 2) purpleRoot.querySelector('.skip').hidden = false
}

// --- Check-in milestones: party cue --------------------------------------------
// ghl-sync's nightly milestone job gives a member one visit short of a
// milestone a show-once ABC alert, "CELEBRATE 10TH VISIT!" (checkinMilestonesJob.js),
// so it lands on the card of the milestone check-in itself. When a fresh card
// carries it: a party fanfare and a gold banner with confetti, so the desk
// makes a moment of it. Never blocks the screen; a red cue on the same
// check-in plays first.
function parseCelebration(text) {
  const m = /CELEBRATE\s+(\d+)\s*TH\s+VISIT/i.exec(String(text || ''))
  return m ? Number(m[1]) : null
}

const celebrated = new Set() // cilids already partied (cards are rescanned)
const PARTY_MS = 12 * 1000
const CONFETTI_COLORS = ['#f6c343', '#ff6b6b', '#4dabf7', '#51cf66', '#cc5de8', '#ffa94d']
let partyHost = null
let partyRoot = null
let partyTimer = null

function showPartyCue(party, belowAlert) {
  playCue('party')
  if (!partyHost) {
    partyHost = document.createElement('div')
    partyHost.id = 'wcs-party-cue'
    partyHost.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;'
    partyRoot = partyHost.attachShadow({ mode: 'closed' })
    partyRoot.innerHTML = '<style>' +
      '.banner{position:fixed;left:50%;transform:translateX(-50%);max-width:min(620px,90vw);pointer-events:auto;cursor:pointer;' +
      'border-radius:14px;padding:14px 24px;color:#3b2500;background:linear-gradient(135deg,#ffe38a,#f6b93b 55%,#f39c12);' +
      "font:600 17px/1.35 'Inter',-apple-system,'Segoe UI',sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.35);text-align:center;" +
      'animation:pop .45s cubic-bezier(.2,1.6,.4,1);}' +
      '@keyframes pop{from{transform:translateX(-50%) scale(.6);opacity:0}to{transform:translateX(-50%) scale(1);opacity:1}}' +
      '.name{font-size:22px;font-weight:800;}' +
      '.hint{font-size:12px;font-weight:500;opacity:.75;margin-top:4px;}' +
      '.bit{position:fixed;top:-12px;width:9px;height:14px;border-radius:2px;opacity:.95;animation:fall linear forwards;}' +
      '@keyframes fall{to{transform:translateY(105vh) rotate(720deg);opacity:.2}}' +
      '</style><div class="confetti"></div><div class="banner"><div class="name"></div><div class="what"></div>' +
      '<div class="hint">Give them a shout-out! Click to dismiss</div></div>'
    partyRoot.querySelector('.banner').addEventListener('click', hidePartyCue)
    document.documentElement.appendChild(partyHost)
  }
  const banner = partyRoot.querySelector('.banner')
  banner.style.top = belowAlert ? '130px' : '14px'
  // Restart the pop for back-to-back milestones.
  banner.style.animation = 'none'
  void banner.offsetWidth
  banner.style.animation = ''
  partyRoot.querySelector('.name').textContent = '🎉 ' + (party.name || 'Milestone check-in')
  partyRoot.querySelector('.what').textContent = party.n + 'th visit!'
  const confetti = partyRoot.querySelector('.confetti')
  confetti.textContent = ''
  for (let i = 0; i < 40; i++) {
    const bit = document.createElement('span')
    bit.className = 'bit'
    bit.style.left = (Math.random() * 100) + 'vw'
    bit.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length]
    bit.style.animationDuration = (1.6 + Math.random() * 1.2) + 's'
    bit.style.animationDelay = (Math.random() * 0.4) + 's'
    confetti.appendChild(bit)
  }
  partyHost.style.display = ''
  clearTimeout(partyTimer)
  partyTimer = setTimeout(hidePartyCue, PARTY_MS)
}

function hidePartyCue() {
  clearTimeout(partyTimer)
  if (partyHost) partyHost.style.display = 'none'
}

const seenCheckins = new Set()
let alertBaselineDone = false
const pendingRecheck = new Map() // cilid -> tries left (alerts can render a beat after the card)

function scanCheckinFeed() {
  if (window.top !== window) return
  const cards = document.querySelectorAll('.checkin-card[cilid]')
  if (!alertBaselineDone) {
    // Wait for the feed to render before taking the baseline.
    if (!cards.length && !document.querySelector('#checkin-panel')) return
    cards.forEach(c => seenCheckins.add(c.getAttribute('cilid')))
    alertBaselineDone = true
    return
  }
  let worst = null
  const hits = []
  let name = ''
  let party = null
  cards.forEach(card => {
    const id = card.getAttribute('cilid')
    const isNew = !seenCheckins.has(id)
    if (!isNew && !pendingRecheck.has(id)) return
    seenCheckins.add(id)
    if (isNew && !isFreshCheckin(card)) return // older check-in loaded by scrolling
    checkMemberMessages(card, id)
    if (!celebrated.has(id)) {
      const n = [...card.querySelectorAll('.datatrak-alert')].map(a => parseCelebration(a.textContent)).find(Boolean)
      if (n) {
        celebrated.add(id)
        const t = card.querySelector('.title')
        party = { n, name: t ? tidyName(t.textContent.trim()) : '' }
      }
    }
    const found = []
    card.querySelectorAll('.datatrak-alert').forEach(a => {
      const level = alertLevel(a)
      if (level) found.push({ text: (a.textContent || '').trim(), level })
    })
    if (!found.length) {
      const left = isNew ? 2 : pendingRecheck.get(id) - 1
      if (left > 0) pendingRecheck.set(id, left); else pendingRecheck.delete(id)
      return
    }
    pendingRecheck.delete(id)
    const t = card.querySelector('.title')
    if (!name && t) name = tidyName(t.textContent.trim())
    found.forEach(f => {
      hits.push(f)
      // red > blue-double > blue
      if (f.level === 'red') worst = 'red'
      else if (f.level === 'blue-double' && worst !== 'red') worst = 'blue-double'
      else if (!worst) worst = 'blue'
    })
  })
  if (worst) showAlertCue(worst, name, hits)
  // After a red/blue cue, give its sound a moment before the fanfare.
  if (party) {
    if (worst) setTimeout(() => showPartyCue(party, true), 1600)
    else showPartyCue(party, false)
  }
}

// The ABC tab is muted (so ABC's own sounds never play), so the cue sound is
// played by the main process from its own hidden window (alert-sound.js).
function playCue(level) {
  ipcRenderer.send('abc-alert-sound', level)
}

let cueHost = null
let cueRoot = null
let cueTimer = null
function showAlertCue(sound, name, hits) {
  // Purple (staff alert, full note) uses the intense red beep.
  playCue(sound === 'purple' ? 'red' : sound)
  const level = sound === 'red' || sound === 'purple' ? sound : 'blue' // blue-double looks the same as blue
  if (!cueHost) {
    cueHost = document.createElement('div')
    cueHost.id = 'wcs-alert-cue'
    cueHost.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;'
    cueRoot = cueHost.attachShadow({ mode: 'closed' })
    cueRoot.innerHTML = '<style>' +
      '.edge{position:fixed;inset:0;pointer-events:none;animation:pulse 0.8s ease-in-out 4;}' +
      '.edge.red{box-shadow:inset 0 0 0 10px #e53e3e,inset 0 0 60px 20px rgba(229,62,62,.55);}' +
      '.edge.purple{box-shadow:inset 0 0 0 10px #9f3cf5,inset 0 0 60px 20px rgba(159,60,245,.55);}' +
      '@keyframes pulse{0%,100%{opacity:1}50%{opacity:.25}}' +
      '.banner{position:fixed;top:14px;left:50%;transform:translateX(-50%);max-width:min(720px,90vw);' +
      'pointer-events:auto;cursor:pointer;border-radius:12px;padding:14px 22px;color:#fff;' +
      "font:600 18px/1.35 'Inter',-apple-system,'Segoe UI',sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.35);}" +
      '.banner.red{background:#c53030;}.banner.blue{background:#2b6cb0;}.banner.purple{background:#6b21a8;}' +
      '.name{font-size:20px;font-weight:800;margin-bottom:4px;}' +
      '.alerts{display:flex;flex-wrap:wrap;gap:6px;}' +
      '.tag{background:rgba(255,255,255,.18);border-radius:6px;padding:2px 8px;font-size:15px;white-space:pre-wrap;}' +
      '.hint{font-size:12px;font-weight:500;opacity:.8;margin-top:6px;}' +
      '</style><div class="edge"></div><div class="banner"><div class="name"></div>' +
      '<div class="alerts"></div><div class="hint">Click to dismiss</div></div>'
    cueRoot.querySelector('.banner').addEventListener('click', hideAlertCue)
    document.documentElement.appendChild(cueHost)
  }
  const edge = cueRoot.querySelector('.edge')
  const banner = cueRoot.querySelector('.banner')
  // Red and purple flash the screen edge; blue is banner + chime only.
  edge.style.display = level === 'blue' ? 'none' : ''
  edge.className = 'edge ' + level
  // Restart the pulse for back-to-back check-ins.
  edge.style.animation = 'none'
  void edge.offsetWidth
  edge.style.animation = ''
  banner.className = 'banner ' + level
  cueRoot.querySelector('.name').textContent = (level === 'red' ? '⚠ ' : level === 'purple' ? '💬 ' : '') + (name || 'Check-in alert')
  const alerts = cueRoot.querySelector('.alerts')
  alerts.textContent = ''
  hits.forEach(h => {
    const tag = document.createElement('span')
    tag.className = 'tag'
    tag.textContent = h.text
    alerts.appendChild(tag)
  })
  cueHost.style.display = ''
  clearTimeout(cueTimer)
  // Purple carries a message to read, so it stays up longest.
  cueTimer = setTimeout(hideAlertCue, level === 'purple' ? 45000 : level === 'red' ? 15000 : 8000)
}

function hideAlertCue() {
  clearTimeout(cueTimer)
  if (cueHost) cueHost.style.display = 'none'
}

// --- Incoming-call banner (WCS ABC only) -----------------------------------
// main (call-poller.js) sends 'incoming-call' for each call GHL reports to this
// club. Member / PT client: who they are. Anyone else: "Not a member" with the
// GHL contact, ready for the telephony enquiry form (not built yet). Banners
// stack, newest on top, and stay until staff close them.
let callHost = null
let callStack = null
let clearAllBtn = null
// Stepping away from the desk: untouched call cards clear themselves after
// this long; a card staff started working (any button, or Collect info)
// stays until closed. At most MAX_CALL_CARDS show; a new call pushes out the
// oldest untouched card first.
const CALL_CARD_TTL_MS = 10 * 60 * 1000
const MAX_CALL_CARDS = 3

function syncClearAll() {
  if (clearAllBtn) clearAllBtn.hidden = callStack.querySelectorAll('.card').length < 2
}
function ensureCallHost() {
  if (callHost) return
  callHost = document.createElement('div')
  callHost.id = 'wcs-call-banner'
  callHost.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;pointer-events:none;display:flex;flex-direction:column;'
  const root = callHost.attachShadow({ mode: 'closed' })
  root.innerHTML = '<style>' +
    ".stack{display:flex;flex-direction:column;gap:6px;padding:6px 12px;font:500 14px/1.3 'Inter',-apple-system,'Segoe UI',sans-serif;}" +
    '.card{pointer-events:auto;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;border-radius:10px;padding:7px 8px 7px 14px;' +
    'color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.3);animation:drop .2s ease-out;}' +
    '@keyframes drop{from{transform:translateY(-12px);opacity:0}to{transform:none;opacity:1}}' +
    '.card.member{background:linear-gradient(135deg,#1f6f43,#2f855a);}' +
    '.card.warn{background:linear-gradient(135deg,#9b2c2c,#c53030);}' +
    '.card.unknown{background:linear-gradient(135deg,#1a365d,#2b6cb0);}' +
    '.info{flex:1;min-width:0;display:flex;align-items:center;gap:10px;white-space:nowrap;overflow:hidden;}' +
    '.kicker{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;opacity:.8;}' +
    '.name{font-size:18px;font-weight:800;}' +
    '.tags{display:flex;gap:5px;}' +
    '.tag{background:rgba(255,255,255,.2);border-radius:5px;padding:1px 7px;font-size:12px;font-weight:600;}' +
    '.tag.hot{background:#fff;color:#9b2c2c;}' +
    '.sub{font-size:12px;opacity:.85;overflow:hidden;text-overflow:ellipsis;}' +
    '.act{pointer-events:auto;border:0;border-radius:8px;padding:6px 11px;font-weight:700;font-size:13px;font-family:inherit;' +
    'background:#fff;color:#1a365d;cursor:pointer;white-space:nowrap;}' +
    '.act:hover{filter:brightness(.92);}.act:disabled{opacity:.45;cursor:not-allowed;filter:none;}' +
    '.act.ghost{background:transparent;color:#fff;box-shadow:inset 0 0 0 2px rgba(255,255,255,.7);}' +
    '.acts{display:flex;gap:6px;flex-shrink:0;}' +
    '.form{flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px;align-items:center;}' +
    '.form[hidden]{display:none;}' +
    '.form input{border:0;border-radius:7px;padding:6px 9px;font-family:inherit;font-size:13px;width:150px;color:#1a202c;}' +
    '.form input.email{width:210px;}' +
    '.status{font-size:12px;font-weight:700;}' +
    '.link{text-decoration:underline;cursor:pointer;font-weight:700;}' +
    '.clear{pointer-events:auto;align-self:flex-end;border:0;border-radius:999px;padding:3px 10px;margin-right:12px;' +
    'font-weight:700;font-size:11px;font-family:inherit;background:rgba(26,32,44,.85);color:#fff;cursor:pointer;}.clear[hidden]{display:none;}' +
    '.x{flex-shrink:0;width:26px;height:26px;border:0;border-radius:50%;background:rgba(255,255,255,.2);' +
    'color:#fff;font-size:14px;cursor:pointer;}.x:hover{background:rgba(255,255,255,.35);}' +
    '</style><div class="stack"></div>'
  callStack = root.querySelector('.stack')
  clearAllBtn = el('button', 'clear', 'Clear all calls')
  clearAllBtn.hidden = true
  clearAllBtn.addEventListener('click', () => {
    callStack.querySelectorAll('.card').forEach(c => c.remove())
    syncClearAll()
  })
  callStack.after(clearAllBtn)
  for (const type of ['keydown', 'keyup', 'keypress']) {
    callHost.addEventListener(type, e => e.stopPropagation())
  }
  document.documentElement.appendChild(callHost)
}

function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}

// Open a member's ABC record in the #main frame. ABC's own member search loads
// exactly this URL; wizardFirstLoad=1 starts the agreement page fresh, so it
// works from any screen (the bare AgreementCommand-AgreementTag URL only swaps
// the member when an agreement page is already open). Verified 2026-09-28 for
// same-club and other-club members.
function openAbcMember(memberId) {
  if (!/^[0-9a-f]{32}$/i.test(String(memberId || ''))) return
  const frame = document.querySelector('#main')
  if (!frame || !frame.contentWindow) return
  frame.contentWindow.location.href = '/AgreementCommand.pml?wizardFirstLoad=1&selectedMemberId=' + memberId
}

function actButton(label, onClick, cls = '') {
  const b = el('button', ('act ' + cls).trim(), label)
  b.addEventListener('click', onClick)
  return b
}

function openButton(label, memberId) {
  return actButton(label, () => openAbcMember(memberId))
}

// The same tools as the ABC Actions toolbar, fed with the caller instead of a
// scraped profile. getData() is read at click time so the enquiry form's
// latest values are what gets prefilled.
function withStaff(data) {
  const staffName = scrapeStaffName()
  return staffName ? { ...data, staffName } : data
}
const callAction = (channel, getData) => () => ipcRenderer.send(channel, withStaff(getData()))

// GHL's call webhook only has the full name.
function splitName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  return { firstName: parts[0] || '', lastName: parts.slice(1).join(' ') }
}

// Telephony enquiry for a caller who isn't a member: first / last / email onto
// their GHL contact (tagged 'telephony enquiry' by the API), then Book tour.
function enquiryForm(call, nameEl, onSaved) {
  const form = el('div', 'form')
  form.hidden = true
  const input = (ph, value, cls) => {
    const i = el('input', cls || '')
    i.placeholder = ph
    i.value = value || ''
    i.addEventListener('keydown', e => { if (e.key === 'Enter') save() })
    form.appendChild(i)
    return i
  }
  // Names start blank: GHL's name for an unknown caller is often a placeholder.
  const first = input('First name', '')
  const last = input('Last name', '')
  const email = input('Email', call.email, 'email')
  email.type = 'email'
  const btn = actButton('Save', () => save())
  form.appendChild(btn)
  const status = el('span', 'status')
  form.appendChild(status)

  async function save() {
    if (btn.disabled) return
    btn.disabled = true
    status.textContent = 'Saving…'
    const staffName = scrapeStaffName()
    let r
    try {
      r = await ipcRenderer.invoke('call-enquiry-save', {
        callId: call.id, firstName: first.value, lastName: last.value, email: email.value, staffName,
      })
    } catch (err) {
      r = { ok: false, error: 'Save failed' }
    }
    btn.disabled = false
    if (!r || !r.ok) { status.textContent = '⚠ ' + ((r && r.error) || 'Save failed'); return }
    first.value = r.firstName || first.value
    last.value = r.lastName || ''
    email.value = r.email || ''
    nameEl.textContent = [first.value, last.value].filter(Boolean).join(' ')
    status.textContent = ''
    form.hidden = true
    onSaved()
  }

  const open = () => { form.hidden = false; first.focus() }
  return { form, open, values: () => ({ firstName: first.value.trim(), lastName: last.value.trim(), email: email.value.trim() }) }
}

function showIncomingCall(call) {
  ensureCallHost()
  const matches = Array.isArray(call.matches) ? call.matches : []
  // A NON-MEMBER ABC record (prospect / guest) is still an enquiry.
  const m = matches[0] && !matches[0].nonMember ? matches[0] : null
  const nonMemberRec = !m && matches[0] ? matches[0] : null
  const warn = m && (!m.active || m.pastDue)
  const card = el('div', 'card ' + (m ? (warn ? 'warn' : 'member') : 'unknown'))
  // One row: who's calling on the left, actions on the right.
  const body = el('div', 'info')
  const when = new Date(call.at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  body.appendChild(el('span', 'kicker', `Call · ${when}`))
  const tags = el('div', 'tags')
  if (m) {
    body.appendChild(el('span', 'name', m.name || call.name || call.phone || 'Member'))
    tags.appendChild(el('span', 'tag' + (m.active ? '' : ' hot'), m.active ? 'Member · Active' : `Member · ${m.status || 'Inactive'}`))
    if (m.pastDue) tags.appendChild(el('span', 'tag hot', 'Past due'))
    if (m.membershipType) tags.appendChild(el('span', 'tag', m.membershipType))
    if (m.clubName && m.clubName !== call.clubName) tags.appendChild(el('span', 'tag', `Home: ${m.clubName}`))
    if (m.ptClient) tags.appendChild(el('span', 'tag', m.ptTrainer ? `PT client · ${m.ptTrainer}` : 'PT client'))
    body.appendChild(tags)
    const sub = el('span', 'sub', [call.phone, m.barcode ? `#${m.barcode}` : ''].filter(Boolean).join(' · '))
    // Others sharing the number (family): click a name to open them instead.
    const others = matches.slice(1).filter(o => !o.nonMember && o.name)
    if (others.length) {
      sub.appendChild(document.createTextNode(' · Also: '))
      others.forEach((o, i) => {
        if (i) sub.appendChild(document.createTextNode(', '))
        const a = el('span', 'link', o.name)
        a.addEventListener('click', () => openAbcMember(o.memberId))
        sub.appendChild(a)
      })
    }
    body.appendChild(sub)
  }
  let getData
  let tourBtn = null
  let collectBtn = null
  let enquiry = null
  if (!m) {
    const nameEl = el('span', 'name', call.name || (nonMemberRec && nonMemberRec.name) || call.phone || 'Unknown caller')
    body.appendChild(nameEl)
    tags.appendChild(el('span', 'tag hot', 'Not a member'))
    if (nonMemberRec) tags.appendChild(el('span', 'tag', `ABC non-member · ${nonMemberRec.clubName || ''}`))
    // Matches are active-first, so a real membership further down is a lapsed one.
    const former = matches.find(o => !o.nonMember)
    if (former) {
      const t = el('span', 'tag link', `Former member · ${former.status || 'Inactive'}`)
      t.title = 'Open their old account'
      t.addEventListener('click', () => openAbcMember(former.memberId))
      tags.appendChild(t)
    }
    body.appendChild(tags)
    const sub = [call.phone, call.lookupError ? 'Member lookup failed' : '']
    body.appendChild(el('span', 'sub', sub.filter(Boolean).join(' · ')))
    enquiry = enquiryForm(call, nameEl, () => {
      if (tourBtn) { tourBtn.disabled = false; tourBtn.title = '' }
      if (collectBtn) collectBtn.remove()
      tags.appendChild(el('span', 'tag', 'Saved ✓'))
    })
    getData = () => ({ ...enquiry.values(), phone: call.phone || '' })
  } else {
    const names = { firstName: m.firstName, lastName: m.lastName }
    if (!names.firstName) Object.assign(names, splitName(m.name))
    getData = () => ({
      ...names, email: m.email || call.email || '', phone: call.phone || '',
      barcode: m.barcode || '', homeClub: m.clubName || '',
    })
  }
  card.appendChild(body)
  const acts = el('div', 'acts')
  if (m) {
    acts.appendChild(openButton('Open profile', m.memberId))
    acts.appendChild(actButton('Book Day One', callAction('abc-book-day-one', getData)))
    acts.appendChild(actButton('VIPs', callAction('abc-open-vip', getData)))
    acts.appendChild(actButton('Cancel Tool', callAction('abc-open-cancel-tool', getData), 'ghost'))
  } else {
    collectBtn = actButton('Collect info', () => enquiry.open())
    acts.appendChild(collectBtn)
    // Book tour opens once the enquiry is saved, so the tour lands on a named contact.
    tourBtn = actButton('Book tour', callAction('abc-book-tour', getData))
    tourBtn.disabled = true
    tourBtn.title = 'Collect info and save first'
    acts.appendChild(tourBtn)
    acts.appendChild(actButton('Book Day One', callAction('abc-book-day-one', getData)))
    acts.appendChild(actButton('VIPs', callAction('abc-open-vip', getData)))
    if (nonMemberRec) acts.appendChild(openButton('ABC record', nonMemberRec.memberId))
  }
  card.appendChild(acts)
  const x = el('button', 'x', '✕')
  x.title = 'Dismiss'
  x.addEventListener('click', () => { card.remove(); syncClearAll() })
  card.appendChild(x)
  if (enquiry) card.appendChild(enquiry.form)
  // Any click on a button (other than close) means staff are working this call.
  acts.addEventListener('click', () => { card.dataset.busy = '1' })
  callStack.prepend(card)
  const age = Date.now() - (call.at || Date.now())
  setTimeout(() => {
    if (card.dataset.busy || !card.isConnected) return
    card.remove()
    syncClearAll()
  }, Math.max(CALL_CARD_TTL_MS - age, 60 * 1000))
  // Too many: drop the oldest untouched card, or the oldest if all are busy.
  while (callStack.children.length > MAX_CALL_CARDS) {
    const cards = [...callStack.children]
    const victim = cards.reverse().find(c => !c.dataset.busy) || callStack.lastElementChild
    victim.remove()
  }
  syncClearAll()
}

if (IS_ABC_APP && window.top === window) {
  ipcRenderer.on('incoming-call', (e, call) => {
    try { showIncomingCall(call || {}) } catch (err) { console.error('[WCS Scraper] call banner failed', err) }
  })
}

window.addEventListener('DOMContentLoaded', () => {
  tryAutoFill()

  // WCS ABC only: check-in alert cues (main shell)
  if (IS_ABC_APP) {
    scanCheckinFeed()
    setInterval(scanCheckinFeed, 750)
  }

  updateToolbar()
  setInterval(updateToolbar, 1000)

  // WCS ABC only: Club Home quick buttons (main shell)
  if (IS_ABC_APP && window.top === window) {
    updateClubHomeButtons()
    setInterval(updateClubHomeButtons, 1000)
    refreshClubMemo()
    setInterval(refreshClubMemo, MEMO_REFRESH_MS)
    setInterval(updateClubHomeMemo, 1000)
    refreshPickerConfig()
    setInterval(refreshPickerConfig, PICKER_CFG_REFRESH_MS)
    // Electronic Agreement Entry: plan picker + plan-locked billing
    setInterval(() => {
      // Sell PT: Services tab button + recurring service picker
      try { updateSellPtButton() } catch (err) { console.error('[WCS Scraper] Sell PT button failed', err) }
      try { updatePtPicker() } catch (err) { console.error('[WCS Scraper] PT picker failed', err) }
      try { updatePtBillingGuide() } catch (err) { console.error('[WCS Scraper] PT billing guide failed', err) }
      try { updatePlanPicker() } catch (err) { console.error('[WCS Scraper] plan picker failed', err) }
      try { updateAgreementBilling() } catch (err) { console.error('[WCS Scraper] agreement billing failed', err) }
      try { trackDueToday(); watchPosSale() } catch (err) { console.error('[WCS Scraper] signup trigger failed', err) }
    }, 500)
  }
  console.log('[WCS Scraper] Loaded on:', window.location.href)

  setInterval(() => {
    scrapeAll()
    const doc = getDoc()
    if (doc !== document) {
      console.log('[WCS Scraper] Found #main iframe, scraping...')
    }
  }, 500)

  watchMainFrame()
  setInterval(watchMainFrame, 1000)

  // Log when member data is found
  setInterval(() => {
    if (Object.keys(memberData).length > 0) {
      console.log('[WCS Scraper] Member data:', JSON.stringify(memberData))
    }
  }, 3000)

  // Credential capture for ABC login form
  let captured = false
  function captureAbcLogin() {
    if (captured) return
    const passwordField = document.querySelector('input[type="password"]')
    if (!passwordField || !passwordField.offsetParent) return

    const container = passwordField.closest('form') || document.body
    if (container._wcsCapture) return
    container._wcsCapture = true

    function trySend() {
      const usernameField = container.querySelector('input[type="email"], input[type="text"], input[name*="user" i], input[name*="User"], input[name*="email" i]')
      const username = usernameField?.value?.trim()
      const password = passwordField?.value
      if (username && password && !captured) {
        captured = true
        console.log('[WCS Scraper] Captured ABC login credentials')
        ipcRenderer.send('credential-captured', { service: 'abc', username, password })
        setTimeout(() => { captured = false }, 5000)
      }
    }

    if (container.tagName === 'FORM') container.addEventListener('submit', trySend)
    const buttons = container.querySelectorAll('button, input[type="submit"], [role="button"]')
    buttons.forEach(btn => {
      if (btn._wcsCapture) return
      btn._wcsCapture = true
      btn.addEventListener('click', () => setTimeout(trySend, 100))
    })
    passwordField.addEventListener('keydown', (e) => { if (e.key === 'Enter') setTimeout(trySend, 100) })
  }

  // Retry auto-fill for SPA-rendered login pages
  tryAutoFill()
  setTimeout(tryAutoFill, 1000)
  setTimeout(tryAutoFill, 3000)

  captureAbcLogin()
  setInterval(captureAbcLogin, 2000)
})
