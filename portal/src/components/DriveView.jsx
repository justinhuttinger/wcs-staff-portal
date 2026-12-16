import { useState, useEffect, useCallback, useMemo } from 'react'
import { getDriveFolders, listDriveContents, searchDrive, fetchDriveFileBlob } from '../lib/api'
import ToolPage from './shell/ToolPage'
import './drive.css'

const FOLDER_MIME = 'application/vnd.google-apps.folder'

const FOLDER_PATH = 'M19.5 21a3 3 0 0 0 3-3v-7.5A3 3 0 0 0 19.5 7.5h-7.875a1.125 1.125 0 0 1-.9-.45l-1.05-1.4a3 3 0 0 0-2.4-1.2H4.5a3 3 0 0 0-3 3v10.5a3 3 0 0 0 3 3h15Z'

function FolderGlyph() {
  return <svg viewBox="0 0 24 24" fill="currentColor"><path d={FOLDER_PATH} /></svg>
}

// Short coloured type label (PNG / PDF / MP4 / DOC ...) for the file-type badge.
function fileType(file) {
  const m = file?.mimeType || ''
  if (m === FOLDER_MIME) return null
  if (m === 'application/vnd.google-apps.document') return { label: 'DOC', color: '#1A73E8' }
  if (m === 'application/vnd.google-apps.spreadsheet') return { label: 'SHEET', color: '#0F9D58' }
  if (m === 'application/vnd.google-apps.presentation') return { label: 'SLIDE', color: '#F4B400' }
  if (m === 'application/vnd.google-apps.drawing') return { label: 'DRAW', color: '#DB4437' }
  if (m === 'application/vnd.google-apps.form') return { label: 'FORM', color: '#673AB7' }
  const ext = (/\.([a-z0-9]{1,5})$/i.exec(file?.name || '')?.[1] || '').toUpperCase()
  if (m === 'application/pdf') return { label: 'PDF', color: '#DB4437' }
  if (m.startsWith('image/')) return { label: ext || m.slice(6, 10).toUpperCase() || 'IMG', color: '#9c27b0' }
  if (m.startsWith('video/')) return { label: ext || 'VID', color: '#111111' }
  if (m.startsWith('audio/')) return { label: ext || 'AUD', color: '#0891b2' }
  if (/word/.test(m)) return { label: ext || 'DOC', color: '#2563eb' }
  if (/sheet|excel|csv/.test(m)) return { label: ext || 'XLS', color: '#16a34a' }
  if (/presentation|powerpoint/.test(m)) return { label: ext || 'PPT', color: '#ea580c' }
  return { label: ext || 'FILE', color: '#5f6368' }
}

function FileBadge({ file }) {
  const t = fileType(file)
  if (!t) return <div className="drv-badge drv-badge--folder"><FolderGlyph /></div>
  return <div className="drv-badge" style={{ backgroundColor: t.color, fontSize: t.label.length > 4 ? 7 : t.label.length > 3 ? 8 : undefined, letterSpacing: t.label.length > 3 ? 0 : undefined }}>{t.label}</div>
}

function fmtSize(bytes) {
  if (!bytes) return ''
  const n = parseInt(bytes, 10)
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB'
  return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB'
}

function fmtDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d)) return ''
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// Native Google "Make a copy" URL — opens Google's copy dialog in the user's
// signed-in Google account, so the copy lands in their own Drive. Only works
// for Google Workspace files (Docs/Sheets/Slides/Drawings).
function getCopyUrl(file) {
  if (!file) return null
  const m = file.mimeType || ''
  if (m === 'application/vnd.google-apps.document') return `https://docs.google.com/document/d/${file.id}/copy`
  if (m === 'application/vnd.google-apps.spreadsheet') return `https://docs.google.com/spreadsheets/d/${file.id}/copy`
  if (m === 'application/vnd.google-apps.presentation') return `https://docs.google.com/presentation/d/${file.id}/copy`
  if (m === 'application/vnd.google-apps.drawing') return `https://docs.google.com/drawings/d/${file.id}/copy`
  return null
}

// Inline edit embed for Google Sheets shared "Anyone with the link → Editor".
// The backend sets anyoneCanEdit by reading the file's Drive permissions, so
// editability is controlled entirely from Google Drive's share dialog.
// rm=minimal trims Google's menu chrome but keeps the toolbar + cell editing.
function getEditUrl(file) {
  if (!file?.anyoneCanEdit) return null
  if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    return `https://docs.google.com/spreadsheets/d/${file.id}/edit?rm=minimal&widget=true`
  }
  return null
}

