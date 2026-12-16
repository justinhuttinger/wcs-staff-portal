import { useEffect, useRef, useState } from 'react'
import { login, getMe, changePassword, resetPassword } from '../../lib/api'

// The WCS sign-in page, for desktop and phone. Same three steps as the classic
// screen (sign in, forced password change, reset link) and the same API calls;
// only the page is new. `mobile` swaps the split layout for a stacked one and
// hands MobileApp the /auth/me payload it expects.

const LAST_EMAIL = 'wcs-last-email'

// The photo side cycles through the WCS core values. Each entry is
// [first line, second line in red]; together they read as the value word for word.
export const LOGIN_VALUES = [
  ['We’re in the business', 'of helping others.'],
  ['Be the best gym;', 'WCS is #1.'],
  ['Grow or die; never be', 'stagnant or complacent.'],
  ['Fail forward & learn', 'from your mistakes.'],
  ['Do your best while', 'maintaining integrity.'],
]
const HOLD_MS = 4600

function ValuesRotator() {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setTimeout(() => setI(n => (n + 1) % LOGIN_VALUES.length), HOLD_MS)
    return () => clearTimeout(t)
  }, [i])
  const [a, b] = LOGIN_VALUES[i]
  const words = (line, red, offset) => line.split(' ').map((w, k) => (
    <span key={k} className="blv-w"><span style={{ animationDelay: `${(offset + k) * 70}ms, ${HOLD_MS - 750 + (offset + k) * 25}ms` }} className={red ? 'is-red' : ''}>{w}</span></span>
  ))
  return (
    <div className="blv">
      <p className="blv-eyebrow">Core value {String(i + 1).padStart(2, '0')}</p>
      <p className="blv-line" key={i} aria-live="polite">
        <span className="blv-row">{words(a, false, 0)}</span>
        <span className="blv-row">{words(b, true, a.split(' ').length)}</span>
      </p>
      <div className="blv-meta" aria-hidden="true">
        <span className="blv-count">{String(i + 1).padStart(2, '0')}<i>/ {String(LOGIN_VALUES.length).padStart(2, '0')}</i></span>
        <span className="blv-bars">
          {LOGIN_VALUES.map((_, k) => (
            <button key={k} type="button" tabIndex={-1} onClick={() => setI(k)} className={k < i ? 'is-done' : k === i ? 'is-on' : ''}>
              <i key={k === i ? 'on' + i : 'off'} style={k === i ? { animationDuration: `${HOLD_MS}ms` } : undefined} />
            </button>
          ))}
        </span>
      </div>
    </div>
  )
}

function Eye({ off }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {off
        ? <path d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
        : <><path d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" /><path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /></>}
    </svg>
  )
}

function Field({ label, aside, children }) {
  return (
    <label className="bl-field">
      <span className="bl-field__top"><span className="bl-field__label">{label}</span>{aside}</span>
      {children}
    </label>
  )
}

function Password({ value, onChange, autoComplete, autoFocus, placeholder }) {
  const [show, setShow] = useState(false)
  const [caps, setCaps] = useState(false)
  const onKey = (e) => setCaps(!!e.getModifierState?.('CapsLock'))
  return (
    <>
      <span className="bl-input bl-input--pw">
        <input
          type={show ? 'text' : 'password'} value={value} onChange={onChange} onKeyUp={onKey} onKeyDown={onKey}
          autoComplete={autoComplete} autoFocus={autoFocus} placeholder={placeholder} required
        />
        <button type="button" className="bl-eye" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
          <Eye off={show} />
        </button>
      </span>
      {caps && <span className="bl-caps">Caps Lock is on</span>}
    </>
  )
}

function Submit({ loading, children }) {
  return (
    <button type="submit" className="bl-submit" disabled={loading}>
      {loading ? <span className="bl-spin" aria-label="Working" /> : <>{children}<span className="bl-arrow" aria-hidden="true">→</span></>}
    </button>
  )
}

// WCS hype video (3.1s-16s of "All Gym Hype Video"): 1080x1350 on desktop,
// 720x1280 on phones. The Medford photo stays
// underneath as the still: the video only loads after the page is up, fades in
// once it is actually playing, and is skipped for reduced motion / Data Saver.
// iOS Low Power Mode blocks autoplay, so play() rejects and the photo stays.
function BrandVideo({ mobile }) {
  const ref = useRef(null)
  const [on, setOn] = useState(false)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const saveData = navigator.connection?.saveData
    if (reduce || saveData) return
    const t = setTimeout(() => setOn(true), 150)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    const v = ref.current
    if (!on || !v) return
    v.muted = true
    const p = v.play()
    if (p?.catch) p.catch(() => {})
  }, [on])
  if (!on) return null
  return (
    <video
      ref={ref}
      className={`bl-brand__video${playing ? ' is-on' : ''}`}
      src={mobile || window.innerWidth < 900 ? '/login-hype.mp4' : '/login-hype-desk.mp4'}
      muted
      loop
      playsInline
      autoPlay
      preload="auto"
      aria-hidden="true"
      onPlaying={() => setPlaying(true)}
    />
  )
}

