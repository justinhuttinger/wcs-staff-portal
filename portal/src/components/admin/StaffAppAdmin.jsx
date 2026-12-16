// Admin > Staff App: settings for the WCS Staff app download page
// (portal.wcstrength.com/app/), who signed up on Android, and the pool of
// Apple redemption codes for personal iPhones.
import React, { useEffect, useState } from 'react'
import { api } from '../../lib/api'

const PAGE_URL = 'https://portal.wcstrength.com/app/'
const GROUP_SCOPE = 'https://www.googleapis.com/auth/admin.directory.group.member'

function Section({ title, children, desc }) {
  return (
    <section className="bg-surface border border-border rounded-xl p-5">
      <h3 className="text-base font-semibold text-text-primary">{title}</h3>
      {desc && <p className="text-sm text-text-muted mt-1">{desc}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Field({ label, hint, value, onChange, placeholder }) {
  return (
    <label className="block mb-3">
      <span className="block text-sm font-medium text-text-primary">{label}</span>
      {hint && <span className="block text-xs text-text-muted mb-1">{hint}</span>}
      <input
        value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-sm text-text-primary"
      />
    </label>
  )
}

const btn = 'px-3 py-2 rounded-lg text-sm font-semibold bg-wcs-red text-white disabled:opacity-50'
const btnQuiet = 'px-2.5 py-1 rounded-md text-xs font-medium border border-border text-text-primary hover:bg-bg disabled:opacity-50'

function name(s) {
  if (!s) return '—'
  return [s.first_name, s.last_name].filter(Boolean).join(' ') || s.email
}

function when(iso) {
  return iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''
}

export default function StaffAppAdmin() {
  const [data, setData] = useState(null)
  const [config, setConfig] = useState(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [codesText, setCodesText] = useState('')
  const [copied, setCopied] = useState(false)

  async function load() {
    try {
      const d = await api('/staff-app/admin')
      setData(d)
      setConfig(d.config)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }
  useEffect(() => { load() }, [])

  async function run(fn, okMsg) {
    setBusy(true); setMsg(''); setError('')
    try {
      const r = await fn()
      setMsg(typeof okMsg === 'function' ? okMsg(r) : okMsg)
      await load()
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }

  const saveConfig = () => run(
    () => api('/staff-app/admin/config', { method: 'PUT', body: JSON.stringify({ config }) }),
    'Settings saved',
  )

  const uploadCodes = () => run(
    () => api('/staff-app/admin/codes', { method: 'POST', body: JSON.stringify({ text: codesText }) }),
    r => { setCodesText(''); return `Found ${r.found} codes, added ${r.added} new` },
  )

  async function readFile(e) {
    const f = e.target.files?.[0]
    if (f) setCodesText(await f.text())
    e.target.value = ''
  }

  const newCode = (staffId) => run(
    () => api(`/staff-app/admin/ios/${staffId}/new-code`, { method: 'POST' }),
    'Old link retired. They get a new one the next time they open the page.',
  )

  const retry = (row) => {
    const email = window.prompt('Google account to add', row.android_google_email || '')
    if (email === null) return
    run(
      () => api(`/staff-app/admin/android/${row.staff_id}/retry`, { method: 'POST', body: JSON.stringify({ google_email: email }) }),
      'Added to the Google Group',
    )
  }

  function copyLink() {
    navigator.clipboard?.writeText(PAGE_URL).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })
  }

  if (!data && !error) return <p className="text-sm text-text-muted">Loading…</p>

  return (
    <div className="space-y-5 max-w-4xl">
      <Section title="Download link" desc="Send this to staff. They sign in with their WCS login and get the right steps for their phone.">
        <div className="flex gap-2 items-center">
          <code className="flex-1 px-3 py-2 rounded-lg bg-bg border border-border text-sm">{PAGE_URL}</code>
          <button type="button" className={btn} onClick={copyLink}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
      </Section>

      {msg && <p className="text-sm text-green-700">{msg}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {config && (
        <Section title="Android (Google Play closed testing)">
          <Field
            label="Opt-in link" placeholder="https://play.google.com/apps/testing/com.westcoaststrength.staff"
            hint="Play Console > Test and release > Closed testing > Testers tab > copy link. Android stays 'opening soon' until this is set."
            value={config.android_optin_url} onChange={v => setConfig({ ...config, android_optin_url: v })}
          />
          <Field
            label="Google Group" placeholder="wcs-staff-android@wcstrength.com"
            hint="The group added under Closed testing > Testers > Google Groups."
            value={config.android_group_email} onChange={v => setConfig({ ...config, android_group_email: v })}
          />
          <Field
            label="Workspace admin to act as" placeholder="justin@wcstrength.com"
            hint="A Google Workspace admin account. The portal adds people to the group on this account's behalf."
            value={config.google_admin_email} onChange={v => setConfig({ ...config, google_admin_email: v })}
          />
          <button type="button" className={btn} disabled={busy} onClick={saveConfig}>Save</button>
          <details className="mt-4 text-sm text-text-muted">
            <summary className="cursor-pointer text-text-primary">One-time Google setup</summary>
            <ol className="list-decimal ml-5 mt-2 space-y-1">
              <li>admin.google.com &gt; Security &gt; Access and data control &gt; API controls &gt; Manage domain-wide delegation: edit the portal's service account and add the scope <code className="text-xs">{GROUP_SCOPE}</code> (keep the existing ones).</li>
              <li>Apps &gt; Google Workspace &gt; Groups for Business &gt; Sharing settings: turn on "Group owners can allow external members".</li>
              <li>In the group's settings, turn on "Allow members outside your organization".</li>
            </ol>
          </details>
        </Section>
      )}

      {data && (
        <Section title={`Android sign-ups (${data.android.filter(r => r.android_google_email).length})`}>
          {data.android.filter(r => r.android_google_email).length === 0 ? (
            <p className="text-sm text-text-muted">Nobody yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-text-muted"><th className="py-1">Staff</th><th>Google account</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {data.android.filter(r => r.android_google_email).map(r => (
                  <tr key={r.staff_id} className="border-t border-border">
                    <td className="py-2">{name(r.staff)}</td>
                    <td>{r.android_google_email}</td>
                    <td>
                      {r.android_added_at
                        ? <span className="text-green-700">Added {when(r.android_added_at)}</span>
                        : <span className="text-red-600" title={r.android_error || ''}>Not added: {r.android_error || 'unknown error'}</span>}
                    </td>
                    <td className="text-right"><button type="button" className={btnQuiet} disabled={busy} onClick={() => retry(r)}>{r.android_added_at ? 'Change' : 'Retry'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      )}

      {data && (
        <Section
          title="iPhone redemption codes"
          desc="For personal iPhones. Work devices get the app from Jamf Now. Each code installs the app once, for one person."
        >
          <p className="text-sm text-text-primary mb-3">
            <b>{data.ios.available}</b> available · <b>{data.ios.assigned.length}</b> given out
            {data.ios.void ? <> · {data.ios.void} retired</> : null}
          </p>
          <p className="text-xs text-text-muted mb-2">
            Apple Business &gt; Apps and Books &gt; WCS Staff &gt; get codes and download them. Upload the file if it's a .csv; if it's an Excel file, open it, copy the codes or links and paste them here.
          </p>
          <textarea
            value={codesText} onChange={e => setCodesText(e.target.value)} rows={4}
            placeholder="Paste Apple's code sheet, redemption links or codes (one per line)"
            className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-sm text-text-primary mb-2"
          />
          <div className="flex gap-2 items-center mb-4">
            <label className={btnQuiet + ' cursor-pointer'}>
              Choose file (.csv or .txt)
              <input type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={readFile} />
            </label>
            <button type="button" className={btn} disabled={busy || !codesText.trim()} onClick={uploadCodes}>Add codes</button>
          </div>
          {data.ios.assigned.length > 0 && (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-text-muted"><th className="py-1">Staff</th><th>Given</th><th></th></tr></thead>
              <tbody>
                {data.ios.assigned.map(c => (
                  <tr key={c.code} className="border-t border-border">
                    <td className="py-2">{name(c.staff)}</td>
                    <td>{when(c.assigned_at)}</td>
                    <td className="text-right">
                      {c.staff?.id && <button type="button" className={btnQuiet} disabled={busy} onClick={() => newCode(c.staff.id)}>Give a new link</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      )}
    </div>
  )
}
