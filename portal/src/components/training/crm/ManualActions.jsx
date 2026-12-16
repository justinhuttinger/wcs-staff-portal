// Practice GHL Manual Actions (Conversations > Manual Actions).
// The list page is copied from GHL's help screenshots (HiRise design). The
// workflow chip bar, the call script banner and the Log call buttons are the
// club's own custom JS on top of GHL, so they are reproduced here too.
// "Let's Start" works the queue: it opens each contact's page and dials, the
// script shows across the top, and Log call records the outcome and moves on.
import { useEffect, useMemo, useState } from 'react'
import { Icon } from './icons'
import { Avatar, Menu } from './ui'
import { ME, fullName } from './crmData'
import { clubParts } from '../sim/clubTime'
import { CALL_OUTCOMES } from '../sim/store'
import PracticeCall from './PracticeCall'
import { getCallsConfig } from './callsConfig'
import { callScript, contactLabel, pendingActions, workflowChips } from './manualActions'

const PAGE = 20
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function dateAdded(iso) {
  const { date, time } = clubParts(iso)
  const [y, m, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  return `${String(d).padStart(2, '0')} ${MON[m - 1]} ${y} / ${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const assigneeName = (a) => (a.assigned_to === 'me' ? ME.name : '')

function Drop({ icon, placeholder, value, label, options, onPick, width = 290 }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="gx-ddw">
      <button type="button" className="gx-mad" style={{ width }} onClick={() => setOpen(o => !o)}>
        {icon && <Icon n="search" size={18} />}
        <span className={`trunc${value === 'all' && placeholder ? ' ph' : ''}`}>{value === 'all' && placeholder ? placeholder : label}</span>
        <Icon n="chevD" size={18} />
      </button>
      {open && <Menu options={options} value={value} width={width} style={{ top: 44, left: 0, padding: '4px 0', maxHeight: 320, overflowY: 'auto' }}
        onPick={(v) => { onPick(v); setOpen(false) }} onClose={() => setOpen(false)} />}
    </span>
  )
}

export function ManualActionsList({ state, dispatch, onStart }) {
  const [workflow, setWorkflow] = useState('all')
  const [assignee, setAssignee] = useState('all')
  const [page, setPage] = useState(1)
  const [sel, setSel] = useState(() => new Set())
  const byId = useMemo(() => Object.fromEntries((state.contacts || []).map(c => [c.id, c])), [state.contacts])
  const list = pendingActions(state.manual_actions, { workflow, assignee })
  const chips = workflowChips(state.manual_actions)
  const pages = Math.max(1, Math.ceil(list.length / PAGE))
  const p = Math.min(page, pages)
  const rows = list.slice((p - 1) * PAGE, p * PAGE)
  const pickWf = (w) => { setWorkflow(w); setPage(1); setSel(new Set()) }
  const allOn = rows.length > 0 && rows.every(a => sel.has(a.id))
  const toggle = (id) => setSel(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <div className="gx-ma">
      <div className="gx-ma-hd">
        <div>
          <h1>Manual Actions</h1>
          <p>Manual Actions are tasks that require you to manually place calls or send SMS messages to contacts.</p>
        </div>
        <button type="button" className="ghl-btn pri" disabled={!list.length} onClick={() => onStart(list.map(a => a.id))}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M6 4l14 8-14 8V4z" /></svg>
          Let&apos;s Start
        </button>
      </div>
      {chips.length > 0 && (
        <div className="gx-ma-chips" role="tablist" aria-label="Workflows">
          <button type="button" className={workflow === 'all' ? 'on' : ''} onClick={() => pickWf('all')}>All <span>{pendingActions(state.manual_actions).length}</span></button>
          {chips.map(c => (
            <button key={c.workflow} type="button" className={workflow === c.workflow ? 'on' : ''} onClick={() => pickWf(c.workflow)}>{c.workflow} <span>{c.count}</span></button>
          ))}
        </div>
      )}
      <div className="gx-ma-card">
        <div className="gx-ma-f">
          <Drop value="workflows" label="Workflows" options={[{ value: 'workflows', label: 'Workflows' }]} onPick={() => {}} />
          <Drop icon placeholder="Select Workflow" value={workflow} label={workflow}
            options={[{ value: 'all', label: 'All' }, ...chips.map(c => ({ value: c.workflow, label: c.workflow }))]} onPick={pickWf} />
          <Drop icon placeholder="Select Assignee" value={assignee} label={assignee === 'me' ? ME.name : 'Unassigned'}
            options={[{ value: 'all', label: 'All' }, { value: 'me', label: ME.name }, { value: 'none', label: 'Unassigned' }]}
            onPick={(v) => { setAssignee(v); setPage(1) }} />
        </div>
        {list.length === 0 ? (
          <div className="gx-ma-empty">
            <span><Icon n="check" size={28} sw={2.5} /></span>
            <b>Good Work!</b>
            You have no pending tasks
          </div>
        ) : (
          <table className="gx-ma-t">
            <thead>
              <tr>
                <th className="cb"><input type="checkbox" aria-label="Select all" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(rows.map(a => a.id)))} /></th>
                <th>Contacts</th><th>Campaign/Workflow</th><th>Assigned To</th><th>Type</th><th>Status</th><th>Date Added</th><th />
              </tr>
            </thead>
            <tbody>
              {rows.map(a => {
                const c = byId[a.contact_id]
                return (
                  <tr key={a.id} data-action={a.id}>
                    <td className="cb"><input type="checkbox" aria-label={`Select ${contactLabel(c)}`} checked={sel.has(a.id)} onChange={() => toggle(a.id)} /></td>
                    <td><span className="gx-ma-c">{c && <Avatar contact={c} size={28} font={11} />}{contactLabel(c)}</span></td>
                    <td>{a.workflow}</td>
                    <td>{a.assigned_to === 'me' && <span className="gx-ma-c"><Avatar text={ME.initials} name={ME.name} size={26} font={10} />{assigneeName(a)}</span>}</td>
                    <td>{a.type === 'sms' ? 'SMS' : 'Call'}</td>
                    <td>Yet To Start</td>
                    <td>{dateAdded(a.created_at)}</td>
                    <td><button type="button" className="gx-ma-del" aria-label={`Delete ${contactLabel(c)}`} title="Delete" onClick={() => dispatch({ type: 'complete_manual_action', action_id: a.id })}><Icon n="trash" size={18} /></button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        <div className="gx-ma-pg">
          <button type="button" disabled={p <= 1} onClick={() => setPage(p - 1)}>Previous</button>
          <button type="button" disabled={p >= pages} onClick={() => setPage(p + 1)}>Next</button>
        </div>
      </div>
    </div>
  )
}

const clock = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

// The bar across the top during a "Let's Start" run: dialer, call script and
// Log call. Keyed by action id, so each new call starts dialling afresh.
export function CallBar({ action, contact, left, dispatch, onLogged, onExit }) {
  const [phase, setPhase] = useState('dialling')
  const [secs, setSecs] = useState(0)
  const [showScript, setShowScript] = useState(true)
  // With AI calls on, Let's Start rings each contact's AI lead straight away,
  // like GHL's power dialer. Otherwise it's the simulated dial + Log call.
  const [voice, setVoice] = useState(null)
  useEffect(() => { let on = true; getCallsConfig().then(c => on && setVoice(!!c.enabled)); return () => { on = false } }, [])
  useEffect(() => {
    if (voice !== false || phase === 'ended') return undefined
    const t = setInterval(() => setSecs(s => s + 1), 1000)
    const c = phase === 'dialling' ? setTimeout(() => { setPhase('connected'); setSecs(0) }, 2500) : null
    return () => { clearInterval(t); if (c) clearTimeout(c) }
  }, [phase, voice])
  const script = callScript(action.workflow, contact, ME)
  const log = (outcome, note) => {
    dispatch({ type: 'log_call', contact_id: contact.id, action_id: action.id, outcome, note })
    onLogged(outcome)
  }
  return (
    <div className="gx-cb">
      <div className="gx-cb-row">
        {voice === false ? (
          <span className={`gx-dial ${phase}`}>
            <Avatar contact={contact} size={26} font={10} />
            <b className="trunc">{fullName(contact) || contact.phone}</b>
            <span>{phase === 'dialling' ? 'Dialling…' : phase === 'connected' ? clock(secs) : 'Call ended'}</span>
            {phase !== 'ended' && <button type="button" aria-label="Hang up" onClick={() => setPhase('ended')}><Icon n="phone" size={14} /></button>}
          </span>
        ) : (
          <span className="gx-dial connected">
            <Avatar contact={contact} size={26} font={10} />
            <b className="trunc">{fullName(contact) || contact.phone}</b>
          </span>
        )}
        <span className="gx-cb-wf">{action.workflow}</span>
        <span className="sp" />
        {voice === false && (
          <span className="gx-cb-log">
            <b>Log call</b>
            {CALL_OUTCOMES.map(o => (
              <button key={o} type="button" className={o === 'Not Interested' ? 'ni' : o === 'Answer' ? 'an' : ''} onClick={() => log(o)}>{o}</button>
            ))}
          </span>
        )}
        {voice && <button type="button" className="gx-cb-skip" onClick={() => { dispatch({ type: 'skip_manual_action', action_id: action.id }); onLogged('skip') }}>Skip</button>}
        <span className="gx-cb-left">{left} left</span>
        <button type="button" className="gx-cb-x" onClick={onExit}>Exit queue</button>
      </div>
      {script ? (
        <div className={`gx-cb-script${showScript ? '' : ' min'}`}>
          <button type="button" onClick={() => setShowScript(v => !v)}>{showScript ? 'Hide script' : 'Show script'}</button>
          {showScript && <p>{script}</p>}
        </div>
      ) : null}
      {voice && <PracticeCall key={action.id} autoDial contact={contact} onClose={onExit}
        onLog={(outcome, note) => dispatch({ type: 'log_call', contact_id: contact.id, action_id: action.id, outcome, note })}
        onNext={() => onLogged('Answer')} />}
    </div>
  )
}