// The photo is always Medford's red floor, whatever club the device is at.
export default function BrandLogin({ onLogin, mobile = false, signinHead, brandFoot }) {
  const [mode, setMode] = useState('signin') // signin | reset | change
  const [email, setEmail] = useState(() => { try { return localStorage.getItem(LAST_EMAIL) || '' } catch { return '' } })
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [staffData, setStaffData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const pwRef = useRef(null)

  // A returning person has their email filled in; start them on the password.
  useEffect(() => { if (email && mode === 'signin') pwRef.current?.querySelector('input')?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (m) => { setMode(m); setError(''); setNotice('') }

  async function finish(data) {
    if (mobile) onLogin(await getMe())
    else onLogin(data)
  }

  async function handleSignIn(e) {
    e.preventDefault()
    setError(''); setNotice(''); setLoading(true)
    try {
      const data = await login(email.trim(), password)
      try { localStorage.setItem(LAST_EMAIL, email.trim()) } catch { /* private mode */ }
      if (data.must_change_password) { setStaffData(data); go('change') }
      else await finish(data)
    } catch (err) {
      setError(err.message || 'That email and password don’t match.')
    }
    setLoading(false)
  }

  async function handleChange(e) {
    e.preventDefault()
    setError('')
    if (newPassword.length < 8) return setError('Use at least 8 characters.')
    if (newPassword !== confirm) return setError('Those passwords don’t match.')
    setLoading(true)
    try {
      const result = await changePassword(newPassword)
      if (result?.token) await finish({ ...staffData, must_change_password: false })
      else { setPassword(''); go('signin'); setNotice('Password updated. Sign in with your new password.') }
    } catch (err) {
      setError(err.message || 'Couldn’t update your password.')
    }
    setLoading(false)
  }

  async function handleReset(e) {
    e.preventDefault()
    setError(''); setNotice(''); setLoading(true)
    try {
      await resetPassword(email.trim())
      setNotice('If that email has an account, a reset link is on its way.')
    } catch (err) {
      setError(err.message || 'Couldn’t send the link.')
    }
    setLoading(false)
  }

  const heads = {
    signin: signinHead || { eyebrow: 'Staff sign in', title: <>Welcome <em>back</em></> },
    reset: { eyebrow: 'Forgot password', title: <>Reset <em>password</em></> },
    change: { eyebrow: 'First sign in', title: <>New <em>password</em></> },
  }[mode]

  const form = (
    <div className="bl-form">
      <p className="bl-eyebrow">{heads.eyebrow}</p>
      <h1 className="bl-title">{heads.title}</h1>
      {mode === 'reset' && <p className="bl-lede">Enter your work email and we’ll send you a link to choose a new password.</p>}
      {mode === 'change' && <p className="bl-lede">Choose a password only you know. At least 8 characters.</p>}

      {error && <p className="bl-msg bl-msg--err" role="alert">{error}</p>}
      {notice && <p className="bl-msg bl-msg--ok" role="status">{notice}</p>}

      {mode === 'signin' && (
        <form onSubmit={handleSignIn} className="bl-stack">
          <Field label="Email">
            <span className="bl-input"><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" autoFocus={!email} placeholder="you@westcoaststrength.com" required /></span>
          </Field>
          <div ref={pwRef}>
            <Field label="Password" aside={<button type="button" className="bl-link" onClick={() => go('reset')}>Forgot username or password?</button>}>
              <Password value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
            </Field>
          </div>
          <Submit loading={loading}>Sign in</Submit>
        </form>
      )}

      {mode === 'reset' && (
        <form onSubmit={handleReset} className="bl-stack">
          <Field label="Email">
            <span className="bl-input"><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" autoFocus required /></span>
          </Field>
          <Submit loading={loading}>Send reset link</Submit>
          <button type="button" className="bl-back" onClick={() => go('signin')}>← Back to sign in</button>
        </form>
      )}

      {mode === 'change' && (
        <form onSubmit={handleChange} className="bl-stack">
          <Field label="New password">
            <Password value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" autoFocus />
          </Field>
          <Field label="Confirm password">
            <Password value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" />
          </Field>
          <Submit loading={loading}>Save and continue</Submit>
        </form>
      )}

      <p className="bl-help">Trouble signing in? Ask your club manager.</p>
    </div>
  )

  return (
    <div className={`bl${mobile ? ' bl--m' : ''}`}>
      <section className="bl-brand">
        <div className="bl-brand__photo" aria-hidden="true" />
        <BrandVideo mobile={mobile} />
        <div className="bl-brand__top">
          <img src="/wcs-logo.png" alt="West Coast Strength" className="bl-logo" />
        </div>
        {brandFoot && <div className="bl-brand__foot">{brandFoot}</div>}
      </section>
      <main className="bl-main">{form}</main>
    </div>
  )
}