function EditableBadge() {
  return (
    <span className="tp-chip tp-chip--green shrink-0">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-2.5 h-2.5">
        <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Z" />
      </svg>
      Editable
    </span>
  )
}

// Download URL: Google Workspace files export to PDF; binary files use direct download
function getDownloadUrl(file) {
  if (!file) return null
  const m = file.mimeType || ''
  if (m === 'application/vnd.google-apps.document') {
    return `https://docs.google.com/document/d/${file.id}/export?format=pdf`
  }
  if (m === 'application/vnd.google-apps.spreadsheet') {
    return `https://docs.google.com/spreadsheets/d/${file.id}/export?format=pdf`
  }
  if (m === 'application/vnd.google-apps.presentation') {
    return `https://docs.google.com/presentation/d/${file.id}/export?format=pdf`
  }
  if (m === 'application/vnd.google-apps.drawing') {
    return `https://docs.google.com/drawings/d/${file.id}/export/pdf`
  }
  if (m.startsWith('application/vnd.google-apps')) {
    return null // unknown Google type — no download
  }
  return file.webContentLink || `https://drive.google.com/uc?id=${file.id}&export=download`
}

// Eyebrow breadcrumb: "Shared Drive › Marketing › Holiday 2026". Every
// segment except the last is clickable; onHome returns to the drive list.
function Crumbs({ onHome, path = [], onNavigate, tail }) {
  const segs = path.map((p, i) => ({ ...p, i }))
  return (
    <div className="drv-crumbs">
      {segs.length === 0 && !tail ? <b>Shared Drive</b> : <button type="button" onClick={onHome}>Shared Drive</button>}
      {segs.map(seg => {
        const last = seg.i === segs.length - 1 && !tail
        return (
          <span key={seg.id} className="drv-crumbs">
            <span className="drv-crumbs__sep">›</span>
            {last ? <b>{seg.name}</b> : <button type="button" onClick={() => onNavigate(seg.i)}>{seg.name}</button>}
          </span>
        )
      })}
      {tail && <><span className="drv-crumbs__sep">›</span><b>{tail}</b></>}
    </div>
  )
}

// Left folder column: the shared drives, with the open drive's current path
// nested (indented) underneath it and the current folder highlighted.
function FolderTree({ roots, activeRootId, path, onPickRoot, onNavigate }) {
  return (
    <nav className="tp-card drv-tree" aria-label="Folders">
      <div className="tp-lab">Folders</div>
      {roots.map(r => {
        const active = r.id === activeRootId
        return (
          <div key={r.id}>
            <button type="button" title={r.name}
              className={`drv-tree__it${active && path.length === 1 ? ' is-on' : ''}`}
              onClick={() => active ? onNavigate(0) : onPickRoot(r)}>
              <FolderGlyph /><span>{r.name}</span>
            </button>
            {active && path.slice(1).map((seg, i) => (
              <button key={seg.id} type="button" title={seg.name}
                className={`drv-tree__it${i + 1 === path.length - 1 ? ' is-on' : ''}`}
                style={{ paddingLeft: 8 + (i + 1) * 14 }}
                onClick={() => onNavigate(i + 1)}>
                <FolderGlyph /><span>{seg.name}</span>
              </button>
            ))}
          </div>
        )
      })}
    </nav>
  )
}

