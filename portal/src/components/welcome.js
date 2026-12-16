// "Welcome, Name" moment shown only after someone signs in with the form
// (never on a restored session or a cold open). It mounts its own small
// layer on <body>, so any screen can call showWelcome() from its login
// handler, then the page underneath animates in as the layer fades.
const HOLD_MS = 1500
const OUT_MS = 700

export function firstNameOf(staff) {
  const s = staff || {}
  const n = s.first_name || (s.display_name || '').trim().split(/\s+/)[0] || ''
  return n
}

export function showWelcome(name) {
  if (typeof document === 'undefined') return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const root = document.documentElement
  document.querySelector('.wcs-welcome')?.remove()

  const el = document.createElement('div')
  el.className = 'wcs-welcome'
  el.setAttribute('role', 'status')
  el.setAttribute('aria-live', 'polite')
  const safe = String(name || '').replace(/[<>&"]/g, '')
  el.innerHTML = `
    <div class="wcs-welcome__half wcs-welcome__half--top"><div class="wcs-welcome__word">Welcome${safe ? ',' : ''}</div></div>
    <div class="wcs-welcome__half wcs-welcome__half--bot"><div class="wcs-welcome__word">${safe || 'Back'}</div></div>
    <div class="wcs-welcome__seam"></div>`
  document.body.appendChild(el)

  const hold = reduce ? 700 : HOLD_MS
  setTimeout(() => {
    el.classList.add('is-out')
    root.classList.add('wcs-entering')
    setTimeout(() => {
      el.remove()
      setTimeout(() => root.classList.remove('wcs-entering'), 700)
    }, reduce ? 150 : OUT_MS)
  }, hold)
}
