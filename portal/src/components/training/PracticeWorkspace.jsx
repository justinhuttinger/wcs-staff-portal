// One practice system on screen: the CRM look-alike or the front desk
// look-alike, with its own tab/nav state. Used for free play and missions.
import { useCallback, useReducer, useRef, useState } from 'react'
import CrmShell from './crm/CrmShell'
import Conversations from './crm/Conversations'
import AbcShell, { ComingSoon, ABC_TABS } from './abc/AbcShell'
import CheckInPanel from './abc/CheckInPanel'
import MemberPage from './abc/MemberPage'
import FindMember from './abc/FindMember'
import PointOfSale from './abc/PointOfSale'
import { cartReducer, emptyCart } from './abc/cart'
import { Blocker, Toasts, useToasts } from './abc/ui'

function CrmWorkspace({ state, dispatch }) {
  const [tab, setTab] = useState('conversations')
  return (
    <CrmShell active={tab} onNav={setTab}
      notice={tab === 'conversations' ? null : 'Not part of practice yet. Use Conversations.'}>
      <Conversations state={state} dispatch={dispatch} />
    </CrmShell>
  )
}

// Check-ins in time order (the seed feed is newest-first; live ones append).
const byTime = (state) => (state.checkins || []).map((c, i) => ({ ...c, i }))
  .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.i - b.i)
const latestCheckin = (state) => byTime(state).at(-1) || null

function AbcWorkspace({ state, dispatch, startTab = 'checkin' }) {
  const [tab, setTab] = useState(startTab)
  // Attended Check In shows the last member checked in (as ABC does on load).
  const [attended, setAttended] = useState(() => latestCheckin(state)?.member_id || null)
  const [viewing, setViewing] = useState(null) // Members tab: member picked in Find Member
  const [find, setFind] = useState(null) // { mode: 'checkin'|'select'|'view', prefill, onPick }
  const [blocked, setBlocked] = useState(false)
  const [fresh, setFresh] = useState(-1) // index of the card that fades in
  const [cart, cartDispatch] = useReducer(cartReducer, undefined, () => emptyCart())
  const { toasts, push, fade } = useToasts()
  const timer = useRef(null)

  // The grey page blocker for a "server round trip", then the change.
  const busy = useCallback((ms, fn) => {
    clearTimeout(timer.current)
    setBlocked(true)
    timer.current = setTimeout(() => { setBlocked(false); fn && fn() }, ms)
  }, [])

  const byId = (id) => (state.members || []).find(m => m.id === id) || null
  const lastVisit = (id, skipLatest) => {
    const list = byTime(state).filter(c => c.member_id === id)
    return (skipLatest ? list.at(-2) : list.at(-1))?.at || null
  }

  const checkIn = (m, via) => {
    setFind(null)
    setTab('checkin')
    busy(1000, () => {
      setFresh((state.checkins || []).length)
      dispatch({ type: 'check_in', member_id: m.id, via })
      setAttended(m.id)
    })
  }

  const openFind = (mode, prefill, onPick) => setFind({ mode, prefill: prefill || {}, onPick })

  const nav = (k) => {
    if (k === tab) return
    setTab(k)
    if (k === 'members') { setViewing(null); openFind('view', {}, (m) => { setFind(null); busy(600, () => setViewing(m.id)) }) }
    if (k === 'pos' || k === 'checkin') busy(k === 'pos' ? 1200 : 600)
  }

  let body
  if (tab === 'checkin') {
    const m = byId(attended)
    const current = latestCheckin(state)
    body = <MemberPage member={m} mode="attended" now={state.now || new Date().toISOString()} lastVisit={m ? lastVisit(m.id, current && current.member_id === m.id) : null} />
  } else if (tab === 'members') {
    const m = byId(viewing)
    body = m
      ? <MemberPage member={m} mode="view" now={state.now || new Date().toISOString()} lastVisit={lastVisit(m.id)} onCheckIn={() => checkIn(m, 'search')} />
      : null
  } else if (tab === 'pos') {
    body = (
      <PointOfSale state={state} cart={cart} cartDispatch={cartDispatch} busy={busy} toast={push}
        openFindMember={(mode, prefill, onPick) => openFind(mode, prefill, (m) => { setFind(null); onPick(m) })}
        completeSale={(sale) => dispatch({ type: 'complete_sale', ...sale })} />
    )
  } else {
    body = <ComingSoon title={ABC_TABS.find(t => t.key === tab)?.label} />
  }

  return (
    <AbcShell club={state.club} active={tab} onNav={nav}
      panel={(
        <CheckInPanel state={state} fresh={fresh}
          onBarcode={(m) => checkIn(m, 'barcode')}
          onFind={(prefill) => openFind('checkin', prefill, (m) => checkIn(m, 'search'))}
          onOpenMember={(id) => { setTab('checkin'); busy(600, () => setAttended(id)) }} />
      )}
      overlay={(
        <>
          {blocked && <Blocker />}
          {find && (
            <FindMember key={JSON.stringify(find.prefill) + find.mode} members={state.members || []} mode={find.mode === 'checkin' ? 'checkin' : 'select'}
              prefill={find.prefill} onPick={find.onPick} onClose={() => setFind(null)} />
          )}
          <Toasts toasts={toasts} fade={fade} />
        </>
      )}>
      {body}
    </AbcShell>
  )
}

export default function PracticeWorkspace({ system, state, dispatch, startTab }) {
  return system === 'abc'
    ? <AbcWorkspace state={state} dispatch={dispatch} startTab={startTab} />
    : <CrmWorkspace state={state} dispatch={dispatch} />
}
