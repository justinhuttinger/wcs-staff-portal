// "Welcome, Name" moment shown only after someone signs in with the form
// (never on a restored session or a cold open). It mounts its own small
// layer on <body>, so any screen can call showWelcome() from its login
// handler, then the page underneath animates in as the layer fades.
const HOLD_MS = 1500
const OUT_MS = 550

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
    <div class="wcs-welcome__inner">
      <img src="/wcs-logo.png" alt="" class="wcs-welcome__logo" />
      <div class="wcs-welcome__kicker">West Coast Strength</div>
      <h1 class="wcs-welcome__title"><span>Welcome${safe ? ',' : ''}</span>${safe ? ` <em>${safe}</em>` : ''}</h1>
      <div class="wcs-welcome__bar"><i></i></div>
    </div>`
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
