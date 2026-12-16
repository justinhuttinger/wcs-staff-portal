// "Attended Check In" (Check In tab) and the member view (Members tab), laid
// out like ABC: Photo + Member (alerts) cards on top; Services, Events and
// Member Details below. Practice members never have photos (no-photo art).
import { fullName, mdy, money } from './people'
import { Glyph, Silhouette } from './icons'
import { Button } from './ui'
import { liveAlerts } from './memberInfo'

const ALERT_COLOR = { danger: '#FF0000', info: '#0000FF', success: '#008000' }

const head18 = { fontWeight: 700, fontSize: 18, lineHeight: '27px' }
const thRow = { height: 30, background: '#F5F4F5', fontWeight: 700, display: 'flex', alignItems: 'center' }

function Property({ label, children }) {
  return (
    <div style={{ width: '50%', padding: '8px 8px 0', display: 'flex', minHeight: 29 }}>
      <div style={{ width: 247, fontWeight: 700, flex: 'none' }}>{label}</div>
      <div style={{ width: 247 }}>{children}</div>
    </div>
  )
}

// A made-up earlier visit when the practice world has none on record.
function earlierVisit(id, nowIso) {
  let h = 0
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const d = new Date(nowIso)
  d.setDate(d.getDate() - 1 - (h % 21))
  return d.toISOString()
}

function nextMonth(iso) {
  const d = new Date(iso)
  d.setMonth(d.getMonth() + 1, 10)
  return mdy(d.toISOString())
}

// Classes on the club calendar (no people: instructor names are invented).
function events(nowIso) {
  const day = (n) => { const d = new Date(nowIso); d.setDate(d.getDate() + n); return mdy(d.toISOString()) }
  return [
    ['Zumba', day(0), '06:00 PM', 'Lyla Grant'],
    ['Sets and Reps', day(4), '06:00 PM', 'Darby Knox'],
    ['Cycle 45', day(6), '05:30 AM', 'Tatum Fox'],
  ]
}

