// portal.wcstrength.com/app/ — one link to get the WCS Staff app.
//
// Staff sign in with their portal login, then see the path for their phone:
// - Android: give the Google account in their Play Store; the server adds it
//   to the closed-testing Google Group, then they tap the opt-in link.
// - iPhone: work (Jamf) devices get it on their own; a personal iPhone gets
//   its own one-time App Store redemption link.
// - Computer: a QR code of this page to scan with their phone.
import React, { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { api, getMe, getToken, logout, onAuthExpired } from '../lib/api'
import LoginScreen from '../mobile/components/LoginScreen'
import WcsLoadingMark from '../components/WcsLoadingMark'

export function detectPlatform(userAgent, maxTouchPoints = 0) {
  const ua = String(userAgent || '')
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios'
  // iPadOS asks for desktop sites and says it is a Mac.
  if (/macintosh/i.test(ua) && maxTouchPoints > 1) return 'ios'
  return 'desktop'
}

function Card({ children }) {
  return <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">{children}</div>
}

function Button({ href, onClick, disabled, children, secondary }) {
  const cls = `block w-full text-center py-3.5 rounded-xl font-semibold transition-opacity ${
    secondary ? 'bg-bg border border-border text-text-primary' : 'bg-wcs-red text-white'
  } ${disabled ? 'opacity-50 pointer-events-none' : ''}`
  if (href) return <a href={href} className={cls} target="_blank" rel="noopener noreferrer">{children}</a>
  return <button type="button" onClick={onClick} disabled={disabled} className={cls}>{children}</button>
}

function Step({ n, children }) {
  return (
    <li className="flex gap-3 text-sm text-text-primary">
      <span className="shrink-0 w-6 h-6 rounded-full bg-wcs-red text-white text-xs font-bold flex items-center justify-center">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  )
}

function ErrorText({ children }) {
  if (!children) return null
  return <p className="text-sm text-red-600 mt-3">{children}</p>
}

function AndroidPath({ status, onChange }) {
  const [email, setEmail] = useState(status.android.google_email || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(status.android.added)

  if (!status.android.ready) {
    return <Card><p className="text-text-primary font-semibold mb-1">Android downloads open soon</p><p className="text-sm text-text-muted">Check back in a day or two.</p></Card>
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await api('/staff-app/android', { method: 'POST', body: JSON.stringify({ google_email: email }) })
      setDone(true)
      onChange()
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  if (done) {
    return (
      <Card>
        <p className="text-text-primary font-semibold mb-4">You're in. Two taps left:</p>
        <ol className="space-y-3 mb-5">
          <Step n={1}>Tap <b>Get the app</b>, then <b>Accept invite</b>.</Step>
          <Step n={2}>Tap <b>Download it on Google Play</b> and install <b>WCS Staff</b>.</Step>
        </ol>
        <Button href={status.android.optin_url}>Get the app</Button>
        <p className="text-xs text-text-muted mt-4">
          Signed up as {email || status.android.google_email}. If Google Play says the app isn't available, wait a few minutes and try again, and check you're signed into that account in the Play Store.
        </p>
        <button type="button" className="text-xs text-text-muted underline mt-2" onClick={() => setDone(false)}>Use a different Google account</button>
      </Card>
    )
  }

  return (
    <Card>
      <form onSubmit={submit}>
        <label className="block text-text-primary font-semibold mb-1" htmlFor="gmail">Your Google Play account</label>
        <p className="text-sm text-text-muted mb-3">
          Open the <b>Play Store</b>, tap your <b>profile picture</b> (top right) and type the email shown there. It's usually a Gmail address.
        </p>
        <input
          id="gmail" type="email" inputMode="email" autoComplete="email" required
          value={email} onChange={e => setEmail(e.target.value)} placeholder="name@gmail.com"
          className="w-full px-4 py-3 rounded-xl border border-border bg-bg text-text-primary mb-4"
        />
        <Button onClick={submit} disabled={busy || !email}>{busy ? 'Signing you up…' : 'Continue'}</Button>
        <ErrorText>{error}</ErrorText>
      </form>
    </Card>
  )
}

function IosPath({ status }) {
  const [url, setUrl] = useState(status.ios.code_url)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function getLink() {
    setError('')
    setBusy(true)
    try {
      const data = await api('/staff-app/ios/code', { method: 'POST' })
      setUrl(data.url)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-text-primary font-semibold mb-1">Work iPhone or iPad</p>
        <p className="text-sm text-text-muted">
          Nothing to do: <b>WCS Staff</b> installs on its own. Look for it on the home screen. If it isn't there yet, ask your manager.
        </p>
      </Card>
      <Card>
        <p className="text-text-primary font-semibold mb-1">Your own iPhone</p>
        {url ? (
          <>
            <p className="text-sm text-text-muted mb-4">This link is just for you and works once. Tap it on <b>this iPhone</b>, then tap <b>Redeem</b> in the App Store.</p>
            <Button href={url}>Install WCS Staff</Button>
          </>
        ) : status.ios.codes_available ? (
          <>
            <p className="text-sm text-text-muted mb-4">Get a private App Store link for your iPhone.</p>
            <Button onClick={getLink} disabled={busy}>{busy ? 'Getting your link…' : 'Get my download link'}</Button>
          </>
        ) : (
          <p className="text-sm text-text-muted">iPhone downloads open soon. Check back in a few days.</p>
        )}
        <ErrorText>{error}</ErrorText>
      </Card>
    </div>
  )
}

function DesktopPath() {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    QRCode.toString(window.location.origin + '/app/', { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })
      .then(setSvg).catch(() => {})
  }, [])
  return (
    <Card>
      <p className="text-text-primary font-semibold mb-1">Open this page on your phone</p>
      <p className="text-sm text-text-muted mb-4">Scan the code with your phone's camera, or go to <b>{window.location.host}/app/</b>.</p>
      {svg && <div className="w-48 h-48 mx-auto" dangerouslySetInnerHTML={{ __html: svg }} />}
    </Card>
  )
}

export default function AppDownload() {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const detected = detectPlatform(navigator.userAgent, navigator.maxTouchPoints || 0)
  const [platform, setPlatform] = useState(detected)

  async function loadStatus() {
    try {
      setStatus(await api('/staff-app/me'))
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    (async () => {
      if (getToken()) {
        try { setUser(await getMe()) } catch {}
      }
      setLoading(false)
    })()
    return onAuthExpired(() => { setUser(null); setStatus(null) })
  }, [])

  useEffect(() => { if (user) loadStatus() }, [user])

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><WcsLoadingMark size={64} className="text-wcs-red" /></div>
  }

  if (!user) {
    return (
      <div>
        <div className="pt-10 px-6 text-center">
          <h1 className="text-2xl font-extrabold text-text-primary">Get the WCS Staff app</h1>
          <p className="text-sm text-text-muted mt-1">Sign in with your WCS portal login to continue.</p>
        </div>
        <LoginScreen onLogin={setUser} />
      </div>
    )
  }

  return (
    <div className="min-h-screen px-5 py-8 max-w-md mx-auto">
      <img src="/wcs-logo.png" alt="West Coast Strength" className="w-16 h-16 mx-auto mb-4" />
      <h1 className="text-2xl font-extrabold text-text-primary text-center">Get the WCS Staff app</h1>
      <p className="text-sm text-text-muted text-center mt-1 mb-6">
        Hi {user?.staff?.first_name || 'there'}, choose your phone.
      </p>

      <div className="grid grid-cols-2 gap-2 mb-5 p-1 bg-surface border border-border rounded-xl">
        {[['ios', 'iPhone'], ['android', 'Android']].map(([key, label]) => (
          <button
            key={key} type="button" onClick={() => setPlatform(key)}
            className={`py-2.5 rounded-lg text-sm font-semibold ${platform === key ? 'bg-wcs-red text-white' : 'text-text-muted'}`}
          >{label}</button>
        ))}
      </div>

      {error && <Card><p className="text-sm text-red-600">{error}</p><div className="mt-3"><Button onClick={loadStatus} secondary>Try again</Button></div></Card>}
      {!error && !status && <div className="flex justify-center py-10"><WcsLoadingMark size={48} className="text-wcs-red" /></div>}
      {status && platform === 'android' && <AndroidPath status={status} onChange={loadStatus} />}
      {status && platform === 'ios' && <IosPath status={status} />}
      {status && platform === 'desktop' && <DesktopPath />}
      {status && detected === 'desktop' && platform !== 'desktop' && (
        <p className="text-xs text-text-muted text-center mt-4">
          You're on a computer. <button type="button" className="underline" onClick={() => setPlatform('desktop')}>Show a QR code</button> to open this page on your phone.
        </p>
      )}

      <p className="text-xs text-text-muted text-center mt-8">
        After installing, sign in to the app with the same WCS login.{' '}
        <button type="button" className="underline" onClick={() => { logout(); setUser(null); setStatus(null) }}>Sign out</button>
      </p>
    </div>
  )
}
