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
import BrandLogin from '../components/login/BrandLogin'
import WcsLoadingMark from '../components/WcsLoadingMark'

export function detectPlatform(userAgent, maxTouchPoints = 0) {
  const ua = String(userAgent || '')
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios'
  // iPadOS asks for desktop sites and says it is a Mac.
  if (/macintosh/i.test(ua) && maxTouchPoints > 1) return 'ios'
  return 'desktop'
}

// Styled like the WCS sign-in page (BrandLogin): Medford photo band, off-white
// sheet, near-black ink, one red, Prohibition headings. Classes in index.css
// under "Staff app download page".
function Card({ children, eyebrow, title }) {
  return (
    <section className="ad-card">
      {eyebrow && <p className="bl-eyebrow">{eyebrow}</p>}
      {title && <h2 className="ad-card__title">{title}</h2>}
      {children}
    </section>
  )
}

function Button({ href, onClick, disabled, children, secondary }) {
  const cls = secondary ? 'ad-btn ad-btn--ghost' : 'bl-submit ad-btn'
  const inner = <>{children}{!secondary && <span className="bl-arrow" aria-hidden="true">→</span>}</>
  if (href) return <a href={href} className={cls} target="_blank" rel="noopener noreferrer">{inner}</a>
  return <button type="button" onClick={onClick} disabled={disabled} className={cls}>{inner}</button>
}

function Step({ n, children }) {
  return (
    <li className="ad-step">
      <span className="ad-step__n">{String(n).padStart(2, '0')}</span>
      <span>{children}</span>
    </li>
  )
}

function ErrorText({ children }) {
  if (!children) return null
  return <p className="bl-msg bl-msg--err ad-err" role="alert">{children}</p>
}

function BrandFoot({ name }) {
  return (
    <div>
      <p className="bl-eyebrow ad-brand__eyebrow">WCS Staff app</p>
      <p className="bl-brand__title ad-brand__title">{name ? <>Hey <em>{name}</em></> : <>Get the <em>app</em></>}</p>
      <p className="bl-brand__sub">The staff portal on your phone. Sign in once and you stay signed in.</p>
    </div>
  )
}

function AndroidPath({ status, onChange }) {
  const [email, setEmail] = useState(status.android.google_email || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(status.android.added)

  if (!status.android.ready) {
    return <Card eyebrow="Android" title={<>Opening <em>soon</em></>}><p className="ad-text">Android downloads open soon. Check back in a day or two.</p></Card>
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
      <Card eyebrow="Android" title={<>You're <em>in</em></>}>
        <p className="ad-text">Two taps left:</p>
        <ol className="ad-steps">
          <Step n={1}>Tap <b>Get the app</b>, then <b>Accept invite</b>.</Step>
          <Step n={2}>Tap <b>Download it on Google Play</b> and install <b>WCS Staff</b>.</Step>
        </ol>
        <Button href={status.android.optin_url}>Get the app</Button>
        <p className="ad-note">
          Signed up as {email || status.android.google_email}. If Google Play says the app isn't available, wait a few minutes and try again, and check you're signed into that account in the Play Store.
        </p>
        <button type="button" className="bl-link ad-small" onClick={() => setDone(false)}>Use a different Google account</button>
      </Card>
    )
  }

  return (
    <Card eyebrow="Android" title={<>Your Google <em>Play</em> account</>}>
      <form onSubmit={submit} className="bl-stack">
        <p className="ad-text">
          Open the <b>Play Store</b>, tap your <b>profile picture</b> (top right) and type the email shown there. It's usually a Gmail address.
        </p>
        <label className="bl-field">
          <span className="bl-field__top"><span className="bl-field__label">Google account email</span></span>
          <span className="bl-input">
            <input
              id="gmail" type="email" inputMode="email" autoComplete="email" required
              value={email} onChange={e => setEmail(e.target.value)} placeholder="name@gmail.com"
            />
          </span>
        </label>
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
    <div className="ad-list">
      <Card eyebrow="iPhone" title={<>Work <em>iPhone</em></>}>
        <p className="ad-text">
          Nothing to do: <b>WCS Staff</b> installs on its own. Look for it on the home screen. If it isn't there yet, ask your manager.
        </p>
      </Card>
      <Card eyebrow="iPhone" title={<>Your own <em>iPhone</em></>}>
        {url ? (
          <>
            <p className="ad-text">This link is just for you and works once. Tap it on <b>this iPhone</b>, then tap <b>Redeem</b> in the App Store.</p>
            <Button href={url}>Install WCS Staff</Button>
          </>
        ) : status.ios.codes_available ? (
          <>
            <p className="ad-text">Get a private App Store link for your iPhone.</p>
            <Button onClick={getLink} disabled={busy}>{busy ? 'Getting your link…' : 'Get my download link'}</Button>
          </>
        ) : (
          <p className="ad-text">iPhone downloads open soon. Check back in a few days.</p>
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
    <Card eyebrow="On a computer" title={<>Open it on your <em>phone</em></>}>
      <p className="ad-text">Scan the code with your phone's camera, or go to <b>{window.location.host}/app/</b>.</p>
      {svg && <div className="ad-qr" dangerouslySetInnerHTML={{ __html: svg }} />}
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
    return <div className="ad-loading"><WcsLoadingMark size={64} className="text-wcs-red" /></div>
  }

  if (!user) {
    return (
      <BrandLogin
        onLogin={setUser}
        mobile={detected !== 'desktop'}
        signinHead={{ eyebrow: 'Get the WCS Staff app', title: <>Sign <em>in</em></> }}
        brandFoot={<BrandFoot />}
      />
    )
  }

  const first = user?.staff?.first_name

  return (
    <div className={`bl ad${detected !== 'desktop' ? ' bl--m' : ''}`}>
      <section className="bl-brand">
        <div className="bl-brand__photo" aria-hidden="true" />
        <div className="bl-brand__top">
          <img src="/wcs-logo.png" alt="West Coast Strength" className="bl-logo" />
        </div>
        <div className="bl-brand__foot"><BrandFoot name={first} /></div>
      </section>

      <main className="bl-main">
        <div className="bl-form ad-form">
          <p className="bl-eyebrow">Choose your phone</p>
          <div className="ad-tabs" role="tablist">
            {[['ios', 'iPhone'], ['android', 'Android']].map(([key, label]) => (
              <button
                key={key} type="button" role="tab" aria-selected={platform === key} onClick={() => setPlatform(key)}
                className={`ad-tab${platform === key ? ' is-on' : ''}`}
              >{label}</button>
            ))}
          </div>

          {error && <Card><ErrorText>{error}</ErrorText><Button onClick={loadStatus} secondary>Try again</Button></Card>}
          {!error && !status && <div className="ad-wait"><WcsLoadingMark size={48} className="text-wcs-red" /></div>}
          {status && platform === 'android' && <AndroidPath status={status} onChange={loadStatus} />}
          {status && platform === 'ios' && <IosPath status={status} />}
          {status && platform === 'desktop' && <DesktopPath />}
          {status && detected === 'desktop' && platform !== 'desktop' && (
            <p className="ad-note ad-center">
              You're on a computer. <button type="button" className="bl-link" onClick={() => setPlatform('desktop')}>Show a QR code</button> to open this page on your phone.
            </p>
          )}

          <p className="bl-help">
            After installing, sign in to the app with the same WCS login.{' '}
            <button type="button" className="bl-link" onClick={() => { logout(); setUser(null); setStatus(null) }}>Sign out</button>
          </p>
        </div>
      </main>
    </div>
  )
}
