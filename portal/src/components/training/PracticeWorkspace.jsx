// One practice system on screen: the CRM look-alike or the front desk
// look-alike, with its own tab/nav state. Used for free play and missions.
import { useCallback, useMemo, useReducer, useRef, useState } from 'react'
import CrmShell, { NotInPractice, navLabel } from './crm/CrmShell'
import { Snippets, TriggerLinks } from './crm/ConvTools'
import Conversations from './crm/Conversations'
import Dashboard from './crm/Dashboard'
import ContactsList, { listFor } from './crm/ContactsList'
import ContactDetail from './crm/ContactDetail'
import GlobalSearch from './crm/GlobalSearch'
import { contactRows } from './crm/crmData'
import AbcShell, { ComingSoon, ABC_TABS } from './abc/AbcShell'
import { MorePage } from './abc/MorePages'
import CheckInPanel from './abc/CheckInPanel'
import ClubHome from './abc/ClubHome'
import MemberDetails, { personal } from './abc/MemberDetails'
import AbcCalendar from './abc/Calendar'
import NewAgreement from './abc/NewAgreement'
import { AddNoteModal, CancelModal, CreateAlertModal, FreezeModal, PaymentModal, QuickEnrollModal } from './abc/MemberDialogs'
import MemberPage from './abc/MemberPage'
import FindMember from './abc/FindMember'
import PointOfSale from './abc/PointOfSale'
import Calendars from './crm/Calendars'
import { CallBar, ManualActionsList } from './crm/ManualActions'
import { nextInQueue } from './crm/manualActions'
import { cartReducer, emptyCart } from './abc/cart'
import { Blocker, Toasts, useToasts } from './abc/ui'