export default function DriveView({ onBack, tabs, tab, onTab }) {
  const [folders, setFolders] = useState([])
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    getDriveFolders()
      .then(res => setFolders(res.folders || []))
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  if (selected) {
    return (
      <DriveBrowser key={selected.id} root={selected} roots={folders}
        onPickRoot={setSelected} onBack={() => setSelected(null)}
        tabs={tabs} tab={tab} onTab={onTab} />
    )
  }

  return (
    <ToolPage className="drv" eyebrow={<Crumbs />} title="Shared Drive"
      tabs={tabs} tab={tab} onTab={onTab}>
      {loading ? (
        <p className="loading-card mx-auto block my-6">Loading...</p>
      ) : error ? (
        <div className="tp-card drv-err">{error}</div>
      ) : folders.length === 0 ? (
        <div className="tp-card tp-empty">
          <p className="font-semibold" style={{ color: 'var(--color-text-primary)' }}>No drive folders available</p>
          <p className="text-xs mt-1">Ask your admin to add some</p>
        </div>
      ) : (
        <div className="tp-card overflow-hidden">
          <table className="tp-table drv-table">
            <thead><tr><th>Name</th><th>Description</th></tr></thead>
            <tbody>
              {folders.map(folder => (
                <tr key={folder.id} className="is-click" onClick={() => setSelected(folder)}>
                  <td><div className="drv-name"><FileBadge file={{ mimeType: FOLDER_MIME }} /><b>{folder.name}</b></div></td>
                  <td className="m">{folder.description || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ToolPage>
  )
}

// ---------------------------------------------------------------------------
// In-portal Drive browser
// ---------------------------------------------------------------------------

function DriveBrowser({ root, roots, onPickRoot, onBack, tabs, tab, onTab }) {
  const [path, setPath] = useState([{ id: root.folder_id, name: root.name }])
  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [previewFile, setPreviewFile] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [viewMode, setViewMode] = useState(() => {
    try { return localStorage.getItem('wcs_drive_view') || 'list' } catch { return 'list' }
  })
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('name')      // name | modified | size
  const [sortDir, setSortDir] = useState('asc')      // asc | desc
  const [dateFilter, setDateFilter] = useState('all') // all | 7d | 30d | 90d
  const [searchResults, setSearchResults] = useState(null) // null when not searching
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState('')

  function changeViewMode(mode) {
    setViewMode(mode)
    try { localStorage.setItem('wcs_drive_view', mode) } catch {}
  }

  const currentFolderId = path[path.length - 1].id

  // Reset search/filter on folder change
  useEffect(() => { setSearch(''); setDateFilter('all'); setSearchResults(null); setSearchError('') }, [currentFolderId])

  // Debounced recursive search across the root
  useEffect(() => {
    const q = search.trim()
    if (q.length < 2) {
      setSearchResults(null)
      setSearchLoading(false)
      setSearchError('')
      return
    }
    setSearchLoading(true)
    setSearchError('')
    const timer = setTimeout(async () => {
      try {
        const res = await searchDrive(root.folder_id, q)
        setSearchResults(res.files || [])
      } catch (err) {
        setSearchError(err.message)
        setSearchResults([])
      } finally {
        setSearchLoading(false)
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [search, root.folder_id])

  const isSearching = search.trim().length >= 2

  const visibleFiles = useMemo(() => {
    // When searching across the whole root, use server results (empty until they arrive)
    let out = isSearching ? (searchResults || []) : files
    // Date filter (folders always shown so user can navigate, except in search results)
    if (dateFilter !== 'all') {
      const days = dateFilter === '7d' ? 7 : dateFilter === '30d' ? 30 : 90
      const cutoff = Date.now() - days * 86400000
      out = out.filter(f => {
        if (!isSearching && f.mimeType === FOLDER_MIME) return true
        const t = f.modifiedTime ? new Date(f.modifiedTime).getTime() : 0
        return t >= cutoff
      })
    }
    // Sort: folders first, then files; within each group, by selected sort
    const cmp = (a, b) => {
      const aFolder = a.mimeType === FOLDER_MIME
      const bFolder = b.mimeType === FOLDER_MIME
      if (aFolder !== bFolder) return aFolder ? -1 : 1
      let r = 0
      if (sortBy === 'name') r = (a.name || '').localeCompare(b.name || '')
      else if (sortBy === 'modified') r = new Date(a.modifiedTime || 0) - new Date(b.modifiedTime || 0)
      else if (sortBy === 'size') r = (parseInt(a.size, 10) || 0) - (parseInt(b.size, 10) || 0)
      return sortDir === 'asc' ? r : -r
    }
    return [...out].sort(cmp)
  }, [files, searchResults, isSearching, sortBy, sortDir, dateFilter])

  // "Recent": the four most recently modified files in this folder. Only shown
  // when the folder has more files than that, so it never just repeats the list.
  const recentFiles = useMemo(() => {
    const onlyFiles = files.filter(f => f.mimeType !== FOLDER_MIME && f.modifiedTime)
    if (onlyFiles.length <= 4) return []
    return [...onlyFiles].sort((a, b) => new Date(b.modifiedTime) - new Date(a.modifiedTime)).slice(0, 4)
  }, [files])

  function toggleSort(column) {
    if (sortBy === column) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortBy(column); setSortDir(column === 'name' ? 'asc' : 'desc') }
  }

  const load = useCallback((folderId, { refresh = false } = {}) => {
    setLoading(true)
    setError('')
    listDriveContents(folderId, { refresh })
      .then(res => setFiles(res.files || []))
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load(currentFolderId) }, [currentFolderId, load])

  function openItem(file) {
    if (file.mimeType === FOLDER_MIME) {
      setPath(p => [...p, { id: file.id, name: file.name }])
    } else {
      setPreviewFile(file)
    }
  }

  function navigateTo(idx) {
    setPreviewFile(null)
    setPath(p => p.slice(0, idx + 1))
  }

  // Prev/Next inside the preview walks the current on-screen list (folder
  // contents OR search results), skipping folders so we only step through
  // previewable files.
  const previewableSiblings = useMemo(
    () => visibleFiles.filter(f => f.mimeType !== FOLDER_MIME),
    [visibleFiles],
  )
  const previewIndex = previewFile
    ? previewableSiblings.findIndex(f => f.id === previewFile.id)
    : -1
  const hasPrev = previewIndex > 0
  const hasNext = previewIndex >= 0 && previewIndex < previewableSiblings.length - 1
  const prevSibling = hasPrev ? previewableSiblings[previewIndex - 1] : null
  const nextSibling = hasNext ? previewableSiblings[previewIndex + 1] : null

  // Reset the loading overlay every time we switch files. The visible iframe's
  // onLoad handler clears it. Prev/Next prefetch iframes (rendered hidden)
  // warm the browser cache so subsequent navigations land faster.
  useEffect(() => {
    if (previewFile) setPreviewLoading(true)
  }, [previewFile?.id])

  const crumbs = (tail) => <Crumbs onHome={onBack} path={path} onNavigate={navigateTo} tail={tail} />

  if (previewFile) {
    const downloadUrl = getDownloadUrl(previewFile)
    const copyUrl = getCopyUrl(previewFile)
    const editUrl = getEditUrl(previewFile)
    return (
      <ToolPage className="drv drv--preview" eyebrow={crumbs(previewFile.name)}
        title={<><span className="truncate">{previewFile.name}</span>{editUrl && <EditableBadge />}</>}
        actions={<>
          <button type="button" className="tp-btn" onClick={() => setPreviewFile(null)}>&larr; Back to folder</button>
          <div className="tp-seg">
            <button type="button" disabled={!hasPrev} className="disabled:opacity-30" title="Previous file"
              onClick={() => hasPrev && setPreviewFile(previewableSiblings[previewIndex - 1])}>‹ Prev</button>
            <button type="button" disabled={!hasNext} className="disabled:opacity-30" title="Next file"
              onClick={() => hasNext && setPreviewFile(previewableSiblings[previewIndex + 1])}>Next ›</button>
          </div>
          {previewIndex >= 0 && previewableSiblings.length > 1 && (
            <span className="drv-sub">{previewIndex + 1} of {previewableSiblings.length}</span>
          )}
          <PrintButton file={previewFile} />
          {copyUrl && (
            <a href={copyUrl} target="_blank" rel="noopener noreferrer" className="tp-btn" title="Make a copy in your own Google Drive">Make a Copy</a>
          )}
          {downloadUrl && (
            <a href={downloadUrl} download={previewFile.name} target="_blank" rel="noopener noreferrer" className="tp-btn tp-btn--red">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Download
            </a>
          )}
          <a href={previewFile.webViewLink || `https://drive.google.com/file/d/${previewFile.id}/view`}
            target="_blank" rel="noopener noreferrer" className="tp-btn">Open in Drive ↗</a>
        </>}>
        <div className="tp-card drv-frame">
          {previewLoading && (
            <div className="drv-frame__load"><i /><p className="truncate max-w-[80%]">Loading {previewFile.name}…</p></div>
          )}
          <iframe
            key={previewFile.id}
            src={editUrl || `https://drive.google.com/file/d/${previewFile.id}/preview`}
            title={previewFile.name}
            className="is-main"
            allow={editUrl ? 'autoplay; clipboard-read; clipboard-write' : 'autoplay'}
            referrerPolicy="no-referrer-when-downgrade"
            onLoad={() => setPreviewLoading(false)}
          />
          {/* Hidden prefetch iframes — warm Google's auth + browser HTTP cache
              so Prev/Next navigation lands faster. */}
          {prevSibling && (
            <iframe
              key={`prefetch-prev-${prevSibling.id}`}
              src={`https://drive.google.com/file/d/${prevSibling.id}/preview`}
              title=""
              aria-hidden="true"
              tabIndex={-1}
              className="absolute w-1 h-1 opacity-0 pointer-events-none"
              referrerPolicy="no-referrer-when-downgrade"
            />
          )}
          {nextSibling && (
            <iframe
              key={`prefetch-next-${nextSibling.id}`}
              src={`https://drive.google.com/file/d/${nextSibling.id}/preview`}
              title=""
              aria-hidden="true"
              tabIndex={-1}
              className="absolute w-1 h-1 opacity-0 pointer-events-none"
              referrerPolicy="no-referrer-when-downgrade"
            />
          )}
        </div>
      </ToolPage>
    )
  }

  const arrow = (col) => sortBy === col ? <span className="drv-arrow">{sortDir === 'asc' ? ' ↑' : ' ↓'}</span> : null
  const matchNote = isSearching && <p className="drv-sub mb-2">{visibleFiles.length} match{visibleFiles.length === 1 ? '' : 'es'} across all folders</p>

  return (
    <ToolPage className="drv" eyebrow={crumbs()} title={path[path.length - 1].name}
      tabs={tabs} tab={tab} onTab={onTab}
      actions={<>
        <div className="drv-search">
          {searchLoading ? <span className="drv-search__spin" /> : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="drv-search__ic">
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
            </svg>
          )}
          <input
            type="text"
            className="tp-input"
            value={search}
            onChange={e => {
              setSearch(e.target.value)
              if (e.target.value.trim().length >= 2) setSearchLoading(true)
            }}
            placeholder={`Search across "${root.name}"...`}
          />
          {search && (
            <button type="button" className="drv-search__x" onClick={() => setSearch('')} title="Clear">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
        <select className="tp-input" title="Sort" value={`${sortBy}-${sortDir}`}
          onChange={e => { const [b, d] = e.target.value.split('-'); setSortBy(b); setSortDir(d) }}>
          <option value="name-asc">Name A→Z</option>
          <option value="name-desc">Name Z→A</option>
          <option value="modified-desc">Newest first</option>
          <option value="modified-asc">Oldest first</option>
          <option value="size-desc">Largest</option>
          <option value="size-asc">Smallest</option>
        </select>
        <div className="tp-seg" role="group" aria-label="View">
          <button type="button" className={viewMode === 'list' ? 'is-on' : ''} onClick={() => changeViewMode('list')} title="List view">☰ List</button>
          <button type="button" className={viewMode === 'grid' ? 'is-on' : ''} onClick={() => changeViewMode('grid')} title="Grid view">▦ Grid</button>
        </div>
        <button type="button" className="tp-btn" onClick={() => load(currentFolderId, { refresh: true })} disabled={loading}
          title="Bypass cache and refetch from Google Drive">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
          </svg>
          Refresh
        </button>
        <a href={`https://drive.google.com/drive/folders/${currentFolderId}`} target="_blank" rel="noopener noreferrer" className="tp-btn">Open in Drive ↗</a>
      </>}>
      <div className="drv-layout">
        <FolderTree roots={roots} activeRootId={root.id} path={path} onPickRoot={onPickRoot} onNavigate={navigateTo} />
        <div className="drv-main">
          {loading ? (
            <p className="loading-card mx-auto block my-6">Loading...</p>
          ) : error ? (
            <div className="tp-card drv-err">
              {error}
              {error.toLowerCase().includes('insufficient') && (
                <p className="mt-2 text-xs">
                  The Google account connected to the portal needs the Drive scope. Open
                  <code className="mx-1">/google-business/authorize</code>
                  on the auth API to reconnect with the new scope.
                </p>
              )}
            </div>
          ) : isSearching && searchLoading ? (
            <p className="loading-card mx-auto block my-6">Searching across {root.name}...</p>
          ) : isSearching && searchError ? (
            <p className="text-wcs-red text-sm py-4 text-center">{searchError}</p>
          ) : !isSearching && files.length === 0 ? (
            <div className="tp-card tp-empty">This folder is empty.</div>
          ) : visibleFiles.length === 0 ? (
            <div className="tp-card tp-empty">{isSearching ? 'No matches.' : 'No files match your filter.'}</div>
          ) : (
            <>
              {!isSearching && recentFiles.length > 0 && (
                <>
                  <div className="tp-lab">Recent</div>
                  <div className="drv-recent">
                    {recentFiles.map(file => (
                      <Tile key={file.id} file={file} onClick={() => openItem(file)} sub={fmtDate(file.modifiedTime)} />
                    ))}
                  </div>
                </>
              )}
              {matchNote}
              {viewMode === 'grid' ? (
                <div className="drv-grid">
                  {visibleFiles.map(file => (
                    <Tile key={file.id} square file={file} onClick={() => openItem(file)}
                      sub={isSearching && file.parent_name
                        ? `in ${file.parent_name}`
                        : file.mimeType === FOLDER_MIME ? 'Folder' : fmtSize(file.size) || fmtDate(file.modifiedTime)} />
                  ))}
                </div>
              ) : (
                <div className="tp-card overflow-hidden">
                  <table className="tp-table drv-table">
                    <thead>
                      <tr>
                        <th className="is-sort" onClick={() => toggleSort('name')}>Name{arrow('name')}</th>
                        {isSearching && <th style={{ width: 180 }}>In folder</th>}
                        <th className="is-sort" style={{ width: 140 }} onClick={() => toggleSort('modified')}>Modified{arrow('modified')}</th>
                        <th className="is-sort n" style={{ width: 110 }} onClick={() => toggleSort('size')}>Size{arrow('size')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleFiles.map(file => (
                        <tr key={file.id} className="is-click" onClick={() => openItem(file)}>
                          <td>
                            <div className="drv-name">
                              <FileBadge file={file} />
                              <b title={file.name}>{file.name}</b>
                              {getEditUrl(file) && <EditableBadge />}
                            </div>
                          </td>
                          {isSearching && <td className="m truncate">{file.parent_name || ''}</td>}
                          <td className="m">{fmtDate(file.modifiedTime)}</td>
                          <td className="m n">{file.mimeType === FOLDER_MIME ? '—' : fmtSize(file.size)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </ToolPage>
  )
}

function PrintButton({ file }) {
  const [printing, setPrinting] = useState(false)

  async function handlePrint() {
    if (printing) return
    setPrinting(true)
    let blobUrl = null
    try {
      const blob = await fetchDriveFileBlob(file.id)
      blobUrl = URL.createObjectURL(blob)

      const iframe = document.createElement('iframe')
      iframe.style.position = 'fixed'
      iframe.style.right = '0'
      iframe.style.bottom = '0'
      iframe.style.width = '0'
      iframe.style.height = '0'
      iframe.style.border = '0'
      iframe.src = blobUrl

      iframe.onload = () => {
        try {
          iframe.contentWindow.focus()
          iframe.contentWindow.print()
        } catch (err) {
          window.open(blobUrl, '_blank')
        }
        // Clean up after a delay so the print dialog has time to open
        setTimeout(() => {
          if (blobUrl) URL.revokeObjectURL(blobUrl)
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe)
        }, 60000)
      }
      document.body.appendChild(iframe)
    } catch (err) {
      alert('Could not load file for printing: ' + err.message)
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    } finally {
      setPrinting(false)
    }
  }

  return (
    <button type="button" onClick={handlePrint} disabled={printing} className="tp-btn" title="Open browser print dialog">
      {printing && <span className="w-3.5 h-3.5 border-2 border-text-primary border-t-transparent rounded-full animate-spin" />}
      {printing ? 'Loading...' : 'Print'}
    </button>
  )
}

// Card tile used for the Recent row and the grid view. thumbnailLink from the
// Drive API is small by default; request a bigger one via the size suffix.
function Tile({ file, onClick, sub, square = false }) {
  const isFolder = file.mimeType === FOLDER_MIME
  const thumb = !isFolder && file.thumbnailLink ? file.thumbnailLink.replace(/=s\d+$/, '=s400') : null
  return (
    <button type="button" onClick={onClick} className={`tp-card drv-tile${square ? ' drv-tile--sq' : ''}`}>
      <div className="drv-tile__th">
        {thumb ? (
          <img src={thumb} alt={file.name} referrerPolicy="no-referrer" loading="lazy"
            onError={(e) => { e.target.style.display = 'none' }} />
        ) : <FileBadge file={file} />}
      </div>
      <b title={file.name}><span>{file.name}</span>{getEditUrl(file) && <EditableBadge />}</b>
      {sub && <span className="drv-sub truncate">{sub}</span>}
    </button>
  )
}
