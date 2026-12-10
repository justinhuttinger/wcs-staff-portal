// Members tab: the "Find Member" search (last/first name, barcode, agreement,
// birth year) with the results grid. Clicking a row opens the member.
import { useState } from 'react'

const FIELDS = [
  ['last', 'Last Name'], ['first', 'First Name'], ['barcode', 'Barcode'], ['agreement', 'Agreement #'],
  ['phone', 'Primary Phone'], ['email', 'Email'], ['state', 'State'], ['year', 'Birth Year'],
]
const STATUS = { active: 'Active', past_due: 'Past Due', frozen: 'Frozen', expired: 'Expired' }

export function filterMembers(members, f) {
  const has = (v) => String(v || '').trim().toLowerCase()
  const q = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, has(v)]))
  if (!q.last && !q.first && !q.barcode && !q.agreement && !q.year) return null
  return members.filter(m =>
    (!q.last || m.last_name.toLowerCase().startsWith(q.last)) &&
    (!q.first || m.first_name.toLowerCase().startsWith(q.first)) &&
    (!q.barcode || m.barcode === q.barcode) &&
    (!q.agreement || m.agreement_number === q.agreement) &&
    (!q.year || String(m.birth_year) === q.year))
}

export default function FindMember({ members, onOpen }) {
  const [form, setForm] = useState({})
  const [rows, setRows] = useState(null)
  const search = () => setRows(filterMembers(members, form))

  return (
    <div className="p-6">
      <div className="bg-white rounded-lg p-6">
        <h3 className="text-[18px] text-center mb-4">Find Member</h3>
        <div className="grid grid-cols-[repeat(4,minmax(0,1fr))_auto] gap-x-6 gap-y-3 items-end">
          {FIELDS.map(([k, label], i) => (
            <label key={k} className="block" style={{ gridColumn: (i % 4) + 1, gridRow: Math.floor(i / 4) + 1 }}>
              <span className="block text-[13px] mb-1">{label}</span>
              <input value={form[k] || ''} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') search() }}
                className="w-full rounded border border-[#bdbdbd] px-3 py-2 outline-none focus:border-[#1976d2]" />
            </label>
          ))}
          <button type="button" onClick={search} style={{ gridColumn: 5, gridRow: 1 }}
            className="px-6 py-2.5 rounded bg-[#1b1b1b] text-white font-medium">Search</button>
          <span style={{ gridColumn: 5, gridRow: 2 }} className="text-[#1565c0] underline text-center pb-2">Advanced</span>
        </div>
        <div className="mt-5 grid grid-cols-[2fr_1.4fr_1fr_1.3fr_1fr_1fr] px-3 py-2 text-[12px] text-[#616161] uppercase border-b border-[#e0e0e0]">
          <span>Name ({rows ? rows.length : 0})</span><span>Agreement #</span><span>Birth Year</span><span>Membership Type</span><span>Barcode</span><span>Status/Reason</span>
        </div>
        <div className="min-h-[260px]">
          {!rows || rows.length === 0 ? (
            <div className="grid place-items-center h-[260px] text-[22px] text-[#757575]">No Rows To Show</div>
          ) : rows.map(m => (
            <button key={m.id} type="button" onClick={() => onOpen(m.id)}
              className="w-full text-left grid grid-cols-[2fr_1.4fr_1fr_1.3fr_1fr_1fr] px-3 py-2.5 border-b border-[#f0f0f0] hover:bg-[#f5f5f5]">
              <span className="text-[#1565c0]">{m.last_name}, {m.first_name}</span>
              <span>{m.agreement_number}</span><span>{m.birth_year}</span><span>{m.membership_type}</span><span>{m.barcode}</span>
              <span className={m.status === 'active' ? '' : 'text-[#c62828]'}>{STATUS[m.status] || m.status}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