const CONTACT_TABS = ['Smart Lists', 'Bulk Actions', 'Custom Fields', 'Tasks', 'Companies']
const CONV_TABS = ['Conversations', 'Manual Actions', 'Snippets', 'Trigger Links', 'Settings']
const CAL_TABS = ['Calendar View', 'Appointment List View', 'Calendar Settings']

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
  const convTab = (t) => { const page = { Conversations: 'conversations', 'Manual Actions': 'manual', Snippets: 'snippets', 'Trigger Links': 'trigger_links' }[t]; if (page) go({ page }) }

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
  } else if (route.page === 'manual' || route.page === 'manual_run') {
    header = { title: 'Conversations', tabs: CONV_TABS, activeTab: 'Manual Actions', onTab: convTab }
    active = 'conversations'
    const next = route.page === 'manual_run' ? nextInQueue(state.manual_actions, route.queue, route.i) : null
    const row = next && rows.find(r => r.contact.id === next.action.contact_id)
    if (next && row) {
      const left = route.queue.slice(next.index).filter(id => state.manual_actions.find(a => a.id === id)?.status === 'pending').length
      body = (
        <div className="gx-ma-run">
          <CallBar key={next.action.id} action={next.action} contact={row.contact} left={left} dispatch={dispatch}
            onLogged={() => go({ ...route, i: next.index + 1 })} onExit={() => go({ page: 'manual' })} />
          <ContactDetail key={row.contact.id} state={state} contact={row.contact} created={row.created} from="manual_actions"
            view={'view' in route ? route.view : 'notes'} setView={(v) => setRoute(r => ({ ...r, view: v }))}
            onBack={() => go({ page: 'manual' })} dispatch={dispatch} />
        </div>
      )
    } else {
      body = <ManualActionsList state={state} dispatch={dispatch} onStart={(queue) => go({ page: 'manual_run', queue, i: 0 })} />
    }
  } else if (route.page === 'conversations') {
    header = { title: 'Conversations', tabs: CONV_TABS, activeTab: 'Conversations', onTab: convTab }
    body = <Conversations key={route.id || 'inbox'} state={state} dispatch={dispatch} initialId={route.id || null}
      onOpenContact={(id) => openContact(id, -1, 'conversations', 'associations')} />
  } else if (route.page === 'snippets' || route.page === 'trigger_links') {
    const snip = route.page === 'snippets'
    header = { title: 'Conversations', tabs: CONV_TABS, activeTab: snip ? 'Snippets' : 'Trigger Links', onTab: convTab }
    active = 'conversations'
    body = snip ? <Snippets state={state} dispatch={dispatch} /> : <TriggerLinks state={state} dispatch={dispatch} />
  } else if (route.page === 'calendars') {
    const calTab = route.tab || 'Calendar View'
    header = { title: 'Calendars', tabs: CAL_TABS, activeTab: calTab, onTab: (t) => go({ page: 'calendars', tab: t }) }
    body = <Calendars key={calTab} state={state} dispatch={dispatch} now={now} tab={calTab} onOpenContact={(id) => openContact(id, -1, 'calendars', 'associations')} />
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
  const [morePage, setMorePage] = useState(null)
  // Attended Check In / Club Home show the last member checked in (as ABC does).
  const [attended, setAttended] = useState(() => latestCheckin(state)?.member_id || null)
  const [viewing, setViewing] = useState(null) // Members tab: member picked in Find Member
  const [detailTab, setDetailTab] = useState('Dashboard')
  const [calMember, setCalMember] = useState(null) // Calendar opened for a member
  const [find, setFind] = useState(null) // { mode: 'checkin'|'select'|'view', prefill, onPick }
  const [dialog, setDialog] = useState(null) // { kind, member_id }
  const [blocked, setBlocked] = useState(false)
  const [fresh, setFresh] = useState(-1) // index of the card that fades in
  const [cart, cartDispatch] = useReducer(cartReducer, undefined, () => emptyCart())
  const [posItem, setPosItem] = useState(null) // an item tile -> POS with it added
  const [agreementKey, setAgreementKey] = useState(0) // a fresh New Agreement after each save
  const [agreementFor, setAgreementFor] = useState(null) // { person, mode } for Convert / Rewrite
  const { toasts, push, fade } = useToasts()
  const timer = useRef(null)
  const now = state.now || new Date().toISOString()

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
    if (k === 'more') setMorePage(null)
    if (k === tab) return
    setTab(k)
    if (k === 'members') { setViewing(null); openFind('view', {}, (m) => { setFind(null); busy(600, () => { setDetailTab('Dashboard'); setViewing(m.id) }) }) }
    if (k === 'calendar') setCalMember(null)
    if (k === 'pos' || k === 'checkin' || k === 'home' || k === 'calendar') busy(k === 'pos' ? 1200 : 600)
  }
  const openMember = (id, t = 'Dashboard') => { setFind(null); setTab('members'); setDetailTab(t); busy(600, () => setViewing(id)) }
  const toPos = (m, item) => {
    if (m) cartDispatch({ type: 'set_member', member_id: m.id })
    if (item) setPosItem({ id: item.id, n: Date.now() })
    setTab('pos'); busy(1200)
  }
  const enroll = (m, e) => {
    dispatch({ type: 'enroll_event', member_id: m.id, event_id: e.id, name: e.name, start: e.at })
    push(`${m.first_name} ${m.last_name} was enrolled in ${e.name}.`, 'success')
  }

  // One entry point for every member button, wherever it is on screen.
  const act = (kind, m, extra) => {
    if (!m) return
    if (kind === 'pos') return toPos(m, extra)
    if (kind === 'calendar') { setCalMember(m.id); setTab('calendar'); busy(600); return }
    if (kind === 'details') return openMember(m.id, extra || 'Dashboard')
    if (kind === 'convert' || kind === 'rewrite') { setAgreementFor({ person: agreementPerson(m), mode: kind }); setAgreementKey(k => k + 1); setTab('agreement'); busy(900); return }
    if (kind === 'udf') { busy(500, () => { dispatch({ type: 'set_member_udf', member_id: m.id, fields: extra }); push('User defined fields saved.', 'success') }); return }
    setDialog({ kind, member_id: m.id })
  }
  const closeDialog = () => setDialog(null)
  const dm = dialog ? byId(dialog.member_id) : null
  const done = (fn, msg) => { closeDialog(); busy(700, () => { fn(); if (msg) push(msg, 'success') }) }
  let dialogEl = null
  if (dm) {
    const id = dm.id
    if (dialog.kind === 'alert') dialogEl = <CreateAlertModal member={dm} onClose={closeDialog} onSave={(a) => done(() => dispatch({ ...a, type: 'add_member_alert', member_id: id }), 'Alert saved.')} />
    if (dialog.kind === 'note') dialogEl = <AddNoteModal onClose={closeDialog} onSave={(text) => done(() => dispatch({ type: 'add_member_note', member_id: id, text }), 'Note added.')} />
    if (dialog.kind === 'enroll') dialogEl = <QuickEnrollModal member={dm} members={state.members} now={now} onClose={closeDialog} onSave={(e) => done(() => enroll(dm, e))} />
    if (dialog.kind === 'freeze') dialogEl = <FreezeModal member={dm} now={now} onClose={closeDialog} onSave={(f) => done(() => dispatch({ ...f, type: 'freeze_member', member_id: id }), 'Membership frozen.')} />
    if (dialog.kind === 'cancel') dialogEl = <CancelModal member={dm} now={now} onClose={closeDialog} onSave={(c) => done(() => dispatch({ ...c, type: 'cancel_member', member_id: id }), 'Membership cancelled.')} />
    if (dialog.kind === 'pay') dialogEl = <PaymentModal member={dm} onClose={closeDialog} onSave={(p) => done(() => dispatch({ ...p, type: 'take_payment', member_id: id }), 'Payment applied.')} />
  }

  let body
  if (tab === 'home') {
    body = (
      <ClubHome state={state} member={byId(attended)} act={act} onNav={nav} onOpenMember={(id) => openMember(id)}
        onPickItem={(p) => toPos(null, p)}
        onAddToEvent={(e) => openFind('select', {}, (m) => { setFind(null); busy(600, () => enroll(m, e)) })} />
    )
  } else if (tab === 'checkin') {
    const m = byId(attended)
    const current = latestCheckin(state)
    body = <MemberPage member={m} mode="attended" now={now} act={act} onDismissAlert={(mm, index) => dispatch({ type: 'dismiss_member_alert', member_id: mm.id, index })}
      lastVisit={m ? lastVisit(m.id, current && current.member_id === m.id) : null} />
  } else if (tab === 'members') {
    const m = byId(viewing)
    body = m
      ? <MemberDetails member={m} state={state} act={act} now={now} tab={detailTab} setTab={setDetailTab} onBack={() => { setViewing(null); openFind('view', {}, (x) => { setFind(null); busy(600, () => { setDetailTab('Dashboard'); setViewing(x.id) }) }) }} />
      : null
  } else if (tab === 'pos') {
    body = (
      <PointOfSale key={posItem?.n || 'pos'} initialItemId={posItem?.id || null} state={state} cart={cart} cartDispatch={cartDispatch} busy={busy} toast={push}
        openFindMember={(mode, prefill, onPick) => openFind(mode, prefill, (m) => { setFind(null); onPick(m) })}
        completeSale={(sale) => dispatch({ ...sale, type: 'complete_sale' })} onOpenMember={(id) => openMember(id)} />
    )
  } else if (tab === 'calendar') {
    body = <AbcCalendar state={state} now={now} member={byId(calMember)} setMember={(m) => setCalMember(m ? m.id : null)}
      openFind={(onPick) => openFind('select', {}, (m) => { setFind(null); onPick(m) })}
      onEnroll={enroll} dispatch={dispatch} toast={push} busy={busy} onOpenMember={(id) => openMember(id)} />
  } else if (tab === 'agreement') {
    body = <NewAgreement key={agreementKey} state={state} now={now} toast={push} busy={busy}
      person={agreementFor?.person || null} mode={agreementFor?.mode || 'new'}
      onCheckIn={() => nav('checkin')}
      onOpenFind={(prefill) => openFind('view', prefill, (m) => { setFind(null); openMember(m.id) })}
      onSaved={(a, pay) => {
        setAgreementFor(null)
        if (!pay) { dispatch({ type: 'new_agreement', agreement: a, pay: false }); setAgreementKey(k => k + 1); return }
        const n = (state.agreements || []).length + 1
        const stamp = Date.now()
        const member_id = a.member_id || `new-member-${n}-${stamp}`
        // One POS item per amount due today (Dues Payment, Enrollment Fee),
        // with the sales person's commission already on them.
        const product_items = (a.due_lines || []).map((l, i) => ({ id: `agreement-item-${n}-${i}-${stamp}`, name: l.name, price: l.amount }))
        const product_id = product_items[0]?.id || `agreement-item-${n}-${stamp}`
        dispatch({ type: 'new_agreement', agreement: { ...a, member_id, product_id, product_items }, pay: true })
        setAgreementKey(k => k + 1)
        cartDispatch({ type: 'clear' })
        cartDispatch({ type: 'set_member', member_id })
        const commissions = a.sales_person ? [{ employee: a.sales_person, pct: 100 }] : []
        for (const it of product_items) cartDispatch({ type: 'add_item', product_id: it.id, commissions })
        setPosItem({ id: null, n: stamp }) // a fresh register showing the cart
        setTab('pos')
        push(`Agreement saved. ${a.first_name} ${a.last_name} is ready to pay in Point Of Sale.`, 'success')
      }} />
  } else if (tab === 'more') {
    body = morePage
      ? <MorePage page={morePage} state={state} onOpenMember={(id) => { setMorePage(null); openMember(id) }} />
      : <MoreMenu onPick={(i) => {
        if (i === 'New Agreement') { setAgreementFor(null); setAgreementKey(k => k + 1); setTab('agreement'); busy(800); return }
        if (i === 'Manage Members') { nav('members'); return }
        busy(500, () => setMorePage(i))
      }} />
  } else {
    body = <ComingSoon title={ABC_TABS.find(t => t.key === tab)?.label} />
  }

  return (
    <AbcShell club={state.club} active={tab === 'agreement' ? 'more' : tab} onNav={nav} onNewAgreement={() => { setFind(null); setAgreementFor(null); setAgreementKey(k => k + 1); setTab('agreement'); busy(800) }}
      panel={(
        <CheckInPanel state={state} fresh={fresh}
          onBarcode={(m) => checkIn(m, 'barcode')}
          onFind={(prefill) => openFind('checkin', prefill, (m) => checkIn(m, 'search'))}
          onOpenMember={(id) => { if (tab === 'home') busy(600, () => setAttended(id)); else { setTab('checkin'); busy(600, () => setAttended(id)) } }} />
      )}
      overlay={(
        <>
          {blocked && <Blocker />}
          {dialogEl}
          {find && (
            <FindMember key={JSON.stringify(find.prefill) + find.mode} members={state.members || []} mode={find.mode}
              prefill={find.prefill} onPick={find.onPick} onView={(m) => openMember(m.id)} onClose={() => setFind(null)} />
          )}
          <Toasts toasts={toasts} fade={fade} />
        </>
      )}>
      {body}
    </AbcShell>
  )
}

// Who a Convert / Rewrite agreement starts with: the person's own details.
function agreementPerson(m) {
  const p = personal(m)
  const [street, city] = String(p.address || '').split(',').map(x => x.trim())
  return { id: m.id, first_name: m.first_name, last_name: m.last_name, email: p.email, phone: p.phone, street: street || '', city: city || '' }
}

// More: the menu ABC opens from the More tab.
function MoreMenu({ onPick }) {
  const groups = [['Members', ['New Agreement', 'Agreements', 'Manage Members']], ['Sales', ['Leads', 'Prospects']], ['Employees', ['Manage Employees']]]
  return (
    <div className="abc-more">
      {groups.map(([g, items]) => (
        <div key={g}><h4>{g}</h4>{items.map(i => <a key={i} className="abc-link" onClick={() => onPick(i)}>{i}</a>)}</div>
      ))}
    </div>
  )
}

export default function PracticeWorkspace({ system, state, dispatch, startTab }) {
  return system === 'abc'
    ? <AbcWorkspace state={state} dispatch={dispatch} startTab={startTab} />
    : <CrmWorkspace state={state} dispatch={dispatch} startTab={startTab} />
}
