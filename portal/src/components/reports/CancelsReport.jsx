import { useState } from 'react'
import { getCancelsReport } from '../../lib/api'
import MembershipTypeTable from './MembershipTypeTable'
import { useCancellableFetch } from '../../hooks/useCancellableFetch'
import DesktopLoading from '../DesktopLoading'
import { StatBlock, StatCell, ReportBlock } from './StatBlock'

const STATUS_COLORS = {
  'Cancelled': '#e53e3e',
  'Expired': '#d69e2e',
  'Return For Collection': '#805ad5',
}

const STATUS_ORDER = ['Cancelled', 'Expired', 'Return For Collection']

/**
 * By Status, as a pie.
 *
 * Three slices at most, and the question is "what share of the leaving was a
 * real cancellation rather than an expiry" — a whole-of-something question,
 * which is the one shape a pie answers better than bars. The legend keeps the
 * counts and percentages, because a pie alone cannot be read to a number.
 *
 * Drawn as SVG arcs rather than pulled from a chart library: three slices do
 * not justify a dependency, and the Reporting view has none today.
 */
function StatusBreakdown({ counts, flush = false }) {
  const counts_ = counts || {}
  const ordered = [
    ...STATUS_ORDER.filter(s => counts_[s] > 0),
    ...Object.keys(counts_).filter(s => !STATUS_ORDER.includes(s) && counts_[s] > 0),
  ]
  const total = ordered.reduce((sum, k) => sum + (counts_[k] || 0), 0)

  // Cumulative angle as we walk the slices, so each arc starts where the last
  // one ended.
  let angle = -Math.PI / 2  // from twelve o'clock, the way a pie is read
  const R = 52
  const CX = 60
  const CY = 60

  const slices = ordered.map(status => {
    const count = counts_[status] || 0
    const share = count / total
    const sweep = share * Math.PI * 2
    const x1 = CX + R * Math.cos(angle)
    const y1 = CY + R * Math.sin(angle)
    angle += sweep
    const x2 = CX + R * Math.cos(angle)
    const y2 = CY + R * Math.sin(angle)
    // A slice of more than half the circle needs the large-arc flag, or SVG
    // draws the short way round and the chart silently inverts.
    const large = sweep > Math.PI ? 1 : 0
    // One status accounting for everything is a full circle, which an arc
    // cannot express — the start and end points coincide and nothing is drawn.
    const d = share >= 0.999
      ? `M ${CX} ${CY - R} A ${R} ${R} 0 1 1 ${CX - 0.01} ${CY - R} Z`
      : `M ${CX} ${CY} L ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`
    return { status, count, share, d, color: STATUS_COLORS[status] || '#a8722c' }
  })

  return (
    <div className={flush ? 'bg-surface p-6' : 'bg-surface rounded-xl border border-border p-6'}>
      <p className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-4">By Status</p>
      {total === 0 ? (
        <p className="text-sm text-text-muted py-4 text-center">No data</p>
      ) : (
        <div className="flex items-center gap-5 flex-wrap">
          <svg viewBox="0 0 120 120" className="w-28 h-28 flex-shrink-0" role="img" aria-label="Cancellations by status">
            {slices.map(sl => (
              <path key={sl.status} d={sl.d} fill={sl.color}>
                <title>{`${sl.status}: ${sl.count} (${Math.round(sl.share * 100)}%)`}</title>
              </path>
            ))}
          </svg>
          {/* The legend carries the numbers. Colour alone is not an answer, and
              on a chart this small the slices cannot be measured by eye. */}
          <div className="space-y-2 flex-1 min-w-[12rem]">
            {slices.map(sl => (
              <div key={sl.status} className="flex items-center gap-3 text-sm">
                <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: sl.color }} />
                <span className="text-text-primary flex-1">{sl.status}</span>
                <span className="font-semibold text-text-primary tabular-nums">{sl.count}</span>
                <span className="text-xs text-text-muted tabular-nums">({Math.round(sl.share * 100)}%)</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

const SAVE_OPTION_LABELS = {
  MONETARY: 'Dues Discount',
  POS: 'POS Items',
  FREEZE: 'Freeze',
  LOCATION: 'Club Transfer',
  MEMBERSHIP: 'Plan Upgrade',
  CREDIT: 'Account Credit',
  MANUAL: 'Manual / Custom',
}

const SAVE_OPTION_COLORS = {
  MONETARY: '#3b82f6',
  POS: '#10b981',
  FREEZE: '#06b6d4',
  LOCATION: '#a855f7',
  MEMBERSHIP: '#f59e0b',
  CREDIT: '#22c55e',
  MANUAL: '#6b7280',
}

function CountedList({ rows, getLabel, getColor, emptyText = 'No data' }) {
  const total = rows.reduce((s, r) => s + r.count, 0)
  if (total === 0) {
    return <p className="text-sm text-text-muted py-4 text-center">{emptyText}</p>
  }
  return (
    <div className="space-y-2">
      {rows.map((r, i) => {
        const label = getLabel ? getLabel(r) : r.reason || r.subtype
        const color = getColor ? getColor(r) : '#a8722c'
        return (
          <div key={i} className="flex items-center gap-3 text-sm">
            <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
            <span className="text-text-primary flex-1 truncate" title={label}>{label}</span>
            <span className="font-semibold text-text-primary tabular-nums">{r.count}</span>
            <span className="text-xs text-text-muted tabular-nums">({Math.round((r.count / total) * 100)}%)</span>
          </div>
        )
      })}
    </div>
  )
}

function Click2SaveSection({ saveCount, cancelReasons, saveOptions, error }) {
  if (error) {
    return (
      <div className="px-5 sm:px-6 pb-5">
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
          Cancel Tool data unavailable: {error}
        </div>
      </div>
    )
  }
  const reasons = cancelReasons || []
  const options = saveOptions || []
  const hasAny = (saveCount || 0) > 0 || reasons.length > 0 || options.length > 0
  if (!hasAny) {
    return (
      <p className="text-sm text-text-muted pb-5 px-5 sm:px-6 text-center">No Cancel Tool or Click2Save requests in this date range.</p>
    )
  }
  return (
    <>
      <StatBlock cols={2} flush>
        <StatCell label="Members Saved" value={saveCount ?? 0} sub="Accepted a save offer instead of cancelling" />
        <StatCell label="Cancel Reasons Captured" value={reasons.reduce((s, r) => s + r.count, 0)} sub="From the Cancel Tool (Click2Save before Dec 1)" />
      </StatBlock>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border">
        <div className="bg-surface p-6">
          <p className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-4">Reasons for Cancel</p>
          <CountedList
            rows={reasons}
            getLabel={r => r.reason}
            getColor={() => '#e53e3e'}
            emptyText="No reasons captured in this date range"
          />
        </div>
        <div className="bg-surface p-6">
          <p className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-4">Save Option Chosen</p>
          <CountedList
            rows={options}
            getLabel={o => SAVE_OPTION_LABELS[o.subtype] || o.subtype}
            getColor={o => SAVE_OPTION_COLORS[o.subtype] || '#a8722c'}
            emptyText="No save offers accepted in this date range"
          />
        </div>
      </div>
    </>
  )
}

/**
 * A labelled count list with a bar, in this report's plain style.
 *
 * Deliberately not the Analytics BreakdownPanel: that one carries hover values,
 * its own card chrome and a total line, and dropping it in here would make this
 * report look like the Analytics one it is meant to stay simpler than.
 *
 * `limit` exists for the salesperson list, which runs to forty-odd names. The
 * tail is counted rather than dropped silently — a list that stops without
 * saying so reads as the whole answer.
 */
function CountRows({ title, rows, empty, limit }) {
  const all = (rows || []).filter(r => r.count > 0)
  const shown = limit ? all.slice(0, limit) : all
  const rest = all.length - shown.length
  const max = shown.reduce((m, r) => Math.max(m, r.count), 0)

  return (
    <div className="bg-surface p-6">
      <p className="text-xs font-semibold text-text-muted uppercase tracking-wide mb-4">{title}</p>
      {shown.length === 0 ? (
        <p className="text-sm text-text-muted py-4 text-center">{empty}</p>
      ) : (
        <div className="space-y-2">
          {shown.map(r => (
            <div key={r.label} className="flex items-center gap-3 text-sm">
              <span className="text-text-primary flex-1 truncate" title={r.label}>{r.label}</span>
              <span className="w-24 h-2 rounded-full bg-bg overflow-hidden hidden sm:block">
                <span
                  className="block h-full rounded-full bg-wcs-red/70"
                  style={{ width: `${max ? Math.max(4, (r.count / max) * 100) : 0}%` }}
                />
              </span>
              <span className="font-semibold text-text-primary tabular-nums w-8 text-right">{r.count}</span>
            </div>
          ))}
          {rest > 0 && (
            <p className="text-xs text-text-muted pt-1">and {rest} more</p>
          )}
        </div>
      )}
    </div>
  )
}

export default function CancelsReport({ startDate, endDate, locationSlug, excludedCategories = [] }) {
  const { data, loading, error } = useCancellableFetch(
    (signal) => {
      const params = {}
      if (startDate) params.start_date = startDate
      if (endDate) params.end_date = endDate
      if (locationSlug && locationSlug !== 'all') params.location_slug = locationSlug
      if (excludedCategories.length) params.exclude_categories = excludedCategories.join(',')
      return getCancelsReport(params, { cache: true, signal })
    },
    [startDate, endDate, locationSlug, excludedCategories.join(',')]
  )

  if (loading) return <DesktopLoading variant="report" />
  if (error) return <p className="text-wcs-red text-sm py-4">{error.message || String(error)}</p>
  if (!data) return null

  // Plan-type pill filter (All / Membership / Insurance) selects a pre-computed
  // breakdown from the response — no refetch needed. Falls back to the legacy
  // top-level keys if the API doesn't return plan_types yet.
  // Always the whole set. The All / Membership / Insurance pills are gone: the
  // membership category tick boxes in the header do that job across Club
  // Health, Membership and Cancels together, and two filters for the same idea
  // on one screen is one too many. plan_types is still returned by the API and
  // still read by mobile Cancels, so the shape is unchanged.
  const view = data.plan_types?.all || data

  return (
    <ReportBlock>
      {/* ---------- CANCELLATIONS ---------- */}
      <div>
        <Heading>Cancellations</Heading>
        <StatBlock cols={2} flush>
          <StatCell
            label="Members Cancelled"
            value={view.total_members ?? 0}
          />
          <StatCell
            label="Agreements Cancelled"
            value={view.total_agreements ?? 0}
          />
        </StatBlock>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border">
        <StatusBreakdown counts={view.by_status} flush />
        <div className="bg-surface p-6">
          <MembershipTypeTable title="Cancels by Membership Type" rows={view.by_membership_type} flush />
        </div>
      </div>

      {/* ---------- HOW LONG THEY STAYED ---------- */}
      {/* From the same lib Attrition Analysis is built on, so the two reports
          cannot disagree about tenure or about who sold a membership that
          ended. Presented as plain rows rather than as the Analytics panels:
          the point of this report is that it stays readable at a glance. */}
      <div>
        <Heading>How Long They Stayed</Heading>
        <StatBlock cols={2} flush>
          <StatCell
            label="Avg Months Before Leaving"
            value={data.avg_tenure_months ?? '—'}
          />
          <StatCell
            label="Scheduled to Cancel"
            value={data.pending_cancel_count ?? 0}
            sub="Still active, already queued to end"
          />
        </StatBlock>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border">
          <CountRows title="By Tenure" rows={data.by_tenure} empty="No tenure on record for these." />
          <CountRows title="Who Sold the Membership" rows={data.by_salesperson} empty="No salesperson on record." limit={8} />
        </div>
      </div>

      {/* ---------- CANCEL TOOL (Click2Save before 2026-12-01) ---------- */}
      <div>
        <Heading>Cancel Tool</Heading>
        <Click2SaveSection
          saveCount={data.c2s_save_count}
          cancelReasons={data.c2s_cancel_reasons}
          saveOptions={data.c2s_save_options}
          error={data.c2s_error}
        />
      </div>
    </ReportBlock>
  )
}

// Section heading inside the single report block.
function Heading({ children }) {
  return (
    <div className="px-5 sm:px-6 pt-4 pb-3">
      <h3 className="text-lg font-bold text-text-primary">{children}</h3>
    </div>
  )
}
