// One practice system on screen: the CRM look-alike or the front desk
// look-alike, with its own tab/nav state. Used for free play and missions.
import { useCallback, useMemo, useReducer, useRef, useState } from 'react'
import CrmShell, { NotInPractice, navLabel } from './crm/CrmShell'
import Conversations from './crm/Conversations'
import Dashboard from './crm/Dashboard'
import ContactsList, { listFor } from './crm/ContactsList'
import ContactDetail from './crm/ContactDetail'
import GlobalSearch from './crm/GlobalSearch'
import { contactRows } from './crm/crmData'
import AbcShell, { ComingSoon, ABC_TABS } from './abc/AbcShell'
import CheckInPanel from './abc/CheckInPanel'
import ClubHome from './abc/ClubHome'
import MemberPage from './abc/MemberPage'
import FindMember from './abc/FindMember'
import PointOfSale from './abc/PointOfSale'
import { cartReducer, emptyCart } from './abc/cart'
import { Blocker, Toasts, useToasts } from './abc/ui'

const CONTACT_TABS = ['Smart Lists', 'Bulk Actions', 'Custom Fields', 'Tasks', 'Companies']
const CONV_TABS = ['Conversations', 'Manual Actions', 'Snippets', 'Trigger Links', 'Settings']

// Practice GHL: a small router over the copied screens. Page, list paging and
// search are local UI state; only real CRM actions go through dispatch.
function CrmWorkspace({ state, dispatch, startTab = 'dashboard' }) {
  const now = state.now || new Date().toISOString()
  const [route, setRoute] = useState({ page: startTab })
  const [bar, setBar] = useState(0)
  const [searching, setSearching] = useState(false)
  const [list, setListRaw] = useState({ view: 'all', q: '', page: 1, size: 20 })
  const [listLoad, setListLoad] = useState({ kind: 'first', key: 0 })
  const [seenList, setSeenList] = useState(false)
  const rows = useMemo(() => contactRows(state.contacts, state.conversations, now), [state.contacts, state.conversations, now])

  const go = useCallback((r) => { setRoute(r); setBar(b => b + 1) }, [])
  const setList = useCallback((fn, kind = 'rows') => { setListRaw(fn); setListLoad(l => ({ kind, key: l.key + 1 })) }, [])
  const toList = (kind) => {
    setListLoad(l => ({ kind: seenList ? kind : 'first', key: l.key + 1 }))
    setSeenList(true)
    go({ page: 'contacts' })
  }
  const onNav = (key) => { if (key === 'contacts') toList('back'); else go({ page: key }) }
  const openContact = (id, index, from = 'list', view = 'associations') => go({ page: 'contact', id, index, from, view })
  const openSearch = useCallback(() => setSearching(true), [])

  const filtered = useMemo(() => listFor(rows, list.view, list.q), [rows, list.view, list.q])
  let body
  let header = {}
  let active = route.page
  if (route.page === 'dashboard') {
    header = { short: true }
    body = <Dashboard state={state} />
  } else if (route.page === 'contacts' || route.page === 'contact') {
    header = { title: 'Contacts', tabs: CONTACT_TABS, activeTab: 'Smart Lists', whatsNew: true, onTab: (t) => { if (t === 'Smart Lists') toList('back') } }
    active = 'contacts'
    const row = route.page === 'contact' ? rows.find(r => r.contact.id === route.id) : null
    if (row) {
      const index = route.from === 'list' ? filtered.findIndex(r => r.contact.id === route.id) : -1
      const step = (d) => {
        const next = filtered[index + d]
        if (!next) return
        setListRaw(l => ({ ...l, page: Math.floor((index + d) / l.size) + 1 }))
        openContact(next.contact.id, index + d)
      }
      body = (
        <ContactDetail key={route.id} state={state} contact={row.contact} created={row.created} from={route.from}
          pager={index >= 0 ? { index, total: filtered.length, onPrev: () => step(-1), onNext: () => step(1) } : null}
          view={route.view} setView={(v) => setRoute(r => ({ ...r, view: v }))}
          onBack={() => toList('back')} dispatch={dispatch} />
      )
    } else {
      body = <ContactsList rows={rows} now={now} list={list} setList={setList} loadKind={listLoad.kind} loadKey={listLoad.key} onOpen={(id, i) => openContact(id, i)} />
    }
  } else if (route.page === 'conversations') {
    header = { title: 'Conversations', tabs: CONV_TABS, activeTab: 'Conversations' }
    body = <Conversations key={route.id || 'inbox'} state={state} dispatch={dispatch} initialId={route.id || null}
      onOpenContact={(id) => openContact(id, -1, 'conversations', 'associations')} />
  } else {
    header = { title: navLabel(route.page) }
    body = <NotInPractice label={navLabel(route.page)} />
  }

  return (
    <CrmShell active={active} onNav={onNav} onSearch={openSearch} header={header} barKey={bar}
      overlay={searching && (
        <GlobalSearch state={state} onClose={() => setSearching(false)}
          onGo={(g) => (g.conversation ? go({ page: 'conversations', id: g.id }) : openContact(g.id, -1, 'search', g.view))} />
      )}>
      {body}
    </CrmShell>
  )
}

// Check-ins in time order (the seed feed is newest-first; live ones append).
const byTime = (state) => (state.checkins || []).map((c, i) => ({ ...c, i }))
  .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.i - b.i)
const latestCheckin = (state) => byTime(state).at(-1) || null

// ABC opens on Club Home, as the real front desk does.
function AbcWorkspace({ state, dispatch, startTab = 'home' }) {
  const [tab, setTab] = useState(startTab)
  // Attended Check In shows the last member checked in (as ABC does on load).
  const [attended, setAttended] = useState(() => latestCheckin(state)?.member_id || null)
  const [viewing, setViewing] = useState(null) // Members tab: member picked in Find Member
  const [find, setFind] = useState(null) // { mode: 'checkin'|'select'|'view', prefill, onPick }
  const [blocked, setBlocked] = useState(false)
  const [fresh, setFresh] = useState(-1) // index of the card that fades in
  const [cart, cartDispatch] = useReducer(cartReducer, undefined, () => emptyCart())
  const [posItem, setPosItem] = useState(null) // Club Home item tile -> POS with it added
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
    if (k === 'pos' || k === 'checkin' || k === 'home') busy(k === 'pos' ? 1200 : 600)
  }
  // From Club Home: open a member on the Members tab.
  const openMember = (id) => { setFind(null); setTab('members'); busy(600, () => setViewing(id)) }

  let body
  if (tab === 'home') {
    body = (
      <ClubHome state={state} member={byId(attended)} onNav={nav} onOpenMember={openMember}
        onPickItem={(p) => { setPosItem({ id: p.id, n: Date.now() }); setTab('pos') }}
        onPosMember={(m) => { if (m) cartDispatch({ type: 'set_member', member_id: m.id }); nav('pos') }}
        onAddToEvent={(done) => openFind('select', {}, (m) => { setFind(null); busy(600, () => { done(); push(`${m.first_name} ${m.last_name} was added to the event.`, 'success') }) })} />
    )
  } else if (tab === 'checkin') {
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
      <PointOfSale key={posItem?.n || 'pos'} initialItemId={posItem?.id || null} state={state} cart={cart} cartDispatch={cartDispatch} busy={busy} toast={push}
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
          onOpenMember={(id) => { if (tab === 'home') busy(600, () => setAttended(id)); else { setTab('checkin'); busy(600, () => setAttended(id)) } }} />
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
    : <CrmWorkspace state={state} dispatch={dispatch} startTab={startTab} />
}
