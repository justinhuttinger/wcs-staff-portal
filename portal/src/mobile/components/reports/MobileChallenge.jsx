import { useEffect, useMemo, useState } from 'react'
import { getChallengeReport } from '../../../lib/api'
import MobileEmptyState from '../MobileEmptyState'

// Transformation Challenge entries on the phone: the same data as the desktop
// report (Reporting -> Challenge), as cards instead of a wide table. Seasonal;
// shown only while Admin -> Challenge Report is on.

const TIERS = [
  { key: 'kick_start', label: 'Kick Start', price: '$25' },
  { key: 'challenger', label: 'Challenger', price: '$57' },
  { key: 'all_in', label: 'All In', price: '$97' },
]
const TIER_CLASS = { kick_start: 'mch-tier--ks', challenger: 'mch-tier--ch', all_in: 'mch-tier--ai', other: 'mch-tier--ot' }

function fmtPhone(p) {
  const d = String(p || '').replace(/\D/g, '')
  const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d
  if (ten.length !== 10) return p || ''
  return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`
}
const fmtDate = iso => iso ? new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric' }) : ''
const fmtMoney = n => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })

export default function MobileChallenge({ locationSlug }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [club, setClub] = useState('all')
  const [tier, setTier] = useState('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    let alive = true
    getChallengeReport().then(d => alive && setData(d)).catch(e => alive && setError(e))
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (locationSlug && locationSlug !== 'all' && !locationSlug.includes(',')) setClub(locationSlug)
  }, [locationSlug])

  const rows = data?.rows || []
  const clubs = data?.clubs || []
  const clubRows = useMemo(() => (club === 'all' ? rows : rows.filter(r => r.club_slug === club)), [rows, club])
  const counts = useMemo(() => {
    const c = { kick_start: 0, challenger: 0, all_in: 0, other: 0 }
    for (const r of clubRows) c[r.tier] = (c[r.tier] || 0) + 1
    return c
  }, [clubRows])
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const qd = q.replace(/\D/g, '')
    return clubRows
      .filter(r => tier === 'all' || r.tier === tier)
      .filter(r => !q || r.name.toLowerCase().includes(q) || String(r.email || '').includes(q)
        || (qd.length >= 3 && String(r.phone).replace(/\D/g, '').includes(qd)))
      .sort((a, b) => String(b.purchased_at).localeCompare(String(a.purchased_at)))
  }, [clubRows, tier, search])

  if (error) return <MobileEmptyState>{error.message || 'Could not load the Challenge report.'}</MobileEmptyState>
  if (!data) return <div className="mch-loading" aria-busy="true"><span /><span /><span /></div>
  if (!data.enabled) return <MobileEmptyState>The Challenge report is turned off. An admin can turn it on in Admin, Challenge Report.</MobileEmptyState>

  const total = clubRows.reduce((s, r) => s + Number(r.amount || 0), 0)

  return (
    <div className="mch">
      <div className="mch-stats">
        <div className="mch-stat mch-stat--wide">
          <span className="mch-stat__l">Participants</span>
          <span className="mch-stat__v">{clubRows.length}</span>
          <span className="mch-stat__s">{fmtMoney(total)} collected</span>
        </div>
        {TIERS.map(t => (
          <button key={t.key} type="button" className={`mch-stat ${tier === t.key ? 'is-on' : ''}`} onClick={() => setTier(tier === t.key ? 'all' : t.key)}>
            <span className="mch-stat__l">{t.label}</span>
            <span className="mch-stat__v">{counts[t.key]}</span>
            <span className="mch-stat__s">{t.price}</span>
          </button>
        ))}
      </div>

      {data.failed_clubs?.length > 0 && (
        <p className="mch-warn">Couldn't load from GHL: {data.failed_clubs.join(', ')}. Those clubs may be missing entries.</p>
      )}

      <div className="mch-chips" role="tablist" aria-label="Club">
        {[{ slug: 'all', name: 'All clubs' }, ...clubs].map(c => (
          <button key={c.slug} type="button" role="tab" aria-selected={club === c.slug}
            className={`mch-chip ${club === c.slug ? 'is-on' : ''}`} onClick={() => setClub(c.slug)}>
            {c.name}
          </button>
        ))}
      </div>

      <input type="search" value={search} onChange={e => setSearch(e.target.value)}
        placeholder="Search name, email or phone" aria-label="Search entries"
        className="mch-search" />

      {tier !== 'all' && (
        <button type="button" className="mch-filter" onClick={() => setTier('all')}>
          Showing {TIERS.find(t => t.key === tier)?.label || 'Other'} only · Show all
        </button>
      )}

      {visible.length === 0 ? (
        <MobileEmptyState>{search ? `No entry matches “${search.trim()}”.` : 'No entries yet.'}</MobileEmptyState>
      ) : (
        <ul className="mch-list">
          {visible.map((r, i) => (
            <li key={r.id || `${r.email}-${r.purchased_at}-${i}`} className="mch-row">
              <div className="mch-row__top">
                <span className="mch-row__name">{r.name}</span>
                <span className="mch-row__amt">{fmtMoney(r.amount)}</span>
              </div>
              <div className="mch-row__meta">
                <span className={`mch-tier ${TIER_CLASS[r.tier] || TIER_CLASS.other}`}>{r.tier_label}</span>
                <span>{r.club_name}</span>
                <span>· {fmtDate(r.purchased_at)}</span>
                {r.source === 'pos' && <span>· ABC POS</span>}
              </div>
              <div className="mch-row__contact">
                {r.phone && <a href={`tel:${String(r.phone).replace(/[^\d+]/g, '')}`}>{fmtPhone(r.phone)}</a>}
                {r.email && <a href={`mailto:${r.email}`}>{r.email}</a>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
