import { useState, useCallback } from 'react'
import ToolPage from '../shell/ToolPage'
import GroupXView from './GroupXView'
import GroupXAttendanceView from './GroupXAttendanceView'

// The Group X tile on the home board. It opens straight onto this week's
// schedule; Attendance is the second tab. The two are different jobs -- the
// schedule is planning done ahead of time, attendance is a queue worked
// through after the fact -- but they share the page header.
//
// Both tabs are shown to everyone who has the tile. What changes with
// permission is what you can DO once inside -- front desk reads and prints the
// week, lead and above edit it and log headcounts. Hiding a tab from someone
// who can still usefully read it would just make them ask someone else.
//
// Board links, the class-type badge list and the cross-club history report are
// all absent here on purpose: they are admin settings and live in
// Admin -> Group X, which is the only place they exist now.
//
// The back-to-portal button is tagged .redundant-back: the shell's one Back
// already leaves the view, so it is hidden wherever that chrome is present.
// There is no inner back any more -- Schedule and Attendance are tabs.
export default function GroupXHub({ onBack, canEdit = false, canRecord = false }) {
  const [tab, setTab] = useState('schedule')
  // Known once the Attendance tab has loaded; until then the tab has no badge.
  const [pending, setPending] = useState(null)
  const onPendingCount = useCallback(n => setPending(n), [])

  const tabs = [
    { key: 'schedule', label: 'Schedule' },
    { key: 'attendance', label: 'Attendance', count: pending ? `${pending} to log` : null },
  ]

  // Each view decides its own eyebrow and actions; the hub owns the title and
  // the tabs, so switching tab keeps the header in place.
  const frame = ({ eyebrow, actions, children }) => (
    <>
      {onBack && <button type="button" onClick={onBack} className="redundant-back tp-back">&larr; Back</button>}
      <ToolPage eyebrow={eyebrow} title="Group X" actions={actions}
        tabs={tabs} tab={tab} onTab={setTab}>
        {children}
      </ToolPage>
    </>
  )

  return tab === 'schedule'
    ? <GroupXView canEdit={canEdit} frame={frame} />
    : <GroupXAttendanceView canRecord={canRecord} frame={frame} onPendingCount={onPendingCount} />
}
