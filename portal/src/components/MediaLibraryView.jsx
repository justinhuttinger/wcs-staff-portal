// portal/src/components/MediaLibraryView.jsx
import { useState } from 'react'
import { searchMedia, reindexMedia, downloadMediaFile } from '../lib/api'
import AuthImg from './AuthImg'
import { LOCATION_NAMES } from '../config/locations'
import ToolPage from './shell/ToolPage'
import './drive.css'

const LOCATIONS = [...LOCATION_NAMES, 'Etc.']

function fmtTime(s) {
  if (s == null) return null
  const m = Math.floor(s / 60), sec = Math.floor(s % 60)
  return `${m}:${String(sec).padStart(2, '0')}`
}

export default function MediaLibraryView({ onBack, userRole, embedded = false, tabs, tab, onTab }) {
  const [query, setQuery] = useState('')
  const [location, setLocation] = useState('')
  const [kind, setKind] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [searched, setSearched] = useState(false)
  const [lightbox, setLightbox] = useState(null)
  const [copied, setCopied] = useState(false)
  const [downloading, setDownloading] = useState(false)

  async function copyLink(link) {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* clipboard blocked */ }
  }

  async function download(asset) {
    setDownloading(true)
    try { await downloadMediaFile(asset.drive_file_id, asset.title) }
    catch (e) { alert(e.message) }
    finally { setDownloading(false) }
  }

  async function runSearch(e) {
    e?.preventDefault()
    if (!query.trim()) return
    setLoading(true); setError(null)
    try {
      const { results } = await searchMedia({ query: query.trim(), location: location || undefined, kind: kind || undefined })
      setResults(results || []); setSearched(true)
    } catch (err) { setError(err.message) } finally { setLoading(false) }
  }

  const reindexBtn = userRole === 'admin' && (
    <button type="button" className="tp-btn" onClick={() => reindexMedia().then(() => alert('Reindex started')).catch((e) => alert(e.message))}>Reindex</button>
  )

  return (
    <ToolPage className="drv"
      eyebrow={embedded ? 'Shared Drive › Photos & videos' : 'Shared Drive'}
      title={embedded ? 'Shared Drive' : 'Media Library'}
      actions={reindexBtn || undefined}
      tabs={tabs} tab={tab} onTab={onTab}>
      <form onSubmit={runSearch} className="tp-card drv-media-form">
        <input className="tp-input is-grow" placeholder="Search the media library..."
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="tp-input" value={location} onChange={(e) => setLocation(e.target.value)}>
          <option value="">All locations</option>
          {LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
        <select className="tp-input" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Photos and video</option>
          <option value="image">Photos</option>
          <option value="video">Video</option>
        </select>
        <button className="tp-btn tp-btn--red" disabled={loading}>{loading ? 'Searching...' : 'Search'}</button>
        <p className="drv-media-hint">Search photos and videos by what is in them, like "deadlift" or "front desk".</p>
      </form>

      {error && <div className="text-sm text-wcs-red mb-3">{error}</div>}
      {searched && !loading && !results.length && <div className="tp-card tp-empty">No matches found.</div>}

      <div className="drv-media-grid">
        {results.map((r) => (
          <button key={r.asset_id} type="button" onClick={() => setLightbox(r)} className="tp-card drv-media-it">
            <AuthImg driveFileId={r.drive_file_id} alt={r.title} className="w-full h-full object-cover" />
            {r.kind === 'video' && (
              <span className="drv-media-tag" style={{ bottom: 6, right: 6 }}>
                {r.frame_time_seconds != null ? 'match at ' + fmtTime(r.frame_time_seconds) : 'video'}
              </span>
            )}
            <span className="drv-media-tag" style={{ top: 6, left: 6 }}>{r.location}</span>
          </button>
        ))}
      </div>

      {lightbox && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setLightbox(null)}>
          <div className="bg-surface rounded-2xl border border-border max-w-2xl w-full p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-text-primary truncate">{lightbox.title}</h3>
              <button onClick={() => setLightbox(null)} className="text-tile-sub hover:text-text-primary text-lg leading-none">&times;</button>
            </div>
            <AuthImg driveFileId={lightbox.drive_file_id} alt={lightbox.title} className="w-full max-h-[60vh] object-contain rounded-lg bg-bg" />
            <div className="flex items-center justify-between mt-3 text-xs text-tile-sub gap-2">
              <span className="truncate">{lightbox.location} &middot; {lightbox.folder_path}</span>
              <div className="flex items-center gap-3 shrink-0">
                <button onClick={() => download(lightbox)} disabled={downloading}
                  className="text-text-primary hover:text-wcs-red font-semibold disabled:opacity-50">
                  {downloading ? 'Downloading...' : 'Download'}
                </button>
                <button onClick={() => copyLink(lightbox.web_view_link)}
                  className={(copied ? 'text-green-600' : 'text-text-primary hover:text-wcs-red') + ' font-semibold transition-colors'}>
                  {copied ? 'Copied!' : 'Copy link'}
                </button>
                <a href={lightbox.web_view_link} target="_blank" rel="noreferrer" className="text-wcs-red font-semibold">Open in Drive</a>
              </div>
            </div>
          </div>
        </div>
      )}
    </ToolPage>
  )
}
