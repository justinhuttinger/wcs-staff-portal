// More menu pages: Agreements (the ones written in this practice session),
// Leads and Prospects (the world's contacts) and Manage Employees.
import { useState } from 'react'
import { mdy, money } from './people'
import { EMPLOYEES } from './pos'

const AGR_STATUS = { hold: 'On Hold', pending_payment: 'Saved' }

function ListPage({ title, cols, rows, empty, q, setQ }) {
  const tpl = cols.map(c => c[1] || '1fr').join(' ')
  return (
    <div style={{ padding: '8px 39px' }}>
      <div className="abc-crumb" style={{ marginBottom: 8 }}>{title}</div>
      <div className="abc-card" style={{ padding: 16 }}>
        {setQ && <input className="abc-input" style={{ width: 280, marginBottom: 12 }} placeholder="Search" aria-label={`Search ${title}`} value={q} onChange={(e) => setQ(e.target.value)} />}
        <div className="md-table">
          <div className="md-tr md-th" style={{ gridTemplateColumns: tpl }}>{cols.map(c => <span key={c[0]}>{c[0].toUpperCase()}</span>)}</div>
          {rows.length === 0 && <div className="md-none">{empty}</div>}
          {rows.map((r, i) => <div key={i} className="md-tr" style={{ gridTemplateColumns: tpl }}>{r.map((v, j) => <span key={j}>{v}</span>)}</div>)}
        </div>
      </div>
    </div>
  )
}

const has = (q, ...xs) => !q.trim() || xs.some(x => String(x || '').toLowerCase().includes(q.trim().toLowerCase()))

export function MorePage({ page, state, onOpenMember }) {
  const [q, setQ] = useState('')
  if (page === 'Agreements') {
    const list = [...(state.agreements || [])].reverse().filter(a => has(q, a.first_name, a.last_name, a.agreement_number))
    return <ListPage title="Agreements" q={q} setQ={setQ} empty="No agreements written in this practice session yet. Use More, then New Agreement."
      cols={[['Agreement #', '140px'], ['Name'], ['Plan'], ['Due Today', '110px'], ['Status', '110px'], ['Date', '110px']]}
      rows={list.map(a => [a.agreement_number,
        a.member_id && (state.members || []).some(m => m.id === a.member_id) ? <a className="abc-link" onClick={() => onOpenMember(a.member_id)}>{a.first_name} {a.last_name}</a> : `${a.first_name} ${a.last_name}`,
        a.plan_name, money(a.due_today), AGR_STATUS[a.status] || a.status, mdy(a.at)])} />
  }
  if (page === 'Leads' || page === 'Prospects') {
    const list = (state.contacts || []).filter(c => has(q, c.first_name, c.last_name, c.phone, c.email))
    return <ListPage title={page} q={q} setQ={setQ} empty={`No ${page.toLowerCase()} in this practice world.`}
      cols={[['Name'], ['Phone', '160px'], ['Email'], ['Source', '140px']]}
      rows={list.map(c => [`${c.first_name} ${c.last_name}`, c.phone, c.email, (c.tags || [])[0] || 'Walk In'])} />
  }
  if (page === 'Manage Employees') {
    const list = EMPLOYEES.filter(e => has(q, e.name, e.department))
    return <ListPage title="Manage Employees" q={q} setQ={setQ} empty="No employees match."
      cols={[['Name'], ['Department'], ['Status', '120px']]}
      rows={list.map(e => [e.name, e.department, 'Active'])} />
  }
  return null
}
