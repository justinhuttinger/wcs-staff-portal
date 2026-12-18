import HubAdmin from './hub/HubAdmin'
import ProjectsAdmin from './projects/ProjectsAdmin'
import { useState, useEffect } from 'react'
import { logEvent } from '../lib/audit'
import AdminStaffTab from './AdminStaffTab'
import AdminTilesTab from './AdminTilesTab'
import AdminRolesV2Tab from './AdminRolesV2Tab'
import AdminReferencesTab from './AdminReferencesTab'
import AdminConfig from './AdminConfig'
import SyncStatusTile from './SyncStatusTile'
import WebhookLogs from './admin/WebhookLogs'
import BulkImportTab from './admin/BulkImportTab'
import EmployeeRosterTab from './admin/EmployeeRosterTab'
import SMSHistoryTab from './admin/SMSHistoryTab'
import PaychexAdmin from './admin/PaychexAdmin'
import TicketingAdmin from './admin/TicketingAdmin'
import DriveFoldersAdmin from './admin/DriveFoldersAdmin'
import GoogleConnections from './admin/GoogleConnections'
import LayoutExplorer from './admin/LayoutExplorer'
import ABCSyncAdmin from './admin/ABCSyncAdmin'
import CustomFieldsAdmin from './admin/CustomFieldsAdmin'
import ActionLinksAdmin from './admin/ActionLinksAdmin'
import InsuranceProgramsAdmin from './admin/InsuranceProgramsAdmin'
import MembershipSkipListAdmin from './admin/MembershipSkipListAdmin'
import MembershipCategoriesAdmin from './admin/MembershipCategoriesAdmin'
import SharedCredentialsAdmin from './admin/SharedCredentialsAdmin'
import LauncherVersionAdmin from './admin/LauncherVersionAdmin'
import LauncherInstallsAdmin from './admin/LauncherInstallsAdmin'
import WcsAbcPlanPickerAdmin from './admin/WcsAbcPlanPickerAdmin'
import PortalRefreshAdmin from './admin/PortalRefreshAdmin'
import AuditLogAdmin from './admin/AuditLogAdmin'
import PtSchedulerView from './admin/PtSchedulerView'
import GroupXAdminView from './groupx/GroupXAdminView'
import FacilityAdminView from './facility/FacilityAdminView'
import ClassSeedingAdmin from './admin/ClassSeedingAdmin'
import OnlineJoinAdmin from './admin/OnlineJoinAdmin'
import VipReferralsAdmin from './admin/VipReferralsAdmin'
import TourCheckinLocations from './admin/TourCheckinLocations'
import ChildcareKioskAdmin from './admin/ChildcareKioskAdmin'
import ClubIntegrations from './admin/ClubIntegrations'
import ClubsAdmin from './admin/ClubsAdmin'
import ClubInfo from './admin/ClubInfo'
import RevenueBackfillTile from './admin/RevenueBackfillTile'
import PayrollCommissionsAdmin from './admin/PayrollCommissionsAdmin'
import VendorPriceListAdmin from './admin/VendorPriceListAdmin'
import Trends12moExportTab from './admin/Trends12moExportTab'
import ReferralRewardsAdmin from './admin/ReferralRewardsAdmin'
import SaveOffersAdmin from './admin/SaveOffersAdmin'
import KpiGoalsAdmin from './admin/KpiGoalsAdmin'
import AuditTogglesAdmin from './admin/AuditTogglesAdmin'
import ReportVisibilityAdmin from './admin/ReportVisibilityAdmin'
import SpeedToLeadAudit from './admin/SpeedToLeadAudit'
import BusinessHoursSpeedToLead from './admin/BusinessHoursSpeedToLead'
import UniversityEnrollAdmin from './admin/UniversityEnrollAdmin'
import BlogAutomationView from './BlogAutomationView'
import AdminPrintDevicesTab from './admin/AdminPrintDevicesTab'
import AdminPrintAutomationsTab from './admin/AdminPrintAutomationsTab'
import DayOneProgramsAdmin from './admin/DayOneProgramsAdmin'
import MemberAppAdmin from './admin/MemberAppAdmin'
import StaffAppAdmin from './admin/StaffAppAdmin'
import MemberAppBroadcasts from './admin/memberapp/MemberAppBroadcasts'
import FormsAdmin from './admin/FormsAdmin'
import TillSettingsAdmin from './admin/TillSettingsAdmin'
import ChallengeReportAdmin from './admin/ChallengeReportAdmin'
import LapsedCheckins from './admin/LapsedCheckins'
import CheckinCelebrations from './admin/CheckinCelebrations'
import AppearanceAdmin from './admin/AppearanceAdmin'
import NpsView from './nps/NpsView'

