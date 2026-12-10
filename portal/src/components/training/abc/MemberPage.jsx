// "Attended Check In" (after a check-in) / member view (from Members search):
// photo card, Member card with alerts, Member Details, empty Services/Events.
import { fullName, initials, money, swatch } from './people'

function Card({ title, link, action, children, className = '' }) {
  return (
    <section className={`bg-white rounded-lg p-5 ${className}`}>
      {(title || action) && (
        <div className="flex items-center mb-3">
          <h4 className={`text-[18px] font-medium ${link ? 'text-[#1565c0] underline' : ''}`}>{title}</h4>
          {action && <span className="ml-auto">{action}</span>}
        </div>
      )}
      {children}
    </section>
  )
}

const Link = ({ children }) => <span className="text-[#1565c0] underline text-[14px]">{children}</span>

export default function MemberPage({ member, mode, lastVisit, onCheckIn }) {
  if (!member) {
    return (
      <div className="p-6">
        <div className="bg-white rounded-lg p-8 text-center text-[#757575]">
          Search a member in <b className="text-[#212121]">Club Check In</b> on the right, or scan their key tag barcode.
        </div>
      </div>
    )
  }
  const alerts = member.alerts || []
  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center">
        <div className="text-[14px] font-bold">{mode === 'attended' ? 'Attended Check In' : 'Member'}</div>
        {mode !== 'attended' && onCheckIn && (
          <button type="button" onClick={onCheckIn} className="ml-auto px-4 py-1.5 rounded bg-[#1b1b1b] text-white text-[14px] font-medium">Check In</button>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,10fr)] gap-5">
        <Card title="Photo" action={<span className="flex gap-4"><Link>Remove</Link><span className="rounded border border-[#1565c0] text-[#1565c0] px-2 py-0.5 text-[13px]">Change ▾</span></span>}>
          <div className="mx-auto w-[180px] h-[180px] rounded-lg grid place-items-center text-white text-[44px] font-semibold" style={{ background: swatch(member.id) }}>
            {initials(member)}
          </div>
        </Card>
        <Card title="Member" action={<Link>Create Alert</Link>}>
          <div className="text-[30px] font-bold mb-3">{fullName(member)}</div>
          <div className="bg-[#f5f5f5] px-3 py-2.5 font-medium">Alerts</div>
          <ul className="px-3 py-2 space-y-1 min-h-[48px]">
            {alerts.length === 0 && <li className="text-[#9e9e9e]">None</li>}
            {alerts.map((a, i) => (
              <li key={i} className={`font-bold ${a.level === 'danger' ? 'text-[#c62828]' : 'text-[#0000ee]'}`}>{a.text}</li>
            ))}
          </ul>
        </Card>
        <div className="space-y-5">
          <Card title="Services" link action={<Link>POS</Link>}>
            <div className="grid grid-cols-3 bg-[#f5f5f5] px-3 py-2 font-medium text-center"><span>Name</span><span>Count</span><span>Expires</span></div>
            <div className="h-16" />
          </Card>
          <Card title="Events" link action={<span className="flex gap-4"><Link>Quick Enroll</Link><Link>Calendar</Link></span>}>
            <div className="grid grid-cols-3 bg-[#f5f5f5] px-3 py-2 font-medium text-center"><span>Name</span><span>Date/Time</span><span>Location</span></div>
            <div className="h-16" />
          </Card>
        </div>
        <Card title="Member Details">
          <dl className="grid grid-cols-2 gap-y-2.5">
            {[
              ['Membership Type', member.membership_type],
              ['Status', member.status === 'past_due' ? 'Past Due' : member.status[0].toUpperCase() + member.status.slice(1)],
              ['Last Visit', lastVisit ? new Date(lastVisit).toLocaleDateString() : 'None'],
              ['Barcode', <Link key="b">{member.barcode}</Link>],
              ['Agreement #', member.agreement_number],
              ['Notes', <span key="n">None <Link>Create</Link></span>],
              ['Past Due', money(member.past_due)],
              ['Next Due', <Link key="d">{money(member.next_due)}</Link>],
              ['Late Fee', money(0)],
              ['Total Next Due', <span key="t" className="text-[#1565c0]">{money(Number(member.next_due) + Number(member.past_due))}</span>],
            ].map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="font-bold">{k}</dt>
                <dd className={k === 'Past Due' && member.past_due > 0 ? 'text-[#c62828] font-bold' : ''}>{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  )
}