// act(kind, member): the shared member actions (see MemberDialogs.jsx).
export default function MemberPage({ member, mode, lastVisit, now, onCheckIn, act, onDismissAlert }) {
  if (!member) {
    return (
      <div style={{ padding: '8px 39px' }}>
        <div className="abc-crumb">Attended Check In</div>
      </div>
    )
  }
  const alerts = liveAlerts(member.alerts, now)
  const lastNote = (member.notes || []).at(-1)
  const enrolled = (member.enrollments || []).map(e => {
    const d = e.start ? new Date(e.start) : null
    return [e.name, d ? mdy(e.start) : '', d ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Los_Angeles' }) : '', 'Enrolled']
  })
  const totalNext = Number(member.next_due || 0) + Number(member.past_due || 0)
  const card = { position: 'absolute' }

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
      <div style={{ position: 'relative', minHeight: 782, minWidth: 1100 }}>
        <div className="abc-crumb" style={{ position: 'absolute', left: 39, top: 8 }}>{mode === 'attended' ? 'Attended Check In' : 'Member'}</div>
        {mode !== 'attended' && onCheckIn && (
          <Button kind="primary" size="sm" onClick={onCheckIn} style={{ position: 'absolute', right: 77, top: 4 }}>Check In</Button>
        )}

        {/* Photo */}
        <section className="abc-card" style={{ ...card, left: 39, top: 37, width: 386, height: 275, padding: '8px 16px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 32, marginBottom: 16 }}>
            <span style={{ ...head18, paddingLeft: 8 }}>Photo</span>
            <button type="button" className="abc-photo-btn">Add<span className="abc-bcaret" /></button>
          </div>
          <div style={{ position: 'absolute', left: 143, top: 98, cursor: 'zoom-in' }}>
            <Silhouette width={100} height={120} />
          </div>
        </section>

        {/* Member */}
        <section className="abc-card" style={{ ...card, left: 465, top: 37, right: 77, height: 275, display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: 40, padding: '0 16px 0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 'none' }}>
            <span style={{ ...head18, padding: '8px 0 7px' }}>Member</span>
            <a className="abc-link" style={{ lineHeight: '28px' }} onClick={() => act && act('alert', member)}>Create Alert</a>
          </div>
          <div id="memberNameContainer" style={{ fontWeight: 700, fontSize: 30, lineHeight: '35px', margin: '16px 0', paddingLeft: 24, cursor: 'pointer' }}>{fullName(member)}</div>
          <div style={{ margin: '0 11px 0 16px', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <div style={{ height: 40, background: '#F5F4F5', fontWeight: 700, padding: '10px 0 9px 8px', flex: 'none' }}>Alerts</div>
            <div className="abc-scroll" style={{ flex: 1, minHeight: 0, marginBottom: 16 }}>
              {alerts.map((a) => (
                <div key={a.i} style={{ height: 40, display: 'flex', alignItems: 'center', padding: '10px 10.5px 9px 8px' }}>
                  <span style={{ fontWeight: 700, fontSize: 16, lineHeight: '21px', color: a.color ? ({ red: '#FF0000', orange: '#FF8C00', blue: '#0000FF', green: '#008000' }[a.color]) : ALERT_COLOR[a.level] || '#FF0000', flex: 1 }}>{String(a.text).toUpperCase()}</span>
                  {a.level === 'info' && (
                    <Glyph name="closeRound" size={20} color="#242128" style={{ cursor: 'pointer' }}
                      onClick={() => onDismissAlert && onDismissAlert(member, a.i)} />
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Services */}
        <section className="abc-card" style={{ ...card, left: 39, top: 336, width: 386, height: 207 }}>
          <div style={{ height: 35, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', alignItems: 'end', padding: '0 16px' }}>
            <a className="abc-link" style={{ ...head18, paddingLeft: 8 }}>Services</a>
            <span />
            <a className="abc-link" style={{ lineHeight: '28px', justifySelf: 'end' }} onClick={() => act && act('pos', member)}>POS</a>
          </div>
          <div style={{ padding: '8px 16px 16px 16px' }}>
            <div style={{ ...thRow, display: 'grid', gridTemplateColumns: '127px 123px 1fr' }}>
              <span style={{ paddingLeft: 32 }}>Name</span><span>Count</span><span>Expires</span>
            </div>
          </div>
        </section>

        {/* Events */}
        <section className="abc-card" style={{ ...card, left: 39, top: 567, width: 386, height: 207, display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: 35, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', alignItems: 'end', padding: '0 16px', flex: 'none' }}>
            <a className="abc-link" style={{ ...head18, paddingLeft: 8 }}>Events</a>
            <a className="abc-link" style={{ lineHeight: '28px', justifySelf: 'center' }} onClick={() => act && act('enroll', member)}>Quick Enroll</a>
            <a className="abc-link" style={{ lineHeight: '28px', justifySelf: 'end' }} onClick={() => act && act('calendar', member)}>Calendar</a>
          </div>
          <div style={{ padding: '8px 0 8px 16px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ ...thRow, display: 'grid', gridTemplateColumns: '163px 90px 1fr', marginRight: 16, flex: 'none' }}>
              <span style={{ paddingLeft: 32 }}>Name</span><span>Date/Time</span><span>Location</span>
            </div>
            <div className="abc-scroll" style={{ flex: 1, minHeight: 0 }}>
              {[...enrolled, ...events(now)].map(([name, date, time, who], i) => (
                <div key={name + i} style={{ display: 'grid', gridTemplateColumns: '163px 90px 1fr', minHeight: 50, alignItems: 'center' }}>
                  <span style={{ display: 'flex', alignItems: 'center' }}>
                    <svg width="20" height="20" viewBox="0 0 20 20" style={{ margin: '0 12px 0 2px' }} aria-hidden="true">
                      <path d="M5 7V2.5h10V7M5 14H3V8.5A1.5 1.5 0 0 1 4.5 7h11A1.5 1.5 0 0 1 17 8.5V14h-2M5 11.5h10V18H5z" fill="none" stroke="#9A9A9A" strokeWidth="1.1" />
                    </svg>
                    <a className="abc-link" style={{ fontWeight: 700 }}>{name}</a>
                  </span>
                  <span>{date}<br />{time}</span>
                  <span>{who}<br />None</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Member Details */}
        <section className="abc-card" style={{ ...card, left: 465, top: 336, right: 77, height: 438, padding: '8px 16px 16px' }}>
          <div style={{ ...head18, padding: '0 8px 13px' }}>Member Details</div>
          <div style={{ display: 'flex', flexWrap: 'wrap' }}>
            <Property label="Membership Type">{member.membership_type}</Property>
            <Property label="Last Visit">{mdy(lastVisit || earlierVisit(member.id, now))}</Property>
            <Property label="Barcode"><a className="abc-link">{member.barcode}</a></Property>
            <Property label="Agreement #">{member.agreement_number}</Property>
            <Property label="Notes"><span className="trunc" style={{ maxWidth: 170, display: 'inline-block', verticalAlign: 'bottom' }}>{lastNote ? lastNote.body : 'None'}</span><a className="abc-link" style={{ marginLeft: 7 }} onClick={() => act && act('note', member)}>Create</a></Property>
            <Property label="Secondary Members" />
            <Property label="Past Due">{member.past_due > 0 && act ? <a className="abc-link" onClick={() => act('pay', member)}>{money(member.past_due)}</a> : money(member.past_due)}</Property>
            <Property label="Next Due"><a className="abc-link">{money(member.next_due)}</a></Property>
            <Property label="Late Fee">{money(0)}</Property>
            <Property label="Service Fee">{money(0)}</Property>
            <Property label="Total Next Due"><a className="abc-link">{money(totalNext)}</a></Property>
            <Property label="Total Past Due">{money(member.past_due)}</Property>
            <Property label="ABC Account">{member.status === 'expired' ? 'N/A' : 'Credit Card'}</Property>
            <Property label="Club Account">N/A</Property>
            <Property label="Last Sync Date" />
            <Property label="Sync Flag">No</Property>
            <Property label="Next Due Date">{member.status === 'expired' ? '' : nextMonth(now)}</Property>
            <Property label="Agreement Term">{member.status === 'expired' ? 'N/A' : 'Open'}</Property>
          </div>
        </section>
      </div>
    </div>
  )
}