import { SETUP_TILES, TECHNICAL_TILES, EXPERIMENTAL_TILES } from '../config/adminTiles'

const ALL_TILES = [...SETUP_TILES, ...TECHNICAL_TILES, ...EXPERIMENTAL_TILES]

const EXPERIMENTAL_KEYS = new Set(EXPERIMENTAL_TILES.map(t => t.key))

const TILE_BY_KEY = Object.fromEntries(ALL_TILES.map(t => [t.key, t]))

// ABC-style grouped layout: a handful of category columns, each with a header
// and its list of tools — no more one long scrolling list.
const CATEGORIES = [
  { title: 'Hub', keys: ['hub'] },
  { title: 'Projects', keys: ['projects'] },
  { title: 'Staff & HR', keys: ['staff', 'import', 'employee-roster', 'roles-v2', 'paychex'] },
  { title: 'Portal Setup', keys: ['clubs', 'tiles', 'appearance', 'layouts', 'config', 'drive-folders', 'forms', 'ticketing', 'action-links', 'references', 'portal-refresh'] },
  { title: 'Reports & KPIs', keys: ['kpi-goals', 'challenge-report', 'report-visibility', 'trends-12mo', 'speed-to-lead-audit', 'business-hours-stl', 'revenue-backfill', 'payroll-commissions'] },
  { title: 'Members & Sales', keys: ['online-join', 'wcs-abc-plans', 'vip-referrals', 'tour-checkin', 'membership-skip', 'membership-categories', 'insurance-programs', 'referral-rewards', 'save-offers', 'audit-toggles', 'vendor-price-list', 'till-settings', 'lapsed-checkins', 'checkin-celebrations', 'member-app', 'member-notifications'] },
  { title: 'Integrations & Sync', keys: ['sync', 'abc-sync', 'club-integrations', 'club-info', 'custom-fields', 'google-connections', 'shared-credentials'] },
  { title: 'Logs & Messaging', keys: ['webhooks', 'sms', 'audit-log'] },
  { title: 'Kiosk & Devices', keys: ['staff-app', 'kiosk-installs', 'launcher-version', 'print-devices', 'print-automations'] },
  { title: 'Automation & AI', keys: ['blog', 'day-one-programs', 'university-enroll', 'pt-scheduler', 'group-x-admin', 'facility-admin', 'class-seeding'] },
]

// Build each category's tiles from the lookup, flagging experimental ones. Any
// tile not assigned to a category above falls into a catch-all so nothing is
// ever silently dropped when new admin tools are added.
const ASSIGNED_KEYS = new Set(CATEGORIES.flatMap(c => c.keys))
const CATEGORY_GROUPS = [
  ...CATEGORIES.map(c => ({
    title: c.title,
    tiles: c.keys
      .map(k => TILE_BY_KEY[k])
      .filter(Boolean)
      .map(t => ({ ...t, experimental: EXPERIMENTAL_KEYS.has(t.key) })),
  })),
  ...(ALL_TILES.some(t => !ASSIGNED_KEYS.has(t.key))
    ? [{
        title: 'Other',
        tiles: ALL_TILES
          .filter(t => !ASSIGNED_KEYS.has(t.key))
          .map(t => ({ ...t, experimental: EXPERIMENTAL_KEYS.has(t.key) })),
      }]
    : []),
].filter(g => g.tiles.length > 0)

