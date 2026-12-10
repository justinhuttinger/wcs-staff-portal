// One practice system on screen: the CRM look-alike or the front desk
// look-alike, with its own tab/nav state. Used for free play and missions.
import { useState } from 'react'
import CrmShell from './crm/CrmShell'
import Conversations from './crm/Conversations'
import AbcShell, { ComingSoon, ABC_TABS } from './abc/AbcShell'
import CheckInPanel from './abc/CheckInPanel'
import MemberPage from './abc/MemberPage'
import FindMember from './abc/FindMember'
import PointOfSale from './abc/PointOfSale'

function CrmWorkspace({ state, dispatch }) {
  const [tab, setTab] = useState('conversations')
  return (
    <CrmShell active={tab} onNav={setTab}
      notice={tab === 'conversations' ? null : 'Not part of practice yet. Use Conversations.'}>
      <Conversations state={state} dispatch={dispatch} />
    </CrmShell>
  )
}

function AbcWorkspace({ state, dispatch, startTab = 'checkin' }) {
  const [tab, setTab] = useState(startTab)
  const [open, setOpen] = useState(null) // { id, mode: 'attended' | 'view' }
  const member = open ? state.members.find(m => m.id === open.id) : null
  const lastVisit = member ? [...(state.checkins || [])].reverse().find(c => c.member_id === member.id)?.at : null

  const openMember = (id, mode) => { setOpen({ id, mode }); setTab(mode === 'attended' ? 'checkin' : 'members') }

  let body
  if (tab === 'checkin') {
    body = <MemberPage member={member} mode="attended" lastVisit={lastVisit} />
  } else if (tab === 'members') {
    body = open && open.mode === 'view' && member
      ? (
        <>
          <div className="px-6 pt-4"><button type="button" onClick={() => setOpen(null)} className="text-[#1565c0] underline">&larr; Find Member</button></div>
          <MemberPage member={member} mode="view" lastVisit={lastVisit}
            onCheckIn={() => { dispatch({ type: 'check_in', member_id: member.id, via: 'search' }); openMember(member.id, 'attended') }} />
        </>
      )
      : <FindMember members={state.members} onOpen={(id) => openMember(id, 'view')} />
  } else if (tab === 'pos') {
    body = <PointOfSale state={state} dispatch={dispatch} />
  } else {
    body = <ComingSoon title={ABC_TABS.find(t => t.key === tab)?.label} />
  }

  return (
    <AbcShell club={state.club} active={tab} onNav={(k) => { setTab(k); if (k !== 'members') setOpen(o => (o && o.mode === 'attended' ? o : null)) }}
      panel={tab === 'pos' ? null : <CheckInPanel state={state} dispatch={dispatch} onOpenMember={openMember} />}>
      {body}
    </AbcShell>
  )
}

export default function PracticeWorkspace({ system, state, dispatch, startTab }) {
  return system === 'abc'
    ? <AbcWorkspace state={state} dispatch={dispatch} startTab={startTab} />
    : <CrmWorkspace state={state} dispatch={dispatch} />
}
