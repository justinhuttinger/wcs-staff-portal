// Practice Front Desk frame: a look-alike of the front desk system the clubs
// use (black header with club number + name, tab bar, grey workspace, the
// "Club Check In" panel on the right). Built from Justin's screenshots; no
// vendor branding. Styling lives in the abc/ files only.

export const ABC_TABS = [
  { key: 'home', label: 'Club Home' },
  { key: 'checkin', label: 'Check In' },
  { key: 'members', label: 'Members' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'pos', label: 'Point Of Sale' },
  { key: 'reporting', label: 'Reporting', caret: true },
  { key: 'more', label: 'More' },
]

function Icon({ d }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-[22px] h-[22px]" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

export default function AbcShell({ club, active, onNav, panel, children }) {
  return (
    <div className="flex flex-col h-full min-h-[600px] rounded-xl overflow-hidden border border-[#d6d6d6] bg-[#ebebeb] text-[#212121] text-[14px] font-[Roboto,Arial,sans-serif]">
      <header className="h-16 shrink-0 bg-[#1b1b1b] text-white flex items-center px-4 gap-4">
        <div className="w-10 h-10 rounded-full border-2 border-white/70 grid place-items-center text-[10px] font-bold tracking-tight">PC</div>
        <div className="text-[18px] font-bold ml-6">{club?.number}{club?.name}</div>
        <div className="text-[14px] text-white/90 ml-2">Practice Mode</div>
        <div className="ml-auto flex items-center gap-5 text-white/90">
          <Icon d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6" />
          <Icon d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2" />
          <Icon d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          <div className="flex items-center gap-2 pl-2">
            <div className="w-9 h-9 rounded-full bg-[#e0e0e0]" />
            <span className="text-[13px]">You</span>
          </div>
        </div>
      </header>
      <nav className="h-[42px] shrink-0 bg-white border-b border-[#e0e0e0] flex items-stretch px-1">
        {ABC_TABS.map(t => {
          const on = t.key === active
          return (
            <button key={t.key} type="button" onClick={() => onNav && onNav(t.key)}
              className={`px-3 text-[14px] flex items-center gap-1 border-b-[3px] ${on ? 'bg-[#eeeeee] border-[#1b1b1b] font-medium' : 'border-transparent hover:bg-[#f5f5f5]'}`}>
              {t.label}{t.caret && <span className="text-[10px]">▼</span>}
            </button>
          )
        })}
      </nav>
      <div className="flex-1 min-h-0 flex">
        <main className="flex-1 min-w-0 overflow-y-auto">{children}</main>
        {panel && <aside className="w-[336px] shrink-0 bg-white border-l border-[#e0e0e0] flex flex-col min-h-0">{panel}</aside>}
      </div>
    </div>
  )
}

export function ComingSoon({ title }) {
  return (
    <div className="p-6">
      <div className="bg-white rounded-lg p-8 text-center text-[#757575]">
        <div className="text-[18px] text-[#212121] mb-1">{title}</div>
        Not part of practice yet. Use Check In, Members or Point Of Sale.
      </div>
    </div>
  )
}