export default function AdminPanel({ onBack, isElectron, onLocationChange, userRole, canHub = false, initialSection = null }) {
  // initialSection: opened from a pinned Admin shortcut, straight to that tool.
  const [activeSection, setActiveSection] = useState(initialSection)
  // The Hub tile is only for the Hub's owner.
  const groupsForUser = canHub ? CATEGORY_GROUPS : CATEGORY_GROUPS.map(g => ({ ...g, tiles: g.tiles.filter(t => t.key !== 'hub') })).filter(g => g.tiles.length > 0)
  const [query, setQuery] = useState('')

  // Admin › Activity: record which admin tool was opened.
  useEffect(() => {
    if (!activeSection) return
    const tile = ALL_TILES.find(t => t.key === activeSection)
    logEvent('view.admin.' + activeSection, { metadata: { label: 'Opened Admin › ' + (tile?.label || activeSection), area: 'Admin' } })
  }, [activeSection])

  // Render active section content
  if (activeSection) {
    const tile = ALL_TILES.find(t => t.key === activeSection)
    return (
      <div className="w-full px-8 py-6">
        <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border p-5 mb-6">
          <button
            onClick={() => setActiveSection(null)}
            className="flex items-center gap-2 text-sm text-text-muted hover:text-text-primary transition-colors mb-2"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Back to Admin
          </button>
          <h2 className="text-xl font-bold text-text-primary">{tile?.label}</h2>
        </div>
        {activeSection === 'member-app' && <MemberAppAdmin />}
        {activeSection === 'staff-app' && <StaffAppAdmin />}
        {activeSection === 'member-notifications' && <MemberAppBroadcasts />}
        {activeSection === 'hub' && canHub && <HubAdmin />}
        {activeSection === 'projects' && <ProjectsAdmin />}
        {activeSection === 'staff' && <AdminStaffTab />}
        {activeSection === 'import' && <BulkImportTab />}
        {activeSection === 'employee-roster' && <EmployeeRosterTab />}
        {activeSection === 'tiles' && <AdminTilesTab />}
        {activeSection === 'appearance' && <AppearanceAdmin />}
        {activeSection === 'references' && <AdminReferencesTab />}
        {activeSection === 'config' && <AdminConfig isElectron={isElectron} onClose={() => setActiveSection(null)} onLocationChange={onLocationChange} embedded />}
        {activeSection === 'sms' && <SMSHistoryTab />}
        {activeSection === 'webhooks' && <WebhookLogs />}
        {activeSection === 'sync' && <SyncStatusTile />}
        {activeSection === 'ticketing' && <TicketingAdmin />}
        {activeSection === 'drive-folders' && <DriveFoldersAdmin />}
        {activeSection === 'forms' && <FormsAdmin />}
        {activeSection === 'google-connections' && <GoogleConnections />}
        {activeSection === 'paychex' && <PaychexAdmin />}
        {activeSection === 'layouts' && <LayoutExplorer />}
        {activeSection === 'abc-sync' && <ABCSyncAdmin />}
        {activeSection === 'referral-rewards' && <ReferralRewardsAdmin />}
        {activeSection === 'save-offers' && <SaveOffersAdmin />}
        {activeSection === 'custom-fields' && <CustomFieldsAdmin />}
        {activeSection === 'action-links' && <ActionLinksAdmin />}
        {activeSection === 'day-one-programs' && <DayOneProgramsAdmin />}
        {activeSection === 'membership-skip' && <MembershipSkipListAdmin />}
        {activeSection === 'membership-categories' && <MembershipCategoriesAdmin />}
        {activeSection === 'insurance-programs' && <InsuranceProgramsAdmin />}
        {activeSection === 'shared-credentials' && <SharedCredentialsAdmin />}
        {activeSection === 'launcher-version' && <LauncherVersionAdmin />}
        {activeSection === 'wcs-abc-plans' && <WcsAbcPlanPickerAdmin />}
        {activeSection === 'kiosk-installs' && <LauncherInstallsAdmin />}
        {activeSection === 'print-devices' && <AdminPrintDevicesTab />}
        {activeSection === 'print-automations' && <AdminPrintAutomationsTab />}
        {activeSection === 'portal-refresh' && <PortalRefreshAdmin />}
        {activeSection === 'audit-log' && <AuditLogAdmin />}
        {activeSection === 'pt-scheduler' && <PtSchedulerView />}
        {activeSection === 'group-x-admin' && <GroupXAdminView />}
        {activeSection === 'facility-admin' && <FacilityAdminView />}
        {activeSection === 'class-seeding' && <ClassSeedingAdmin />}
        {activeSection === 'online-join' && <OnlineJoinAdmin />}
        {activeSection === 'vip-referrals' && <VipReferralsAdmin />}
        {activeSection === 'tour-checkin' && <TourCheckinLocations />}
        {activeSection === 'childcare-kiosk' && <ChildcareKioskAdmin />}
        {activeSection === 'clubs' && <ClubsAdmin />}
        {activeSection === 'club-integrations' && <ClubIntegrations />}
        {activeSection === 'club-info' && <ClubInfo />}
        {activeSection === 'kpi-goals' && <KpiGoalsAdmin />}
        {activeSection === 'audit-toggles' && <AuditTogglesAdmin />}
        {activeSection === 'report-visibility' && <ReportVisibilityAdmin />}
        {activeSection === 'speed-to-lead-audit' && <SpeedToLeadAudit />}
        {activeSection === 'business-hours-stl' && <BusinessHoursSpeedToLead />}
        {activeSection === 'university-enroll' && <UniversityEnrollAdmin />}
        {activeSection === 'roles-v2' && <AdminRolesV2Tab />}
        {activeSection === 'revenue-backfill' && <RevenueBackfillTile />}
        {activeSection === 'payroll-commissions' && <PayrollCommissionsAdmin />}
        {activeSection === 'vendor-price-list' && <VendorPriceListAdmin />}
        {activeSection === 'till-settings' && <TillSettingsAdmin />}
        {activeSection === 'challenge-report' && <ChallengeReportAdmin />}
        {activeSection === 'lapsed-checkins' && <LapsedCheckins />}
        {activeSection === 'checkin-celebrations' && <CheckinCelebrations />}
        {activeSection === 'trends-12mo' && <Trends12moExportTab />}
        {activeSection === 'blog' && <BlogAutomationView onBack={() => setActiveSection(null)} userRole={userRole} />}
        {/* Survey setup, which is configuration — the same reason Audits and
            Report Visibility live here. onBack returns to the Admin tile board,
            not out of Admin entirely, so it behaves like every other section. */}
        {activeSection === 'nps' && <NpsView onBack={() => setActiveSection(null)} />}
      </div>
    )
  }

  // Filter the grouped tools by the search box, dropping empty categories.
  const q = query.trim().toLowerCase()
  const groups = q
    ? groupsForUser
        .map(g => ({
          ...g,
          tiles: g.tiles.filter(t =>
            t.label.toLowerCase().includes(q) || (t.desc || '').toLowerCase().includes(q)
          ),
        }))
        .filter(g => g.tiles.length > 0)
    : groupsForUser

  return (
    <div className="w-full px-8 py-6">
      <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border p-5 mb-6">
        <h2 className="text-xl font-bold text-text-primary">Admin Panel</h2>
      </div>

      <div className="bg-surface rounded-xl border border-border p-6">
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Filter admin tools…"
          className="w-full max-w-md mb-6 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-wcs-red/30"
        />

        {groups.length === 0 ? (
          <p className="text-sm text-text-muted">No admin tools match “{query}”.</p>
        ) : (
          <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-8 [column-fill:balance]">
            {groups.map(group => (
              <div key={group.title} className="mb-7 break-inside-avoid">
                <h3 className="mb-2 pb-1.5 border-b border-border text-sm font-bold uppercase tracking-wide text-wcs-red">
                  {group.title}
                </h3>
                <ul className="space-y-0.5">
                  {group.tiles.map(tile => (
                    <li key={tile.key}>
                      <button
                        onClick={() => setActiveSection(tile.key)}
                        title={tile.desc || ''}
                        className="group flex w-full items-center gap-1.5 rounded-md py-1 px-1.5 -mx-1.5 text-left transition-colors hover:bg-bg"
                      >
                        <span className="truncate text-sm text-text-primary group-hover:text-wcs-red transition-colors">
                          {tile.label}
                        </span>
                        {tile.experimental && (
                          <span className="shrink-0 rounded-full bg-wcs-red/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-wcs-red">
                            Beta
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
