// WCS theme tab bar, drawn the way the member app draws its own: a frosted
// white strip, small tracked-out uppercase labels, and the active tab marked
// by ink text with a red icon rather than a filled block.
const stroke = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' }

const ICONS = {
  home: <><path d="M3 10.5 12 3l9 7.5" {...stroke} /><path d="M5.5 9.5V21h13V9.5" {...stroke} /></>,
  reports: <><path d="M4 20V11M10 20V5M16 20v-7M22 20H2" {...stroke} /></>,
  tools: <><rect x="3.5" y="3.5" width="7" height="7" rx="2" {...stroke} /><rect x="13.5" y="3.5" width="7" height="7" rx="2" {...stroke} /><rect x="3.5" y="13.5" width="7" height="7" rx="2" {...stroke} /><rect x="13.5" y="13.5" width="7" height="7" rx="2" {...stroke} /></>,
  ads: <><circle cx="12" cy="12" r="8.5" {...stroke} /><circle cx="12" cy="12" r="4.5" {...stroke} /><circle cx="12" cy="12" r="1" {...stroke} /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3" {...stroke} /><path d="M3 10h18M8 3v4M16 3v4" {...stroke} /></>,
}

export default function BrandTabBar({ tabs, activeTab, onSelect }) {
  return (
    <nav className="b-tabbar" aria-label="Sections">
      {tabs.map(t => {
        const on = activeTab === t.key
        return (
          <button
            key={t.key}
            type="button"
            className={on ? 'b-tab b-tab--on' : 'b-tab'}
            aria-current={on ? 'page' : undefined}
            onClick={() => onSelect(t.key)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[t.key] || ICONS.home}</svg>
            <span>{t.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
