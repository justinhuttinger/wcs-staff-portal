// "Find Member" dialog (opened over the whole window, as in ABC). Search runs
// on Enter in any field or the Search button, ANDing every filled field. Up
// to 100 rows; the pinned right column says "Check In" (from Club Check In),
// "Select" (from Point Of Sale and other pickers) or "Manage" (from the
// Members tab: opens the member).
import { useEffect, useRef, useState } from 'react'
import { Modal, Button, Loading } from './ui'
import { Glyph, NoPhoto, SortUp } from './icons'
import { fakeBirthdate, fakePhone } from './pos'

const FIELDS = [
  ['last', 'Last Name'], ['first', 'First Name'], ['barcode', 'Barcode'], ['agreement', 'Agreement #'],
  ['phone', 'Primary Phone'], ['email', 'Email'], ['state', 'State'], ['year', 'Birth Year'],
]
const STATUS = { active: 'OK', past_due: 'OK', frozen: 'Freeze / Member Request', expired: 'Expired', prospect: 'Expired', cancelled: 'Cancelled' }
const MAX_ROWS = 100
const ACTIONS = { checkin: 'Check In', select: 'Select', view: 'Manage' }
const COLS = [
  ['NAME', 239], ['AGREEMENT #', 110], ['PRIMARY PHONE', 126], ['BIRTHDATE', 89],
  ['MEMBERSHIP TYPE', 136], ['BARCODE', 150], ['STATUS/REASON', 153],
]
const digits = (s) => String(s || '').replace(/\D/g, '')

export function filterMembers(members, f) {
  const has = (v) => String(v || '').trim().toLowerCase()
  const q = Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, has(v)]))
  if (!Object.values(q).some(Boolean)) return null
  return members.filter(m =>
    (!q.last || m.last_name.toLowerCase().startsWith(q.last)) &&
    (!q.first || m.first_name.toLowerCase().startsWith(q.first)) &&
    (!q.barcode || String(m.barcode).toLowerCase().startsWith(q.barcode)) &&
    (!q.agreement || String(m.agreement_number || '').toLowerCase().startsWith(q.agreement)) &&
    (!q.phone || digits(fakePhone(m.id)).includes(digits(q.phone))) &&
    (!q.email || `${m.first_name}.${m.last_name}@example.com`.toLowerCase().includes(q.email)) &&
    (!q.state || q.state === 'or' || q.state === 'oregon') &&
    (!q.year || String(m.birth_year) === q.year))
    .sort((a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name))
}

export default function FindMember({ members, mode, prefill, onPick, onView, onClose }) {
  const [form, setForm] = useState(() => ({ ...(prefill || {}) }))
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const [maxAlert, setMaxAlert] = useState(false)
  const firstInput = useRef(null)
  const timer = useRef(null)

  const search = (f = form) => {
    const found = filterMembers(members, f)
    if (!found) return
    setBusy(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setBusy(false)
      setRows(found.slice(0, MAX_ROWS))
      setMaxAlert(found.length >= MAX_ROWS)
    }, 700)
  }
  useEffect(() => {
    firstInput.current?.focus()
    if (prefill && Object.values(prefill).some(v => String(v || '').trim())) search(prefill)
    return () => clearTimeout(timer.current)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const action = ACTIONS[mode] || 'Select'
  const n = rows ? rows.length : 0

  return (
    <Modal title="Find Member" scope="window" width={1140} onClose={onClose}
      style={{ position: 'fixed', top: 25, left: 'calc(50vw - 570px)', height: 'min(840px, calc(100vh - 49px))' }}>
      <div style={{ padding: '0 5px 0 16px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 224px) 94px', columnGap: 23.7, rowGap: 0, padding: '0 12px', marginTop: 11 }}>
          {FIELDS.map(([k, label], i) => (
            <label key={k} style={{ gridColumn: (i % 4) + 1, gridRow: Math.floor(i / 4) + 1, display: 'block', height: 61 }}>
              <span className="abc-label">{label}</span>
              <input ref={i === 0 ? firstInput : null} className="abc-input" value={form[k] || ''} autoComplete="off"
                onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search() } }} />
            </label>
          ))}
          <div style={{ gridColumn: 5, gridRow: 1, paddingTop: 18 }}>
            <Button kind="primary" onClick={() => search()} style={{ width: 94 }}>Search</Button>
          </div>
          <div style={{ gridColumn: 5, gridRow: 2, paddingTop: 22 }}>
            <a className="abc-link" style={{ fontSize: 14, lineHeight: '24px', whiteSpace: 'nowrap' }}>Advanced</a>
          </div>
        </div>

        <div style={{ margin: '12px 12px 0', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <div className="abc-grid-head" style={{ height: 41, flex: 'none', paddingRight: 11 }}>
            {COLS.map(([label, w], i) => (
              <div key={label} className="abc-gh" style={{ width: w }}>
                {i === 0 ? <>NAME ({n})<SortUp /></> : label}
              </div>
            ))}
            <div className="abc-gh abc-pinned" style={{ width: 81, height: '100%' }} />
          </div>
          <div className="abc-scroll" style={{ flex: 1, minHeight: 0 }}>
            {!rows || rows.length === 0 ? <div className="abc-norows">No Rows To Show</div> : rows.map(m => (
              <div key={m.id} className="abc-grow" style={{ minHeight: 50 }}>
                <div className="abc-gc" style={{ width: 239 }}>
                  <NoPhoto size={32} />
                  <Glyph name="info" size={20} color="#0073BA" style={{ margin: '0 5px', cursor: 'pointer' }} onClick={() => (onView || onPick)(m)} />
                  <a className="abc-link" onClick={() => (onView || onPick)(m)}>{m.first_name} {m.last_name}</a>
                </div>
                <div className="abc-gc" style={{ width: 110 }}>{m.agreement_number}</div>
                <div className="abc-gc" style={{ width: 126 }}>{fakePhone(m.id)}</div>
                <div className="abc-gc" style={{ width: 89 }}>{fakeBirthdate(m)}</div>
                <div className="abc-gc" style={{ width: 136 }}>{m.membership_type}</div>
                <div className="abc-gc" style={{ width: 150 }}>
                  <a className="abc-link" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.barcode}</a>
                </div>
                <div className="abc-gc" style={{ width: 153 }}>{STATUS[m.status] || 'OK'}</div>
                <div className="abc-gc abc-pinned" style={{ width: 81, paddingLeft: 8 }}>
                  <a className="abc-link" onClick={() => onPick(m)}>{action}</a>
                </div>
              </div>
            ))}
          </div>
          {busy && <div style={{ position: 'absolute', left: '50%', top: '45%', transform: 'translate(-50%, -50%)' }}><Loading /></div>}
        </div>

        {maxAlert && (
          <div className="abc-alert-danger" style={{ margin: '16px 12px 0', height: 30, display: 'flex', alignItems: 'center' }}>
            <Glyph name="info" size={20} color="#611A15" style={{ position: 'absolute', left: 8 }} />
            <div style={{ margin: '0 28px' }}>Maximum number of rows returned. Please refine your search.</div>
            <button type="button" onClick={() => setMaxAlert(false)} aria-label="Dismiss"
              style={{ position: 'absolute', right: 4, background: 'none', border: 0, padding: 0, display: 'flex', cursor: 'pointer', color: '#611A15' }}>
              <Glyph name="crossSmall" size={20} />
            </button>
          </div>
        )}
      </div>
      <div style={{ padding: '12px 28px 24px', flex: 'none' }} />
    </Modal>
  )
}
