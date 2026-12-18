import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'

// How many WCS ABCs are on the newest release. Each WCS ABC (0.0.30 and
// later) checks in on startup and every 15 minutes (POST /launcher/abc-heartbeat).
// "Newest" is the version on the update feed; if the feed can't be read, the
// highest version any PC reported.

const STALE_MS = 2 * 24 * 60 * 60 * 1000

function cmpVersion(a, b) {
  const pa = String(a || '0').split('.').map(Number)
  const pb = String(b || '0').split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0)
  return 0
}

function timeAgo(iso) {
  if (!iso) return '—'
  const mins = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 2) return 'just now'
  if (mins < 60) return `${Math.round(mins)}m ago`
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`
  return `${Math.round(mins / 1440)}d ago`
}

export default function WcsAbcInstalls() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [showOld, setShowOld] = useState(false)

  function load() {
    setError('')
    api('/launcher/abc-installs').then(setData).catch(e => setError(e.message || 'Failed to load'))
  }
  useEffect(() => { load() }, [])

  const view = useMemo(() => {
    if (!data) return null
    const all = data.installs || []
    const active = all.filter(i => Date.now() - new Date(i.last_seen_at).getTime() < STALE_MS)
    const newest = data.latest_version
      || all.map(i => i.app_version).filter(Boolean).sort(cmpVersion).pop() || null
    const onNewest = active.filter(i => newest && cmpVersion(i.app_version, newest) >= 0).length
    const byVersion = {}
    for (const i of active) byVersion[i.app_version || '?'] = (byVersion[i.app_version || '?'] || 0) + 1
    const versions = Object.entries(byVersion).sort((a, b) => cmpVersion(b[0], a[0]))
    const rows = (showOld ? all : active).slice().sort((a, b) =>
      cmpVersion(a.app_version, b.app_version) || String(a.location || '').localeCompare(String(b.location || '')))
    return { active, newest, onNewest, versions, rows, staleCount: all.length - active.length, fromFeed: !!data.latest_version }
  }, [data, showOld])

  async function remove(row) {
    if (!confirm(`Remove ${row.hostname || 'this PC'} from the list? It comes back if it checks in again.`)) return
    try {
      await api(`/launcher/abc-installs/${encodeURIComponent(row.install_id)}`, { method: 'DELETE' })
      load()
    } catch (e) { setError(e.message || 'Remove failed') }
  }

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="bg-surface border border-border rounded-xl p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-text-primary font-semibold">WCS ABC versions</p>
            <p className="text-xs text-text-muted leading-relaxed mt-1">
              Every WCS ABC from 0.0.30 on checks in when it opens and every 15 minutes. Older versions don't check in, so they aren't counted here.
            </p>
          </div>
          <button onClick={load} className="px-3 py-1.5 rounded-lg border border-border bg-bg text-xs font-semibold text-text-muted hover:text-text-primary">Refresh</button>
        </div>

        {error && <p className="text-sm text-wcs-red mt-3">{error}</p>}
        {!view && !error && <p className="loading-card mx-auto block my-6">Loading...</p>}

        {view && (
          <>
            <div className="mt-4 flex items-end gap-6 flex-wrap">
              <div>
                <p className="text-xs uppercase tracking-wide text-text-muted mb-1">On the newest version{view.newest ? ` (${view.newest})` : ''}</p>
                <p className="text-3xl font-bold text-text-primary">
                  {view.onNewest} <span className="text-base font-normal text-text-muted">of {view.active.length}</span>
                </p>
              </div>
              <div className="flex gap-2 flex-wrap">
                {view.versions.map(([v, n]) => (
                  <span key={v} className={`text-xs font-semibold px-2 py-1 rounded-md border ${view.newest && cmpVersion(v, view.newest) >= 0 ? 'border-green-300 bg-green-50 text-green-700' : 'border-border bg-bg text-text-muted'}`}>
                    {v}: {n}
                  </span>
                ))}
              </div>
            </div>
            {!view.fromFeed && view.newest && (
              <p className="text-xs text-text-muted mt-2">Couldn't read the update feed, so "newest" is the highest version a PC reported.</p>
            )}

            {view.rows.length > 0 && (
              <div className="mt-4 border border-border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wider text-text-muted border-b border-border bg-bg/50">
                      <th className="py-2 px-3">Club</th>
                      <th className="py-2 px-2">PC</th>
                      <th className="py-2 px-2">Version</th>
                      <th className="py-2 px-2">Last check-in</th>
                      <th className="py-2 px-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {view.rows.map(r => {
                      const current = view.newest && cmpVersion(r.app_version, view.newest) >= 0
                      return (
                        <tr key={r.install_id} className="border-b border-border last:border-0">
                          <td className="py-2 px-3 text-text-primary">{r.location || '—'}</td>
                          <td className="py-2 px-2 text-text-muted font-mono text-xs">{r.hostname || '—'}</td>
                          <td className={`py-2 px-2 font-mono text-xs font-semibold ${current ? 'text-green-700' : 'text-wcs-red'}`}>{r.app_version || '?'}</td>
                          <td className="py-2 px-2 text-text-muted text-xs">{timeAgo(r.last_seen_at)}</td>
                          <td className="py-2 px-2 text-right">
                            <button onClick={() => remove(r)} className="text-xs text-text-muted hover:text-wcs-red">Remove</button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {view.staleCount > 0 && (
              <button onClick={() => setShowOld(s => !s)} className="mt-3 text-xs font-semibold text-text-muted hover:text-text-primary">
                {showOld ? 'Hide' : 'Show'} {view.staleCount} PC{view.staleCount === 1 ? '' : 's'} not seen in 2 days
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
