// Practice CRM frame: a look-alike of the CRM the clubs use (dark left nav,
// white workspace, top bar with the location). Our own labels, no vendor
// branding. Styling lives here and in the screen components only, so it can
// be restyled from screenshots without touching mission logic.

const NAV = [
  { key: 'dashboard', label: 'Dashboard', icon: 'M3 12l9-9 9 9M5 10v10h14V10' },
  { key: 'conversations', label: 'Conversations', icon: 'M21 12c0 4.4-4 8-9 8a9.8 9.8 0 0 1-4-.8L3 20l1.3-3.9A7.4 7.4 0 0 1 3 12c0-4.4 4-8 9-8s9 3.6 9 8z' },
  { key: 'calendars', label: 'Calendars', icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z' },
  { key: 'contacts', label: 'Contacts', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8' },
  { key: 'opportunities', label: 'Opportunities', icon: 'M3 3v18h18M7 14l4-4 4 4 5-5' },
  { key: 'settings', label: 'Settings', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z' },
]

function Icon({ d, className = 'w-[18px] h-[18px]' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

export default function CrmShell({ active = 'conversations', onNav, notice, children }) {
  return (
    <div className="flex h-full min-h-[560px] rounded-xl overflow-hidden border border-[#d0d5dd] bg-white text-[#101828] text-[13px]">
      <nav className="w-[208px] shrink-0 bg-[#1d2939] text-[#d0d5dd] flex flex-col">
        <div className="px-3 py-3 border-b border-white/10">
          <div className="rounded-md bg-white/10 px-2.5 py-2">
            <div className="text-[11px] uppercase tracking-wide text-[#98a2b3]">Location</div>
            <div className="font-semibold text-white truncate">Practice Club</div>
          </div>
        </div>
        <ul className="py-2 flex-1">
          {NAV.map(item => {
            const on = item.key === active
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => onNav && onNav(item.key)}
                  className={`w-full flex items-center gap-2.5 px-4 py-2 text-left ${on ? 'bg-[#155eef] text-white' : 'hover:bg-white/5'}`}
                >
                  <Icon d={item.icon} />
                  <span>{item.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="px-4 py-3 text-[11px] text-[#98a2b3] border-t border-white/10">Practice CRM</div>
      </nav>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-12 shrink-0 border-b border-[#eaecf0] flex items-center px-4 gap-3">
          <div className="flex-1 max-w-[360px] flex items-center gap-2 rounded-md border border-[#d0d5dd] px-2.5 py-1.5 text-[#667085]">
            <Icon d="M21 21l-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z" className="w-4 h-4" />
            <span>Search</span>
          </div>
          <div className="ml-auto w-7 h-7 rounded-full bg-[#155eef] text-white grid place-items-center text-[11px] font-semibold">You</div>
        </header>
        {notice ? (
          <div className="flex-1 grid place-items-center text-[#667085] p-8 text-center">{notice}</div>
        ) : (
          <div className="flex-1 min-h-0">{children}</div>
        )}
      </div>
    </div>
  )
}
