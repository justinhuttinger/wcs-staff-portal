// Facebook + Instagram results: account totals, daily reach, each club's
// accounts and every post in the range (portal-made or not), read live from
// Meta. Used in Reporting → Facebook & Instagram and Social → Results.
import { useEffect, useMemo, useState } from 'react'
import { marketingSocial } from '../../../lib/api'
import { exportCSV } from '../../../lib/export'
import { Stat, ErrorNote, cardCls, fmtNum, btnGhost, inputCls, clubName, useHubMeta } from '../ui'
import { TrendChart, Legend, SERIES_COLORS } from '../charts'
import { PlatformIcons } from './SocialComposer'

const n = v => (v == null ? null : Number(v))
const sum = (rows, f) => rows.reduce((a, r) => a + (Number(f(r)) || 0), 0)
const has = (rows, f) => rows.some(r => f(r) != null)
const show = v => (v == null ? '—' : fmtNum(v))
const pct = v => (v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(1)}%`)
const SORTS = [
  { key: 'reach', label: 'Reach' }, { key: 'views', label: 'Views' }, { key: 'interactions', label: 'Interactions' },
  { key: 'likes', label: 'Likes' }, { key: 'comments', label: 'Comments' }, { key: 'shares', label: 'Shares' },
  { key: 'saves', label: 'Saves' }, { key: 'rate', label: 'Engagement rate' }, { key: 'date', label: 'Newest' },
]
const TYPE = { post: 'Post', carousel: 'Carousel', reel: 'Reel', story: 'Story', added_photos: 'Photo', added_video: 'Video', mobile_status_update: 'Text', shared_story: 'Link' }

function days(start, end) {
  const out = []
  for (let d = new Date(start + 'T12:00:00Z'); d <= new Date(end + 'T12:00:00Z'); d = new Date(d.getTime() + 86400000)) out.push(d.toISOString().slice(0, 10))
  return out
}

export default function SocialReport({ start, end, clubs = [] }) {
  const meta = useHubMeta()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [platform, setPlatform] = useState('all')
  const [sort, setSort] = useState('reach')
  const [type, setType] = useState('all')
  const clubKey = clubs.join(',')

  useEffect(() => {
    let live = true
    setLoading(true); setError('')
    marketingSocial.analytics({ start, end, clubs: clubKey || undefined })
      .then(d => { if (live) setData(d) }).catch(e => { if (live) setError(e.message) }).finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [start, end, clubKey])

  const accts = data?.accounts || []
  const fb = accts.map(a => a.fb).filter(Boolean)
  const ig = accts.map(a => a.ig).filter(Boolean)
  const problems = [...new Set([...(data?.warnings || []), ...accts.flatMap(a => [...(a.fb?.errors || []), ...(a.ig?.errors || [])])])]

  const trend = useMemo(() => {
    if (!data) return []
    return days(data.start, data.end).map(day => ({
      day,
      fb: fb.reduce((t, a) => t + (a.daily?.[day]?.reach || 0), 0),
      ig: ig.reduce((t, a) => t + (a.daily?.[day]?.reach || 0), 0),
    }))
  }, [data])

  const posts = useMemo(() => {
    const rows = (data?.posts || [])
      .filter(p => platform === 'all' || p.platform === platform)
      .filter(p => type === 'all' || (type === 'video' ? ['reel', 'added_video'].includes(p.type) : p.type === type))
      .map(p => ({ ...p, rate: p.reach ? (p.interactions || 0) / p.reach : null }))
    const key = sort
    return rows.sort((a, b) => (key === 'date' ? String(b.date).localeCompare(String(a.date)) : (n(b[key]) ?? -1) - (n(a[key]) ?? -1)))
  }, [data, platform, sort, type])

  const csv = () => exportCSV([
    ['Date', 'Platform', 'Account', 'Club', 'Type', 'Caption', 'Reach', 'Views', 'Likes/reactions', 'Comments', 'Shares', 'Saves', 'Interactions', 'Engagement rate', 'Link'],
    ...posts.map(p => [String(p.date).slice(0, 10), p.platform, p.account, clubName(meta, p.location_slug), TYPE[p.type] || p.type, (p.caption || '').replace(/\s+/g, ' ').slice(0, 300),
      p.reach ?? '', p.views ?? '', p.likes ?? '', p.comments ?? '', p.shares ?? '', p.saves ?? '', p.interactions ?? '', p.rate != null ? (p.rate * 100).toFixed(2) + '%' : '', p.permalink || '']),
  ], `social-posts-${start}-to-${end}.csv`)

  if (data && data.connected === false) return <p className={`${cardCls} p-6 text-sm text-text-muted`}>{data.warnings?.[0] || 'Meta is not connected.'}</p>

  return (
    <div className="space-y-4">
      <ErrorNote error={error} />
      {loading && !data && <p className="text-sm text-text-muted">Loading from Facebook and Instagram… (this can take a few seconds)</p>}
      {data && (
        <>
          {problems.length > 0 && (
            <details className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <summary className="cursor-pointer font-semibold">Some numbers are missing ({problems.length})</summary>
              <p className="mt-1">Reading results needs these permissions on the Meta token: read_insights and pages_read_engagement (Facebook), instagram_manage_insights (Instagram).</p>
              <ul className="list-disc pl-5 mt-1 space-y-0.5">{problems.slice(0, 8).map(p => <li key={p}>{p}</li>)}</ul>
            </details>
          )}

          <section>
            <h3 className="flex items-center gap-2 text-sm font-bold text-text-primary mb-2"><PlatformIcons platforms={['instagram']} size={16} />Instagram</h3>
            {ig.length ? (
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <Stat label="Followers" value={show(sum(ig, a => a.followers))} sub={has(ig, a => a.totals.follows) ? `+${fmtNum(sum(ig, a => a.totals.follows))} new in range` : undefined} />
                <Stat label="Reach" value={has(ig, a => a.totals.reach) ? fmtNum(sum(ig, a => a.totals.reach)) : '—'} sub="Accounts that saw content" />
                <Stat label="Views" value={has(ig, a => a.totals.views) ? fmtNum(sum(ig, a => a.totals.views)) : '—'} sub="Times content was played or shown" />
                <Stat label="Interactions" value={has(ig, a => a.totals.total_interactions) ? fmtNum(sum(ig, a => a.totals.total_interactions)) : '—'}
                  sub={has(ig, a => a.totals.likes) ? `${fmtNum(sum(ig, a => a.totals.likes))} likes · ${fmtNum(sum(ig, a => a.totals.comments))} comments` : undefined} />
                <Stat label="Accounts engaged" value={has(ig, a => a.totals.accounts_engaged) ? fmtNum(sum(ig, a => a.totals.accounts_engaged)) : '—'} />
                <Stat label="Link taps" value={has(ig, a => a.totals.profile_links_taps) ? fmtNum(sum(ig, a => a.totals.profile_links_taps)) : '—'} sub="Taps on bio links" />
              </div>
            ) : <p className={`${cardCls} p-4 text-sm text-text-muted`}>No Instagram accounts linked to these Pages.</p>}
          </section>

          <section>
            <h3 className="flex items-center gap-2 text-sm font-bold text-text-primary mb-2"><PlatformIcons platforms={['facebook']} size={16} />Facebook</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              <Stat label="Followers" value={show(sum(fb, a => a.followers))} sub={has(fb, a => a.totals.new_follows) ? `+${fmtNum(sum(fb, a => a.totals.new_follows))} new in range` : undefined} />
              <Stat label="Reach" value={has(fb, a => a.totals.reach) ? fmtNum(sum(fb, a => a.totals.reach)) : '—'} sub="Daily unique people, added up" />
              <Stat label="Views" value={has(fb, a => a.totals.views) ? fmtNum(sum(fb, a => a.totals.views)) : '—'} />
              <Stat label="Post engagements" value={has(fb, a => a.totals.engagements) ? fmtNum(sum(fb, a => a.totals.engagements)) : '—'} />
              <Stat label="Video views" value={has(fb, a => a.totals.video_views) ? fmtNum(sum(fb, a => a.totals.video_views)) : '—'} />
              <Stat label="Page visits" value={has(fb, a => a.totals.page_views) ? fmtNum(sum(fb, a => a.totals.page_views)) : '—'} />
            </div>
          </section>

          <section className={`${cardCls} p-4`}>
            <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-text-primary">Daily reach</h3>
              <Legend series={[{ key: 'ig', label: 'Instagram', color: SERIES_COLORS[3] }, { key: 'fb', label: 'Facebook', color: SERIES_COLORS[0] }]} />
            </div>
            <TrendChart data={trend} series={[{ key: 'ig', label: 'Instagram', color: SERIES_COLORS[3] }, { key: 'fb', label: 'Facebook', color: SERIES_COLORS[0] }]} ariaLabel="Daily reach on Instagram and Facebook" />
          </section>

          <section className={`${cardCls} overflow-x-auto`}>
            <h3 className="px-4 pt-4 pb-2 text-sm font-bold text-text-primary">By account</h3>
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase tracking-wide text-text-muted">
                <tr className="border-b border-border">
                  <th className="text-left px-4 py-2">Club / Page</th>
                  <th className="text-right px-2 py-2">IG followers</th><th className="text-right px-2 py-2">IG reach</th><th className="text-right px-2 py-2">IG views</th><th className="text-right px-2 py-2">IG interactions</th>
                  <th className="text-right px-2 py-2">FB followers</th><th className="text-right px-2 py-2">FB reach</th><th className="text-right px-4 py-2">FB engagements</th>
                </tr>
              </thead>
              <tbody>
                {accts.map(a => (
                  <tr key={a.page_id} className="border-b border-border last:border-b-0">
                    <td className="px-4 py-2"><div className="font-semibold text-text-primary">{clubName(meta, a.location_slug)}</div><div className="text-[11px] text-text-muted">{a.page_name}{a.ig?.username ? ` · @${a.ig.username}` : ''}</div></td>
                    <td className="text-right px-2 tabular-nums">{show(a.ig?.followers)}</td><td className="text-right px-2 tabular-nums">{show(a.ig?.totals?.reach)}</td>
                    <td className="text-right px-2 tabular-nums">{show(a.ig?.totals?.views)}</td><td className="text-right px-2 tabular-nums">{show(a.ig?.totals?.total_interactions)}</td>
                    <td className="text-right px-2 tabular-nums">{show(a.fb?.followers)}</td><td className="text-right px-2 tabular-nums">{show(a.fb?.totals?.reach)}</td>
                    <td className="text-right px-4 tabular-nums">{show(a.fb?.totals?.engagements)}</td>
                  </tr>
                ))}
                {!accts.length && <tr><td colSpan={8} className="px-4 py-4 text-text-muted">No Pages for these clubs.</td></tr>}
              </tbody>
            </table>
          </section>

          <section className={cardCls}>
            <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-text-primary">Posts ({posts.length})</h3>
              <div className="flex items-center gap-2 flex-wrap">
                <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={platform} onChange={e => setPlatform(e.target.value)} aria-label="Platform">
                  <option value="all">Both platforms</option><option value="instagram">Instagram</option><option value="facebook">Facebook</option>
                </select>
                <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={type} onChange={e => setType(e.target.value)} aria-label="Type">
                  <option value="all">All types</option><option value="post">Posts</option><option value="carousel">Carousels</option><option value="video">Reels & video</option><option value="story">Stories</option>
                </select>
                <select className={`${inputCls} !w-auto !py-1.5 text-xs`} value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort by">
                  {SORTS.map(s => <option key={s.key} value={s.key}>Sort: {s.label}</option>)}
                </select>
                <button type="button" className={btnGhost} onClick={csv} disabled={!posts.length}>Export CSV</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-[11px] uppercase tracking-wide text-text-muted">
                  <tr className="border-y border-border">
                    <th className="text-left px-4 py-2">Post</th><th className="text-right px-2 py-2">Reach</th><th className="text-right px-2 py-2">Views</th>
                    <th className="text-right px-2 py-2">Likes</th><th className="text-right px-2 py-2">Comments</th><th className="text-right px-2 py-2">Shares</th>
                    <th className="text-right px-2 py-2">Saves</th><th className="text-right px-4 py-2">Eng. rate</th>
                  </tr>
                </thead>
                <tbody>
                  {posts.slice(0, 200).map(p => (
                    <tr key={p.platform + p.id} className="border-b border-border last:border-b-0 hover:bg-bg">
                      <td className="px-4 py-2">
                        <a href={p.permalink} target="_blank" rel="noreferrer" className="flex items-center gap-3 min-w-[280px]">
                          {p.thumb ? <img src={p.thumb} alt="" loading="lazy" className="w-11 h-11 rounded object-cover bg-bg shrink-0" /> : <span className="w-11 h-11 rounded bg-bg border border-border shrink-0" />}
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5 text-[11px] text-text-muted"><PlatformIcons platforms={[p.platform]} size={12} />{new Date(p.date).toLocaleDateString([], { month: 'short', day: 'numeric' })} · {TYPE[p.type] || p.type} · {p.account}</span>
                            <span className="block truncate max-w-[360px] text-text-primary">{p.caption || <span className="text-text-muted">No caption</span>}</span>
                          </span>
                        </a>
                      </td>
                      <td className="text-right px-2 tabular-nums">{show(p.reach)}</td><td className="text-right px-2 tabular-nums">{show(p.views)}</td>
                      <td className="text-right px-2 tabular-nums">{show(p.likes)}</td><td className="text-right px-2 tabular-nums">{show(p.comments)}</td>
                      <td className="text-right px-2 tabular-nums">{show(p.shares)}</td><td className="text-right px-2 tabular-nums">{show(p.saves)}</td>
                      <td className="text-right px-4 tabular-nums">{pct(p.rate)}</td>
                    </tr>
                  ))}
                  {!posts.length && <tr><td colSpan={8} className="px-4 py-4 text-text-muted">No posts in this range.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="px-4 py-2 text-[11px] text-text-muted">Includes everything on the accounts, not just posts made in the portal. Engagement rate = interactions ÷ reach. Up to 100 posts per account.</p>
          </section>
          <p className="text-[11px] text-text-muted">Read live from Meta{data.generated_at ? ` at ${new Date(data.generated_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}; refreshed at most every 15 minutes. Instagram reach over long ranges is added up from 30-day blocks, so the same person can count more than once.</p>
        </>
      )}
    </div>
  )
}
