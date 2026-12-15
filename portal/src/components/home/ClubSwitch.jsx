// "All clubs / Salem / Keizer…" above Home's numbers. Hidden for one club.
export default function ClubSwitch({ clubs, scope, onChange, allLabel = 'All clubs', className = '' }) {
  if (!clubs || clubs.length <= 1) return null
  return (
    <label className={`club-switch ${className}`}>
      <span className="club-switch__dot" aria-hidden="true" />
      <span className="sr-only">Show numbers for</span>
      <select value={scope} onChange={e => onChange(e.target.value)}>
        <option value="all">{allLabel}</option>
        {clubs.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </select>
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </label>
  )
}
