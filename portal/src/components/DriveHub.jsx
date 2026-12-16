// "Shared Drive" page: opens straight into the file browser (DriveView), full
// width, with the Media Library as a "Photos & videos" tab. Media is offered to
// anyone who has the Shared Drive tile (canMedia), so it tracks tile access
// rather than a role.
//
// onDrive / onMedia are still accepted from App.jsx (which used to swap to the
// separate DriveView / MediaLibraryView screens) but are no longer needed: both
// now render inline here. Both tabs stay mounted (hidden when inactive) so the
// open folder and the last media search survive switching tabs.
import { useEffect, useState } from 'react'
import { getMe } from '../lib/api'
import DriveView from './DriveView'
import MediaLibraryView from './MediaLibraryView'

// eslint-disable-next-line no-unused-vars
export default function DriveHub({ onBack, onDrive, onMedia, canMedia }) {
  const [tab, setTab] = useState('files')
  const [userRole, setUserRole] = useState(null)

  // MediaLibraryView shows its admin-only Reindex button from the user's role.
  // App.jsx passes that as user.staff.role; DriveHub isn't given the user, so
  // read it from /auth/me once the Photos & videos tab is first opened.
  const mediaOpened = canMedia && tab === 'media'
  useEffect(() => {
    if (!mediaOpened || userRole !== null) return
    getMe().then(me => setUserRole(me?.staff?.role || '')).catch(() => setUserRole(''))
  }, [mediaOpened, userRole])

  const tabs = canMedia
    ? [{ key: 'files', label: 'Files' }, { key: 'media', label: 'Photos & videos' }]
    : undefined
  const activeTab = canMedia ? tab : 'files'

  return (
    <>
      <div hidden={activeTab !== 'files'}>
        <DriveView onBack={onBack} tabs={tabs} tab={activeTab} onTab={setTab} />
      </div>
      {canMedia && (
        <div hidden={activeTab !== 'media'}>
          <MediaLibraryView embedded onBack={onBack} userRole={userRole || undefined} tabs={tabs} tab={activeTab} onTab={setTab} />
        </div>
      )}
    </>
  )
}
