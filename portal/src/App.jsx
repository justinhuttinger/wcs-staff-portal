import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import ToolGrid from './components/ToolGrid'
import LoginScreen from './components/LoginScreen'
import BrandLogin from './components/login/BrandLogin'
import { useLoginStyle } from './components/login/loginStyle'
import ResetPasswordScreen from './components/ResetPasswordScreen'
// Admin is big and only admins open it, so it loads on first use.
const AdminPanel = lazy(() => import('./components/AdminPanel'))
import SaveCredentialToast from './components/SaveCredentialToast'
import CalendarView from './components/CalendarView'
import ReportingView, { reportingSearchList } from './components/ReportingView'
import { readRecents, pushRecent, saveRecents } from './lib/recents'
import MarketingTrackerView from './components/MarketingTrackerView'
import { marketingAccess } from './config/marketingAccess'
import InventoryView from './components/InventoryView'
import ReceiptsApp from './components/receipts/ReceiptsApp'
import { receipts as receiptsApi, ticketing as ticketingApi } from './lib/api'
import MobileHeader from './mobile/components/MobileHeader'
import DayOneTrackerView from './components/DayOneTrackerView'
import TrainerAvailabilityView from './components/TrainerAvailabilityView'
import GroupXHub from './components/groupx/GroupXHub'
import FacilityView from './components/facility/FacilityView'
import TillCashView from './components/TillCashView'
import CoachingApp from './components/coaching/CoachingApp.jsx'
import TrainingApp from './components/training/TrainingApp.jsx'
import DripCampaigns from './components/DripCampaigns'
import LeaderboardView from './components/LeaderboardView'
import CommunicationNotesView from './components/CommunicationNotesView'
import MemosView from './components/MemosView'
import HRView from './components/HRView'
import HelpCenterView from './components/HelpCenterView'
import TicketsBoardView from './components/TicketsBoardView'
import DriveView from './components/DriveView'
import DriveHub from './components/DriveHub'
import MediaLibraryView from './components/MediaLibraryView'
import FormsView from './components/forms/FormsView'
import NpsView from './components/nps/NpsView'
import AdsManagerView from './components/AdsManagerView'
import WorkflowTransferView from './components/WorkflowTransferView'
import { canUseWorkflowTransfer } from './config/workflowTransfer'
import { canUseHub } from './config/followUps'
import HubView from './components/hub/HubView'
import ProjectsView from './components/projects/ProjectsView'
// Marketing instance (owner-only) loads on first use, like Admin.
const MarketingInstance = lazy(() => import('./components/marketing/MarketingInstance'))
import InstanceSwitcher from './components/InstanceSwitcher'
import InstancePicker from './components/InstancePicker'
import { readInstance, saveInstance, canUseMarketingInstance, availableInstances } from './config/instances'
import { canUseProjects } from './config/projects'
// Side effect: picks the GHL session out of #open/workflowTransfer?ghl=...
// and wipes it from the address bar before anything else reads the hash.
import './lib/ghlSession'
import AnalyticsView, { ANALYTICS_REPORTS, ownerAllows } from './components/AnalyticsView'
import ProfileView from './components/ProfileView'
import GlobalProgressBar from './components/GlobalProgressBar'
import PortalNav, { navDestinations } from './components/PortalNav'
import UserMenu from './components/UserMenu'
import PinPicker from './components/PinPicker'
import { ADMIN_TILES } from './config/adminTiles'
import CommandPalette from './components/shell/CommandPalette'
import PortalHome from './components/home/PortalHome'
import QuickActions from './components/QuickActions'
import PointsChip from './components/PointsChip'
import { getTheme, THEME_EVENT, getBackgroundPrefs, DEFAULT_BACKGROUND, DEFAULT_BACKGROUND_DIM, usesTopNav } from './lib/theme'
import { getPinned, setPinned, togglePin, PINNED_EVENT, MAX_PINNED, MAX_PINNED_SIDE } from './lib/pinnedTabs'
import { swapTicketsForHub, HUB_PIN_SWAP_KEY } from './lib/hubPin'
import { useOpenTicketCount } from './lib/useOpenTicketCount'
import { hydrateUiPrefs, startUiPrefsSync } from './lib/uiPrefs'
import { resolveAbc } from './lib/abcLocationResolve'
import { appsForLocation } from './lib/apps'
import { roleAtLeast } from './lib/roles'
import WhatsNew from './components/WhatsNew'
import { getMe, getToken, clearToken, setToken, api, onAuthExpired, logout, setImpersonateId, getTiles } from './lib/api'
import { logEvent } from './lib/audit'
import { useForceRefresh } from './lib/useForceRefresh'
import { LOCATION_BACKGROUNDS, CLUBS } from './config/locations'


function getParam(key) {
  return new URLSearchParams(window.location.search).get(key)
}

const kioskMode = getParam('mode')
const kioskKey = getParam('key')

// A Supabase password-reset link comes back as
// #access_token=...&type=recovery, or with an error_description when the link
// has already expired. Read ONCE at module load and wipe the hash immediately: a
// recovery token is a live credential and must not sit in the address bar, in
// history, or in a link somebody pastes to a colleague.
const initialRecovery = (() => {
  const raw = window.location.hash.replace(/^#/, '')
  if (!raw.includes('access_token=') && !raw.includes('error_description=')) return null
  const p = new URLSearchParams(raw)
  if (p.get('type') !== 'recovery' && !p.get('error_description')) return null
  history.replaceState(null, '', window.location.pathname + window.location.search)
  // An expired link carries no token. Still shown as the reset screen, so the
  // person is told to ask for a new one instead of landing on a bare login.
  return { token: p.get('access_token') || null, error: p.get('error_description') || null }
})()

export default function App() {
  const loginStyle = useLoginStyle()
  const [user, setUser] = useState(null)
  // A saved session is being checked: show a quiet screen, not the sign-in
  // page, so signed-in staff never see it flash on load.
  const [restoring, setRestoring] = useState(() => !!getToken())
  const [recovery, setRecovery] = useState(initialRecovery)
  const [loading, setLoading] = useState(false)
  const abcUrl = getParam('abc_url')
  const locationParam = getParam('location')

  const [showAdmin, setShowAdmin] = useState(false)
  // Admin tool to open straight into (from a pinned Admin shortcut).
  const [adminSection, setAdminSection] = useState(null)
  const [showCalendar, setShowCalendar] = useState(false)
  const [showReporting, setShowReporting] = useState(false)
  const [showMarketingTracker, setShowMarketingTracker] = useState(false)
  // Which Marketing section that view shows; each has its own tile in the
  // Marketing folder: 'tracker' | 'needs' | 'research' | 'workflows'.
  const [marketingSection, setMarketingSection] = useState('tracker')
  const openMarketing = (section) => { setMarketingSection(section); setShowMarketingTracker(true) }
  const [showEventCalendar, setShowEventCalendar] = useState(false)
  const [showMemos, setShowMemos] = useState(false)
  const [showInventory, setShowInventory] = useState(false)
  const [showReceipts, setShowReceipts] = useState(false)
  const [showTrainerAvail, setShowTrainerAvail] = useState(false)
  const [showGroupX, setShowGroupX] = useState(false)
  const [showFacility, setShowFacility] = useState(false)
  const [showTill, setShowTill] = useState(false)
  const [showCoaching, setShowCoaching] = useState(false)
  const [showTraining, setShowTraining] = useState(() => window.location.hash.startsWith('#training'))
  // A member to open straight away (Admin -> Member App "Open in Coaching").
  const [coachingClient, setCoachingClient] = useState(null)
  const [showGhlScripts, setShowGhlScripts] = useState(false)
  const [showLeaderboard, setShowLeaderboard] = useState(false)
  // Club a Home appointment was tapped at, so the calendar opens there.
  const [calendarClub, setCalendarClub] = useState(null)
  const [showCommunicationNotes, setShowCommunicationNotes] = useState(false)
  const [showHR, setShowHR] = useState(false)
  const [showHelpCenter, setShowHelpCenter] = useState(false)
  const [showTicketsBoard, setShowTicketsBoard] = useState(false)
  // A ticket type picked from search opens its form straight away.
  const [ticketStartType, setTicketStartType] = useState(null)
  const [ticketNew, setTicketNew] = useState(false)
  const [ticketTypes, setTicketTypes] = useState([])
  const signedIn = !!user
  useEffect(() => {
    if (!signedIn) return
    let alive = true
    // Ticket types for search. Anyone without Tickets just gets none back.
    ticketingApi.listTypes(true).then(r => { if (alive) setTicketTypes(r?.types || []) }).catch(() => {})
    return () => { alive = false }
  }, [signedIn])
  const [showDrive, setShowDrive] = useState(false)
  const [showDriveHub, setShowDriveHub] = useState(false)
  const [showMediaLibrary, setShowMediaLibrary] = useState(false)
  const [showForms, setShowForms] = useState(false)
  const [showQuizzes, setShowQuizzes] = useState(false)
  const [showNps, setShowNps] = useState(false)
  const [showAdsManager, setShowAdsManager] = useState(false)
  const [showWorkflowTransfer, setShowWorkflowTransfer] = useState(false)
  const [showHub, setShowHub] = useState(false)
  const [showProjects, setShowProjects] = useState(false)
  // A task to open once Projects loads (from a Chat DM's ?task= link).
  const [projectsTaskId, setProjectsTaskId] = useState(null)
  const [showAnalytics, setShowAnalytics] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  // Which portal instance is showing: 'ops' (this shell) or 'marketing'.
  const [instance, setInstance] = useState(readInstance)
  const [pickingInstance, setPickingInstance] = useState(false)
  const [savePrompt, setSavePrompt] = useState(null)
  const [locationOverride, setLocationOverride] = useState(() => localStorage.getItem('wcs_location_override') || '')
  // Press theme swaps the classic header for a persistent top nav (PortalNav).
  // It is the only theme that changes structure rather than just tokens, so it
  // needs to be live state here, not just an attribute on <html>.
  const [theme, setThemeState] = useState(getTheme)
  // Named for the theme that introduced it; true for every top-nav theme
  // (Press and Athletic), see TOP_NAV_THEMES in lib/theme.js.
  const press = usesTopNav(theme)
  const wcs = theme === 'wcs'
  // The hash names the open report; held in state so the breadcrumb and the
  // Recent list follow it.
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const on = () => setHash(window.location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const [recentKeys, setRecentKeys] = useState(readRecents)
  const [receiptDrafts, setReceiptDrafts] = useState(null)
  const [navCollapsed, setNavCollapsed] = useState(() => { try { return localStorage.getItem('wcs-nav-collapsed') === '1' } catch { return false } })
  useEffect(() => {
    document.documentElement.classList.toggle('shell-collapsed', wcs && navCollapsed)
    try { localStorage.setItem('wcs-nav-collapsed', navCollapsed ? '1' : '0') } catch { /* private mode */ }
  }, [wcs, navCollapsed])
  // The signed URL for a gallery/upload background, from the same
  // GET /ui-preferences hydrateUiPrefs() makes. Kept in memory only — never
  // written to localStorage, since it expires after an hour.
  const [backgroundUrl, setBackgroundUrl] = useState(null)
  const [bgPrefs, setBgPrefs] = useState(getBackgroundPrefs)
  // What the top-nav shell shows when no other view is open: the Home
  // dashboard, or one column of the board (Apps or Tools). All three are
  // "home" in the isHome sense, differing only in this.
  const [boardMode, setBoardMode] = useState('home')
  const [pinned, setPinnedState] = useState(getPinned)
  const [showPinPicker, setShowPinPicker] = useState(false)
  // ⌘K / Ctrl+K search, top-nav themes only.
  const [showPalette, setShowPalette] = useState(false)
  useEffect(() => {
    if (!press) return
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        setShowPalette(o => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press])
  // Custom tiles, for the pin picker only. ToolGrid fetches these too; this is
  // a second read of a small endpoint rather than hoisting the board's whole
  // data flow up here just so a shortcut can be pinned.
  const [pinTiles, setPinTiles] = useState([])
  const isElectron = !!window.wcsElectron
  const isAdmin = user?.staff?.role === 'admin'
  const canWorkflowTransfer = canUseWorkflowTransfer(user?.staff)
  const canHub = canUseHub(user?.staff)
  const canProjects = canUseProjects(user?.staff)
  // Receipts: snap your own ('receipts') or the bookkeeping view of everyone's
  // ('receipts-accounting'). Either key opens the tool; the API gates the same way.
  const canReceipts = (user?.visible_tools || []).some(k => k === 'receipts' || k === 'receipts-accounting')
  // Tickets waiting on this person, for the count on the pinned Tickets tab.
  // Press-only, since that tab is the only place it is shown; the classic
  // header has no pins. Re-reads when the Tickets view opens or closes, so
  // working a ticket updates the bar on the way back.
  // Declared up here because App returns early for the login screen below.
  // The owner's Hub shows the count too, so it reads it in any theme.
  const openTickets = useOpenTicketCount((press || canHub) && !!user, showTicketsBoard)
  // corporate sees all clubs portal-wide (same as Drive/report gating)
  const seesAllClubs = ['admin', 'corporate'].includes(user?.staff?.role)
  // Analytics is manager+. Managers see only their assigned clubs (enforced
  // server-side); corporate+ see every club.
  const canAnalytics = roleAtLeast(user?.staff?.role, 'manager')
  // Effective Marketing Tracker capabilities (tile + tabs + type scope).
  const mAccess = marketingAccess(user)

  useEffect(() => {
    document.title = 'WCS Staff Portal'
  }, [])

  // Appearance changes apply live (Admin Panel -> Appearance dispatches this),
  // so switching into or out of Press swaps the shell without a reload.
  useEffect(() => {
    const onChange = () => setThemeState(getTheme())
    window.addEventListener(THEME_EVENT, onChange)
    return () => window.removeEventListener(THEME_EVENT, onChange)
  }, [])

  // The profile page changes the background pref through setBackgroundPrefs,
  // which fires the same event as the theme. Keep bgPrefs live so a change
  // there repaints here without a reload.
  useEffect(() => {
    const onChange = () => setBgPrefs(getBackgroundPrefs())
    window.addEventListener(THEME_EVENT, onChange)
    return () => window.removeEventListener(THEME_EVENT, onChange)
  }, [])

  // Pins can also change in another tab of the same browser; the event keeps
  // this one honest without a reload.
  useEffect(() => {
    const onChange = () => setPinnedState(getPinned())
    window.addEventListener(PINNED_EVENT, onChange)
    return () => window.removeEventListener(PINNED_EVENT, onChange)
  }, [])

  // Appearance and pins live per USER on the server, so they follow someone to
  // whatever machine they sign in on. localStorage stays as the pre-paint
  // mirror — see lib/uiPrefs.js. Keyed on staff id so switching accounts in the
  // same browser re-hydrates rather than inheriting the previous person's bar.
  useEffect(() => {
    if (!user?.staff?.id) return
    startUiPrefsSync()
    hydrateUiPrefs().then(url => {
      setBackgroundUrl(url || null)
      // Once per browser, after the server's pins have landed: the owner's bar
      // gets Hub where Tickets was (Hub carries the open-ticket count).
      if (canUseHub(user?.staff)) {
        try {
          if (!localStorage.getItem(HUB_PIN_SWAP_KEY)) {
            setPinned(swapTicketsForHub(getPinned()))
            localStorage.setItem(HUB_PIN_SWAP_KEY, '1')
          }
        } catch {}
      }
    })
  }, [user?.staff?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!press || !user?.staff?.id) return
    const locId = user.staff.locations?.find(l => l.is_primary)?.id
    getTiles(locId).then(r => setPinTiles(r.tiles || [])).catch(() => {})
  }, [press, user?.staff?.id])

  // Admin can push a hard reload to every open tab via Admin Panel.
  // Polls /config/portal-version every 60s.
  useForceRefresh()

  // Audit: fire a view event whenever a major view becomes active. Each one
  // is fire-and-forget through lib/audit.
  useEffect(() => { if (showAdmin) logEvent('view.admin') }, [showAdmin])
  useEffect(() => { if (showCalendar) logEvent('view.calendar') }, [showCalendar])
  useEffect(() => { if (showReporting) logEvent('view.reporting') }, [showReporting])
  useEffect(() => { if (showMarketingTracker) logEvent('view.marketing_' + marketingSection) }, [showMarketingTracker, marketingSection])
  useEffect(() => { if (showEventCalendar) logEvent('view.event_calendar') }, [showEventCalendar])
  useEffect(() => { if (showMemos) logEvent('view.memos') }, [showMemos])
  useEffect(() => { if (showInventory) logEvent('view.inventory') }, [showInventory])
  useEffect(() => { if (showReceipts) logEvent('view.receipts') }, [showReceipts])
  useEffect(() => { if (showTrainerAvail) logEvent('view.trainer_availability') }, [showTrainerAvail])
  useEffect(() => { if (showGroupX) logEvent('view.group_x') }, [showGroupX])
  useEffect(() => { if (showFacility) logEvent('view.facility') }, [showFacility])
  useEffect(() => { if (showTill) logEvent('view.till') }, [showTill])
  useEffect(() => { if (showCoaching) logEvent('view.coaching') }, [showCoaching])
  useEffect(() => { if (showTraining) logEvent('view.training') }, [showTraining])
  useEffect(() => { if (showGhlScripts) logEvent('view.ghl_scripts') }, [showGhlScripts])
  useEffect(() => { if (showLeaderboard) logEvent('view.leaderboard') }, [showLeaderboard])
  useEffect(() => { if (showCommunicationNotes) logEvent('view.communication_notes') }, [showCommunicationNotes])
  useEffect(() => { if (showHR) logEvent('view.hr') }, [showHR])
  useEffect(() => { if (showHelpCenter) logEvent('view.help_center') }, [showHelpCenter])
  useEffect(() => { if (showTicketsBoard) logEvent('view.tickets') }, [showTicketsBoard])
  useEffect(() => { if (showDrive) logEvent('view.drive') }, [showDrive])
  useEffect(() => { if (showForms) logEvent('view.forms') }, [showForms])
  useEffect(() => { if (showQuizzes) logEvent('view.quizzes') }, [showQuizzes])
  useEffect(() => { if (showNps) logEvent('view.nps') }, [showNps])
  useEffect(() => { if (showAnalytics) logEvent('view.analytics') }, [showAnalytics])

  // Auto-login from stored token (for new tabs like Reporting)
  // Or kiosk auto-login with shared secret
  useEffect(() => {
    if (kioskMode === 'dayone' && kioskKey && !user) {
      api('/auth/kiosk', { method: 'POST', body: JSON.stringify({ key: kioskKey }) })
        .then(data => {
          setToken(data.token, data.refresh_token)
          setUser({ staff: data.staff, visible_tools: [] })
        })
        .catch(() => {})
    } else if (!user && getToken()) {
      getMe().then(meData => {
        setUser(meData)
        // Sync the restored session with the Electron launcher so its main
        // process can populate cachedCredentials. Without this, abc-scraper
        // (and other auto-fill preloads) get null from get-credentials.
        if (window.wcsElectron) {
          window.wcsElectron.onLogin(getToken(), meData.staff?.display_name || meData.staff?.email || '')
        }
      }).catch(() => {
        clearToken()
      }).finally(() => setRestoring(false))
    } else {
      setRestoring(false)
    }
  }, [])

  useEffect(() => {
    if (window.wcsElectron?.onSavePrompt) {
      window.wcsElectron.onSavePrompt((data) => {
        setSavePrompt(data)
      })
    }
    if (window.wcsElectron?.onSignOut) {
      window.wcsElectron.onSignOut(() => {
        logout()
        setUser(null)
        setShowAdmin(false)
        setShowCalendar(false)
        setShowTrainerAvail(false)
        setShowGroupX(false)
        setShowFacility(false)
        setShowReporting(false)
        setShowLeaderboard(false)
        setShowCommunicationNotes(false)
        setShowHR(false)
        setShowHelpCenter(false)
        setShowForms(false)
        setShowQuizzes(false)
        if (window.wcsElectron) window.wcsElectron.onLogout()
      })
    }
    if (window.wcsElectron?.onNavigate) {
      window.wcsElectron.onNavigate((view) => {
        // Reset all views first
        setShowAdmin(false)
        setShowTrainerAvail(false)
        setShowGroupX(false)
        setShowFacility(false)
        setShowReporting(false)
        setShowLeaderboard(false)
        setShowCommunicationNotes(false)
        setShowHR(false)
        setShowHelpCenter(false)
        setShowForms(false)
        setShowQuizzes(false)
        // Navigate to requested view
        if (view === 'calendar') setShowCalendar(true)
        else setShowCalendar(false)
      })
    }
  }, [])

  // Note: a previous version of this file installed a `beforeunload`
  // handler that called preventDefault on every navigation attempt.
  // In Electron that silently blocks navigation (no confirm dialog
  // like browsers show), which broke the admin "save kiosk config"
  // flow — the launcher would write the new config but the renderer
  // would refuse to navigate to the reloaded URL. Intentionally not
  // re-adding it.

  // When refresh fails (refresh token expired/revoked), drop to login.
  // In kiosk mode, re-trigger the auto-login flow instead of stranding the
  // kiosk on the loading screen.
  useEffect(() => {
    return onAuthExpired(() => {
      setUser(null)
      setShowAdmin(false)
      setShowCalendar(false)
      setShowTrainerAvail(false)
      setShowGroupX(false)
      setShowFacility(false)
        setShowReporting(false)
      setShowLeaderboard(false)
      setShowCommunicationNotes(false)
      setShowHR(false)
      setShowHelpCenter(false)
      setShowDrive(false)
      setShowForms(false)
      setShowQuizzes(false)
      if (kioskMode === 'dayone' && kioskKey) {
        api('/auth/kiosk', { method: 'POST', body: JSON.stringify({ key: kioskKey }) })
          .then(data => {
            setToken(data.token, data.refresh_token)
            setUser({ staff: data.staff, visible_tools: [] })
          })
          .catch(() => {})
      }
    })
  }, [])

  // Moving between Reporting and Analytics.
  //
  // They are two views of one thing now — Analytics lost its board tile, and
  // the only way in is the toggle on Reporting — so the hash, the two flags and
  // the browser history have to agree. Setting the hash alone would not do it:
  // the hashchange listener below only fires for a CHANGE, and clicking
  // Analytics from Reporting while already on #reporting/<report> needs both
  // flags moved in the same tick to avoid a frame with neither view mounted.
  const openAnalytics = useCallback(() => {
    window.location.hash = '#analytics'
    setShowReporting(false)
    setShowAnalytics(true)
  }, [])
  const openReporting = useCallback(() => {
    window.location.hash = '#reporting'
    setShowAnalytics(false)
    setShowReporting(true)
  }, [])

  useEffect(() => {
    function onHashChange() {
      setShowReporting(window.location.hash.startsWith('#reporting'))
      setShowAnalytics(window.location.hash.startsWith('#analytics'))
      setShowProfile(window.location.hash.startsWith('#profile'))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  async function handleLogin(data) {
    setLoading(true)
    try {
      const meData = await getMe()
      setUser(meData)
    } catch {
      setUser({
        staff: data.staff,
        visible_tools: [],
      })
    }
    // Reset to homepage on login
    setShowAdmin(false)
    setShowCalendar(false)
    setShowTrainerAvail(false)
    setShowGroupX(false)
    setShowFacility(false)
    setShowReporting(false)
    setShowProfile(false)
    setShowLeaderboard(false)
    setShowCommunicationNotes(false)
    setShowHR(false)
    setShowHelpCenter(false)
    setShowForms(false)
    setShowQuizzes(false)
    if (window.location.hash) window.location.hash = ''
    // Notify Electron main process about the login
    if (window.wcsElectron) {
      window.wcsElectron.onLogin(getToken(), data.staff?.display_name || data.staff?.email || '')
    }
    setLoading(false)
  }

  function handleLogout() {
    logout()
    setUser(null)
    // Reset all views to homepage
    setShowAdmin(false)
    setShowCalendar(false)
    setShowTrainerAvail(false)
    setShowGroupX(false)
    setShowFacility(false)
    setShowReporting(false)
    setShowProfile(false)
    setShowLeaderboard(false)
    setShowCommunicationNotes(false)
    setShowHR(false)
    setShowForms(false)
    setShowQuizzes(false)
    // Clear personal background state so it cannot bleed into the next
    // person's session on a shared kiosk. hydrateUiPrefs() re-applies the
    // next signed-in user's real prefs once it resolves.
    setBackgroundUrl(null)
    setBgPrefs({ background: DEFAULT_BACKGROUND, backgroundDim: DEFAULT_BACKGROUND_DIM })
    // Notify Electron main process about logout
    if (window.wcsElectron) {
      window.wcsElectron.onLogout()
    }
  }

  // In Electron, the launcher's config.json is the source of truth and is
  // pushed in via the `location` query param when the launcher loads the
  // portal. The localStorage `wcs_location_override` is a web-only manual
  // override; trusting it in Electron causes a stale value (set by an
  // earlier admin save) to beat the freshly-loaded URL param.
  const location = isElectron
    ? (locationParam || user?.staff?.locations?.find(l => l.is_primary)?.name || 'Salem')
    : (locationOverride || locationParam || user?.staff?.locations?.find(l => l.is_primary)?.name || 'Salem')

  // Which ABC link the ABC tile opens. The Portal app passes the machine's own
  // link as ?abc_url= and that always wins; in a plain browser it is the ABC
  // location an admin set for this person (Admin > Staff), else their primary
  // club.
  const abc = resolveAbc({ paramUrl: abcUrl, assigned: user?.staff?.abc_location, staffLocations: user?.staff?.locations, clubs: CLUBS })

  // Preload background image for instant display
  useEffect(() => {
    const bg = LOCATION_BACKGROUNDS[location.toLowerCase()]
    if (bg) {
      const img = new Image()
      img.src = bg
    }
  }, [location])

  // What the background actually resolves to, in priority order:
  //   none                     -> nothing
  //   gallery / upload         -> the signed URL from the prefs read; if that
  //                               came back null (image deleted, or the URL
  //                               expired) fall back to the club photo rather
  //                               than painting a blank shell
  //   location (the default)   -> the club photo, as it has always been
  //
  // First-paint note: if localStorage's pre-paint mirror already says
  // gallery/upload, the very first render still shows the club photo, because
  // the signed URL cannot exist before the GET /ui-preferences hydrate above
  // resolves. It swaps to the real image within that round trip. This is
  // expected, not a bug.
  const clubPhoto = LOCATION_BACKGROUNDS[location.toLowerCase()]
  const bgImage =
    bgPrefs.background.kind === 'none' ? null
    : (bgPrefs.background.kind === 'gallery' || bgPrefs.background.kind === 'upload')
      ? (backgroundUrl || clubPhoto)
      : clubPhoto
  // Press is a white-ground theme; the full-bleed photo and its scrim cannot
  // coexist with it. The login screen keeps the club photo either way — it
  // never consults personal prefs, so it is the one place that always reads
  // as the kiosk's own look, not whoever signed in last.
  const shellBg = press ? null : bgImage

  // A password-reset link landing back on the portal. Read once at module load
  // (see recoveryToken below) so the token never sits in the address bar.
  // "Open in New Tab" on a board tile (or on the Reports / Analytics toggle)
  // loads the portal in a new tab at #open/<tool>, #reporting or #analytics.
  // Once the signed-in user is known, open that view. Tools resolve through
  // the pin catalog, so a link only opens what this user could pin anyway.
  //
  // Must stay ABOVE the early returns below (recovery / login / kiosk): hooks
  // after them change the hook count between renders and blank the app
  // (React #310). It reads PINNABLE and selectTab, which are declared further
  // down, but only runs once a signed-in render has got past those returns.
  const deepLinkDone = useRef(false)
  useEffect(() => {
    if (!user || deepLinkDone.current) return
    deepLinkDone.current = true
    // Google Chat DMs for Projects link to /?task=<id>: open that task.
    const params = new URLSearchParams(window.location.search)
    const taskParam = params.get('task')
    if (taskParam) {
      params.delete('task')
      const rest = params.toString()
      history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash)
      if (canProjects && /^[0-9a-f-]{36}$/i.test(taskParam)) {
        setProjectsTaskId(taskParam)
        setShowProjects(true)
        return
      }
    }
    const hash = window.location.hash
    const m = hash.match(/^#open\/([\w-]+)$/)
    if (m) {
      // Drop the hash so a reload or Back to Portal lands on the board.
      history.replaceState(null, '', window.location.pathname + window.location.search)
      if (m[1] === 'calendar' || m[1] === 'leaderboard') selectTab(m[1])
      else PINNABLE.find(p => p.key === 'tool:' + m[1])?.open()
    } else if (hash.startsWith('#reporting')) {
      setShowReporting(true)
    } else if (hash.startsWith('#analytics') && canAnalytics) {
      setShowAnalytics(true)
    }
  }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  // Admin -> Member App "Open in Coaching" on a member.
  useEffect(() => {
    const open = (e) => {
      if (!(user?.visible_tools || []).includes('coaching')) return
      handleBackToPortal()
      setCoachingClient(e.detail || null)
      setShowCoaching(true)
    }
    window.addEventListener('wcs:open-coaching', open)
    return () => window.removeEventListener('wcs:open-coaching', open)
  }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Send to portal" from GHL into a portal tab that is already open.
  useEffect(() => {
    if (!canWorkflowTransfer) return
    const open = () => { handleBackToPortal(); setShowWorkflowTransfer(true) }
    window.addEventListener('wcs:open-workflow-transfer', open)
    return () => window.removeEventListener('wcs:open-workflow-transfer', open)
  }, [canWorkflowTransfer]) // eslint-disable-line react-hooks/exhaustive-deps

  const openViewKey =
    showDriveHub ? 'tool:drive'
    : showMediaLibrary ? 'tool:media'
    : showHR ? 'tool:hr'
    : showHelpCenter ? 'tool:helpCenter'
    : showTicketsBoard ? 'tool:ticketing'
    : showTrainerAvail ? 'tool:trainerAvail'
    : showGroupX ? 'tool:groupX'
    : showFacility ? 'tool:facility'
    : showTill ? 'tool:till'
    : showCoaching ? 'tool:coaching'
    : showTraining ? 'tool:training'
    : showGhlScripts ? 'tool:ghlScripts'
    : showCommunicationNotes ? 'tool:commNotes'
    : showInventory ? 'tool:inventory'
    : showReceipts ? 'tool:receipts'
    : showForms ? 'tool:forms'
    : showQuizzes ? 'tool:quizzes'
    : showNps ? 'tool:nps'
    : showMarketingTracker ? ({ tracker: 'tool:marketingTracker', needs: 'tool:marketingNeeds', research: 'tool:marketingResearch', workflows: 'tool:workflowMaps' }[marketingSection] || 'tool:marketingTracker')
    : showEventCalendar ? 'tool:eventCalendar'
    : showMemos ? 'tool:memos'
    : showAdsManager ? 'tool:adsManager'
    : showWorkflowTransfer ? 'tool:workflowTransfer'
    : showHub ? 'tool:hub'
    : showProjects ? 'tool:projects'
    : showAnalytics ? 'tool:analytics'
    : null

  // Recent: the last tools and reports opened, newest first.
  const reportSlug = showReporting && hash.startsWith('#reporting/') ? hash.slice('#reporting/'.length) : null
  const analyticsSlug = showAnalytics && hash.startsWith('#analytics/') ? hash.slice('#analytics/'.length) : null
  const currentKey = reportSlug ? 'report:' + reportSlug
    : analyticsSlug ? 'analytics:' + analyticsSlug
    : (openViewKey && openViewKey !== 'tool:analytics') ? openViewKey
    : null
  const onToolsBoard = wcs && !!user && boardMode === 'tools' && !showReceipts
  useEffect(() => {
    if (!onToolsBoard || !canReceipts) return
    let live = true
    receiptsApi.list({ limit: 1 }).then(d => { if (live) setReceiptDrafts(d?.summary?.drafts || 0) }).catch(() => {})
    return () => { live = false }
  }, [onToolsBoard, canReceipts])
  useEffect(() => {
    if (!currentKey) return
    setRecentKeys(prev => { const next = pushRecent(prev, currentKey); saveRecents(next); return next })
  }, [currentKey])

  if (recovery) {
    return (
      <ResetPasswordScreen
        accessToken={recovery.token}
        linkError={recovery.error}
        bgImage={clubPhoto}
        onDone={() => setRecovery(null)}
      />
    )
  }

  if (!user && restoring && kioskMode !== 'dayone') {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center" aria-busy="true">
        <img src="/wcs-logo.png" alt="" className="w-16 h-16 opacity-90" />
      </div>
    )
  }

  if (!user) {
    if (kioskMode === 'dayone') {
      return <div className="min-h-screen bg-bg flex items-center justify-center"><p className="text-text-muted text-sm">Loading Day One Tracker...</p></div>
    }
    return loginStyle === 'new'
      ? <BrandLogin onLogin={handleLogin} />
      : <LoginScreen onLogin={handleLogin} bgImage={clubPhoto} />
  }

  // Kiosk mode: show only Day One Tracker, no header/navigation
  if (kioskMode === 'dayone') {
    return (
      <div className="min-h-screen bg-bg">
        <div className="px-8 py-4">
          <h1 className="text-xl font-black text-text-primary tracking-[-0.5px]">
            <span className="bg-gradient-to-r from-wcs-red to-[#fc8181] bg-clip-text text-transparent">WCS</span>
            {' '}Day One Tracker — {location}
          </h1>
        </div>
        <DayOneTrackerView user={user} onBack={null} location={location} isAdmin={false} />
      </div>
    )
  }

  function switchInstance(key) {
    handleBackToPortal()
    saveInstance(key)
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search)
    // The Marketing shell shares the collapsed-menu setting; pick up any change.
    try { setNavCollapsed(localStorage.getItem('wcs-nav-collapsed') === '1') } catch { /* private mode */ }
    setInstance(key)
  }

  // Marketing instance: its own shell. Only for the owner list; anyone else
  // with a stale saved choice just gets the ops portal.
  if (instance === 'marketing' && canUseMarketingInstance(user?.staff)) {
    return (
      <>
        {user?.impersonating?.active && (
          <div className="sticky top-0 z-[100] flex items-center justify-center gap-3 bg-wcs-red text-white text-sm font-semibold px-4 py-2">
            <span>Viewing as {user.impersonating.target.name} — read-only</span>
          </div>
        )}
        <GlobalProgressBar />
        <Suspense fallback={<p className="loading-card mx-auto block my-6">Loading Marketing…</p>}>
          <MarketingInstance
            user={user}
            onSwitchInstance={switchInstance}
            onSignOut={handleLogout}
            onProfile={() => { switchInstance('ops'); window.location.hash = '#profile'; setShowProfile(true) }}
          />
        </Suspense>
      </>
    )
  }

  const canPickInstance = availableInstances(user?.staff).length > 1
  const isHome = !showAdmin && !showCalendar && !showTrainerAvail && !showGroupX && !showFacility && !showTill && !showCoaching && !showTraining && !showGhlScripts && !showTicketsBoard && !showHelpCenter && !showDrive && !showDriveHub && !showMediaLibrary && !showHR && !showCommunicationNotes && !showLeaderboard && !showReporting && !showMarketingTracker && !showEventCalendar && !showMemos && !showInventory && !showReceipts && !showForms && !showQuizzes && !showNps && !showAdsManager && !showWorkflowTransfer && !showHub && !showProjects && !showAnalytics && !showProfile

  function exitImpersonation() {
    setImpersonateId(null)
    window.location.assign('/')
  }

  function handleBackToPortal() {
    setCalendarClub(null)
    setAdminSection(null)
    // Leaving a report: drop its address too, or the left menu keeps
    // Reporting lit while another page is open.
    if (/^#(reporting|analytics)/.test(window.location.hash)) {
      history.replaceState(null, '', window.location.pathname + window.location.search)
      setHash('')
    }
    setShowAdmin(false)
    setShowCalendar(false)
    setShowTrainerAvail(false)
    setShowGroupX(false)
    setShowFacility(false)
    setShowTill(false)
    setShowCoaching(false)
    setCoachingClient(null)
    // Training's own Back button is .redundant-back (hidden), so the shared
    // Home / nav is the only way out: it has to close Training too.
    setShowTraining(false)
    setShowGhlScripts(false)
    setShowReporting(false)
    setShowMarketingTracker(false)
    setShowEventCalendar(false)
    setShowMemos(false)
    setShowInventory(false)
    setShowReceipts(false)
    setShowLeaderboard(false)
    setShowCommunicationNotes(false)
    setShowHR(false)
    setShowHelpCenter(false)
    setShowTicketsBoard(false); setTicketStartType(null); setTicketNew(false)
    setShowDrive(false)
    // These three are in the isHome check but were never reset here, so going
    // back from Drive Hub / Media Library / Ads Manager left the app in a state
    // that was neither home nor any view.
    setShowDriveHub(false)
    setShowMediaLibrary(false)
    setShowAdsManager(false)
    setShowWorkflowTransfer(false)
    setShowHub(false)
    setShowProjects(false)
    setShowForms(false)
    setShowQuizzes(false)
    setShowNps(false)
    setShowAnalytics(false)
    setShowProfile(false)
    if (window.location.hash) window.location.hash = ''
  }

  // What a Press user may pin, and what pinning it does.
  //
  // Must stay ABOVE activeTab, which reads `pins`. A const referenced before
  // its declaration throws rather than reading undefined, and activeTab only
  // evaluates that branch when a non-tab view is open — so getting this order
  // wrong crashes the whole app the moment a pinned Tool is clicked, while the
  // boards keep working. There is no linter here to catch it.
  //
  // Apps come from lib/apps so a pinned app resolves to exactly the URL the
  // Apps board would have used (the ABC kiosk shim, Milwaukie's Zoho swap).
  // Calendar, Leaderboard and Reporting are absent on purpose: they are already
  // fixed tabs, so pinning one would put the same destination on the bar twice.
  // Anyone who pinned them before this shipped just loses the duplicate — an
  // unresolvable key drops out quietly.
  //
  // Every Tool carries the same gate its board tile has. A pinned tab must
  // never reach a view the user's own board would not have offered; the server
  // gates the data too, but the tab should not be there in the first place.
  const canMedia = (user?.visible_tools || []).includes('drive')
  const PINNABLE = [
    ...appsForLocation({ location, abcUrl: abc.abcUrl, abcLocation: abc.location }).map(t => ({
      key: 'app:' + t.id, kind: 'app', label: t.label, desc: t.description, url: t.url, icon: t.icon,
    })),
    // Board apps that are not in tools.json.
    { key: 'app:insights', kind: 'app', label: 'Insights', desc: 'ABC', url: 'https://app.fitnessbi.com/signin', show: (user?.visible_tools || []).includes('insights') },
    { key: 'app:notifications', kind: 'app', label: 'Send Notifications', desc: 'Member App', url: 'https://westcoaststrength.trainerize.com/app/login', show: (user?.visible_tools || []).includes('notifications') },
    // Custom tiles that are plain links. Group tiles (no url) open a sub-menu
    // inside the board and have nothing to point a tab at, so they are skipped.
    // Mirrors ToolGrid's visibility and manager-only rules.
    ...pinTiles
      .filter(t => t.url)
      .filter(t => {
        if (!user?.visible_tools || user.visible_tools.length === 0) return true
        if (user.visible_tools.includes('tile:' + t.id)) return true
        return !user.visible_tools.some(k => k.startsWith('tile:'))
      })
      .filter(t => !(['indeed', 'operandio', 'vistaprint', 'vista'].includes((t.label || '').toLowerCase())
        && !roleAtLeast(user?.staff?.role, 'manager')))
      .map(t => ({ key: 'app:tile:' + t.id, kind: 'app', label: t.label, desc: t.description || '', url: t.url })),
    { key: 'tool:drive', label: 'Shared Drive', desc: 'Documents', open: () => setShowDriveHub(true) },
    { key: 'tool:media', label: 'Media Library', desc: 'Assets', show: canMedia, open: () => setShowMediaLibrary(true) },
    { key: 'tool:hr', label: 'HR Docs', desc: 'Documents', show: roleAtLeast(user?.staff?.role, 'manager'), open: () => setShowHR(true) },
    { key: 'tool:helpCenter', label: 'Help Center', desc: 'Guides', open: () => setShowHelpCenter(true) },
    { key: 'tool:ticketing', label: 'Tickets', desc: 'Submit & Track', open: () => setShowTicketsBoard(true) },
    { key: 'tool:trainerAvail', label: 'D1 Availability', desc: 'Trainers', open: () => setShowTrainerAvail(true) },
    { key: 'tool:commNotes', label: 'Comm Notes', desc: 'Member notes', open: () => setShowCommunicationNotes(true) },
    { key: 'tool:groupX', label: 'Group X', desc: 'Classes', show: (user?.visible_tools || []).includes('groupX'), open: () => setShowGroupX(true) },
    { key: 'tool:facility', label: 'Courts & Pool', desc: 'Schedules', show: (user?.visible_tools || []).includes('facility'), open: () => setShowFacility(true) },
    { key: 'tool:till', label: 'Till', desc: 'Cash in / out', show: (user?.visible_tools || []).includes('till'), open: () => setShowTill(true) },
    { key: 'tool:coaching', label: 'Coaching', desc: 'Clients & programs', show: (user?.visible_tools || []).includes('coaching'), open: () => setShowCoaching(true) },
    { key: 'tool:training', label: 'Training', desc: 'Practice missions', show: (user?.visible_tools || []).includes('training'), open: () => setShowTraining(true) },
    { key: 'tool:ghlScripts', label: 'Workflows & Scripts (GHL)', desc: 'SMS & call scripts', show: (user?.visible_tools || []).includes('ghlScripts'), open: () => setShowGhlScripts(true) },
    { key: 'tool:eventCalendar', label: 'Event Calendar', desc: 'Club events', show: (user?.visible_tools || []).includes('eventCalendar'), open: () => setShowEventCalendar(true) },
    { key: 'tool:memos', label: 'Memos', desc: 'Monthly club memo', show: (user?.visible_tools || []).includes('memos'), open: () => setShowMemos(true) },
    { key: 'tool:inventory', label: 'Inventory', desc: 'Stock', show: (user?.visible_tools || []).includes('inventory'), open: () => setShowInventory(true) },
    { key: 'tool:receipts', label: 'Receipts', desc: 'Receipt logbook', show: canReceipts, open: () => setShowReceipts(true) },
    // Both were ungated here while their board tiles were gated, so the picker
    // offered a shortcut the board would have withheld. Now that Forms lives
    // inside the Marketing folder and Feedback inside Admin, the pins carry the
    // same gate their new homes do.
    { key: 'tool:forms', label: 'Forms', desc: 'Signups', show: isAdmin || (user?.visible_tools || []).includes('forms'), open: () => setShowForms(true) },
    { key: 'tool:quizzes', label: 'Quiz Funnels', desc: 'Lead quizzes', show: isAdmin || (user?.visible_tools || []).includes('quizzes'), open: () => setShowQuizzes(true) },
    { key: 'tool:nps', label: 'Feedback', desc: 'Member surveys', show: isAdmin, open: () => setShowNps(true) },
    { key: 'tool:marketingTracker', label: 'Marketing Tracker', desc: 'Campaigns', icon: 'reporting', show: mAccess.tracker, open: () => openMarketing('tracker') },
    { key: 'tool:marketingNeeds', label: 'Needs List', desc: 'Marketing requests', show: mAccess.needs, open: () => openMarketing('needs') },
    { key: 'tool:marketingResearch', label: 'Research', desc: 'Local events', show: mAccess.research, open: () => openMarketing('research') },
    { key: 'tool:workflowMaps', label: 'Workflows', desc: 'Workflow maps', show: mAccess.workflows, open: () => openMarketing('workflows') },
    { key: 'tool:adsManager', label: 'Ads Manager', desc: 'Meta', show: isAdmin, open: () => setShowAdsManager(true) },
    { key: 'tool:workflowTransfer', label: 'Workflow Transfer', desc: 'GHL import/export', show: canWorkflowTransfer, open: () => setShowWorkflowTransfer(true) },
    { key: 'tool:hub', label: 'Hub', desc: 'Your tasks', show: canHub, open: () => setShowHub(true) },
    { key: 'tool:projects', label: 'Projects', desc: 'Team tasks', show: canProjects, open: () => setShowProjects(true) },
    { key: 'tool:analytics', label: 'Analytics', desc: 'Company Reports', icon: 'reporting', show: canAnalytics, open: () => { window.location.hash = '#analytics'; setShowAnalytics(true) } },
  ]
    .map(item => (item.kind ? item : { ...item, kind: 'tool' }))
    .filter(item => item.show !== false)

  // Resolve saved keys to catalog entries, dropping any that no longer apply —
  // a role change or a retired tool should quietly lose its tab, not crash.
  // Tools get handleBackToPortal first so pinning behaves like a tab, not a
  // stack: you land on the view, never underneath whatever was already open.
  // Every report too, so search reaches a report in one step instead of
  // Reporting first. Analytics reports follow the Analytics gate.
  const paletteReports = [
    ...reportingSearchList(user).map(r => ({
      key: 'report:' + r.key, label: r.label, desc: r.desc ? 'Reporting · ' + r.desc : 'Reporting', icon: 'reporting', kind: 'report',
      open: () => { handleBackToPortal(); window.location.hash = '#reporting/' + r.key; setShowReporting(true) },
    })),
    ...(canAnalytics ? ANALYTICS_REPORTS.filter(r => ownerAllows(r.key, user?.staff)).map(r => ({
      key: 'analytics:' + r.key, label: r.label, desc: 'Analytics' + (r.desc ? ' · ' + r.desc : ''), icon: 'reporting', kind: 'analytics',
      open: () => { handleBackToPortal(); window.location.hash = '#analytics/' + r.key; setShowAnalytics(true) },
    })) : []),
  ]
  // Admins: every Admin tool, so one (Staff, say) can be pinned to the side
  // menu or found from search. Hub stays with its owner.
  const ADMIN_PEOPLE = new Set(['staff', 'import', 'employee-roster', 'roles-v2', 'paychex'])
  const adminShortcuts = isAdmin
    ? ADMIN_TILES.filter(t => t.key !== 'hub' || canHub).map(t => ({
        key: 'admin:' + t.key, label: t.label, desc: 'Admin' + (t.desc ? ' · ' + t.desc : ''),
        icon: ADMIN_PEOPLE.has(t.key) ? 'users' : 'gear', kind: 'admin',
        open: () => { handleBackToPortal(); setAdminSection(t.key); setShowAdmin(true) },
      }))
    : []
  // What can be pinned. The WCS side menu also takes single reports and Admin
  // tools, and holds more than the Press/Athletic top bar has room for.
  const pinCatalog = wcs ? [...PINNABLE, ...paletteReports, ...adminShortcuts] : PINNABLE
  const pinMax = wcs ? MAX_PINNED_SIDE : MAX_PINNED
  const pins = pinned
    .map(key => pinCatalog.find(p => p.key === key))
    .filter(Boolean)
    .slice(0, pinMax)
    .map(p => (p.kind === 'app' ? p : { ...p, open: () => { handleBackToPortal(); p.open() } }))
    // Counts are per-pin rather than a prop on the nav, so a second tab that
    // wants one later is a line here and nothing else.
    .map(p => ((p.key === 'tool:ticketing' || p.key === 'tool:hub') && openTickets ? { ...p, badge: openTickets } : p))

  // Which view is open, named the way the pin catalog names it, so a pinned
  // tab can light up when you are inside it.
  // Calendar, Leaderboard and Reporting are absent: they are fixed tabs, so
  // activeTab resolves them above without ever consulting this.

  // Which Press nav tab is lit. Apps and Tools are both "home" — they differ
  // only in which column of the board renders — so they fall out of boardMode.
  // A view that is open but has no tab leaves activeTab null, which is what
  // puts the Back chip in the nav — see the invariant in PortalNav.
  const activeTab =
    showReporting ? 'reporting'
    : showAnalytics ? 'analytics'
    : showCalendar ? 'calendar'
    : showLeaderboard ? 'leaderboard'
    : isHome ? boardMode
    : (openViewKey && pins.some(p => p.key === openViewKey)) ? openViewKey
    : null

  // Tiles the Press nav already carries as tabs. The Tools board omits them so
  // it is strictly "everything that is not on the bar and not an app".
  const NAV_OWNED_TILES = ['calendar', 'leaderboard', 'reporting']

  function selectTab(key) {
    handleBackToPortal()   // also clears showAdmin
    if (key === 'reporting') {
      window.location.hash = '#reporting'
      setShowReporting(true)
    } else if (key === 'analytics') {
      openAnalytics()
    } else if (key === 'calendar') {
      setShowCalendar(true)
    } else if (key === 'leaderboard') {
      setShowLeaderboard(true)
    } else {
      // 'home' | 'apps' | 'tools' — all land on the shell's home surface:
      // the dashboard, or the board showing one column.
      setBoardMode(key)
    }
  }

  // What ⌘K can reach: the nav destinations, then every Tool and App this
  // person may open (PINNABLE carries the same gates as their tiles). A Tool
  // closes whatever is open first, so search behaves like a tab, not a stack.
  const paletteDestinations = navDestinations(user?.staff?.role).map(d => ({
    key: 'go:' + d.key, label: d.label, icon: d.icon, kind: 'go', open: () => selectTab(d.key),
  }))
  // Every ticket type too, so "new hire ticket" opens that form directly.
  const canTickets = PINNABLE.some(p => p.key === 'tool:ticketing')
  const paletteTickets = (canTickets ? ticketTypes : []).map(t => ({
    key: 'ticket:' + t.id, label: `${t.name} ticket`, desc: 'New ticket' + (t.description ? ' · ' + t.description : ''), icon: 'ticketing', kind: 'ticket',
    open: () => { handleBackToPortal(); setTicketStartType(t.id); setShowTicketsBoard(true) },
  }))
  const paletteCatalog = PINNABLE.map(p => (p.kind === 'app' ? p : { ...p, open: () => { handleBackToPortal(); p.open() } }))

  // Live lines on the WCS Tools tiles, from counts the portal already has.
  const toolLive = {
    tickets: openTickets ? { text: `${openTickets} open`, tone: 'alert' } : { text: 'All clear', tone: 'good' },
    receipts: receiptDrafts ? { text: `${receiptDrafts} to finish`, tone: 'alert' } : null,
  }
  const recentPool = [...paletteCatalog.filter(c => c.kind !== 'app'), ...paletteReports]
  const recents = recentKeys
    .filter(k => k !== currentKey)
    .map(k => recentPool.find(c => c.key === k))
    .filter(Boolean)
    .slice(0, 3)

  // Breadcrumb for the top bar: where you are, and one click back up.
  const labelOf = (key) => recentPool.find(c => c.key === key)?.label
  const crumbs = (() => {
    if (showAdmin) return [{ label: 'Admin' }]
    if (showProfile) return [{ label: 'Profile' }]
    if (showReporting) return [{ label: 'Reporting', onClick: reportSlug ? () => selectTab('reporting') : undefined }, ...(reportSlug && labelOf('report:' + reportSlug) ? [{ label: labelOf('report:' + reportSlug) }] : [])]
    if (showAnalytics) return [{ label: 'Reporting', onClick: () => selectTab('reporting') }, { label: 'Analytics', onClick: analyticsSlug ? () => selectTab('analytics') : undefined }, ...(analyticsSlug && labelOf('analytics:' + analyticsSlug) ? [{ label: labelOf('analytics:' + analyticsSlug) }] : [])]
    if (showCalendar) return [{ label: 'Calendar' }]
    if (showLeaderboard) return [{ label: 'Leaderboard' }]
    if (openViewKey && labelOf(openViewKey)) return [{ label: 'Tools', onClick: () => selectTab('tools') }, { label: labelOf(openViewKey) }]
    if (isHome) return [{ label: { home: 'Home', apps: 'Apps', tools: 'Tools' }[boardMode] || 'Home' }]
    return null
  })()


  return (
    <div className={`min-h-screen bg-bg flex flex-col relative${press ? ' has-shell' : ''}`}>
      {user?.impersonating?.active && (
        <div className="sticky top-0 z-[100] flex items-center justify-center gap-3 bg-wcs-red text-white text-sm font-semibold px-4 py-2">
          <span>👁 Viewing as {user.impersonating.target.name} ({user.impersonating.target.role}) — read-only</span>
          <button type="button" onClick={exitImpersonation} className="underline font-bold">Exit</button>
        </div>
      )}
      <GlobalProgressBar />
      {/* Location background image — persists on all views */}
      {shellBg && (
        <>
          <div className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url(${shellBg})` }} />
          <div className="fixed inset-0 z-0 bg-black" style={{ opacity: bgPrefs.backgroundDim / 100 }} />
        </>
      )}
      {pickingInstance && <InstancePicker staff={user?.staff} current="ops" onClose={() => setPickingInstance(false)} onPick={(k) => { setPickingInstance(false); switchInstance(k) }} onSignOut={handleLogout} />}
      {press ? (
        <PortalNav
          active={activeTab}
          closable={wcs && !isHome}
          onSelect={selectTab}
          canAnalytics={canAnalytics}
          onBack={handleBackToPortal}
          pins={pins}
          onOpenPicker={() => setShowPinPicker(true)}
          onAdmin={() => { handleBackToPortal(); setShowAdmin(true) }}
          onSignOut={handleLogout}
          onProfile={() => { window.location.hash = '#profile'; setShowProfile(true) }}
          onSearch={() => setShowPalette(true)}
          recents={wcs ? recents : undefined}
          crumbs={wcs ? crumbs : undefined}
          collapsed={wcs && navCollapsed}
          onToggleCollapse={wcs ? () => setNavCollapsed(c => !c) : undefined}
          userName={user?.staff?.display_name || user?.staff?.email}
          location={location}
          isAdmin={isAdmin}
          userRole={user?.staff?.role}
          onSwitchPortal={canPickInstance ? () => setPickingInstance(true) : undefined}
          multiInstance={canPickInstance}
          rightSlot={<><span className="hidden md:contents"><InstanceSwitcher staff={user?.staff} current="ops" onChange={switchInstance} /></span><WhatsNew user={user} bgImage={null} /></>}
          points={
            // Rank and points used to sit in the board's banner strip, which
            // Press drops. Same audience as that strip and as Quick Actions:
            // below corporate. Clicking opens the Leaderboard.
            roleAtLeast(user?.staff?.role, 'corporate')
              ? null
              : <PointsChip location={location} onOpen={() => selectTab('leaderboard')} />
          }
          quickActions={
            // Book Gym Tour / Book Day Ones / Submit VIPs used to sit in the
            // board's banner strip, which Press drops. Same audience as before:
            // the strip was hidden from corporate and above, so directors and
            // admins never had these. QuickActions hides itself when the club
            // has none of the three URLs configured.
            roleAtLeast(user?.staff?.role, 'corporate') ? null : <QuickActions location={location} />
          }
        />
      ) : (
      <header className="flex items-center justify-between px-8 py-3 max-w-3xl mx-auto w-full relative z-10">
        <div className="flex items-center gap-3">
          {!isHome && (
            <button
              onClick={handleBackToPortal}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/30 bg-white/90 text-text-primary hover:bg-white transition-colors shadow-sm"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              {showAdmin ? 'Back to Portal' : 'Back'}
            </button>
          )}
          <img src="/wcs-logo.png" alt="WCS" className="h-10 w-10 rounded-full" />
          <h1 className={`text-2xl font-black tracking-[-0.5px] ${bgImage ? 'text-white' : 'text-text-primary'}`}>Portal</h1>
        </div>
        <div className="flex items-center gap-4">
          <span className="hidden md:contents"><InstanceSwitcher staff={user?.staff} current="ops" onChange={switchInstance} variant={bgImage ? 'photo' : 'press'} /></span>
          <WhatsNew user={user} bgImage={bgImage} />
          {isAdmin && (
            <button
              onClick={() => setShowAdmin(true)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                bgImage
                  ? 'border-white/30 bg-white/10 text-white/80 hover:text-white hover:border-white/60'
                  : 'border-border bg-surface text-text-muted hover:text-wcs-red hover:border-wcs-red'
              }`}
            >
              Admin
            </button>
          )}
          <span className={`text-sm font-semibold uppercase tracking-[0.8px] ${bgImage ? 'text-white/70' : 'text-text-muted'}`}>{location}</span>
          <UserMenu
            name={user?.staff?.display_name || user?.staff?.email}
            variant={bgImage ? 'photo' : 'plain'}
            onProfile={() => { window.location.hash = '#profile'; setShowProfile(true) }}
            onSignOut={handleLogout}
            onSwitchPortal={canPickInstance ? () => setPickingInstance(true) : undefined}
          />
        </div>
      </header>
      )}

      {/* WCS: an opened tool's own header card stays frozen under the top bar
          while its content scrolls (reports have their own fixed toolbar). */}
      <div className={'relative z-10 flex-1 flex flex-col' + (press && wcs && !isHome && !showReporting && !showAnalytics ? ' wcs-view' : '')}>
      {showAdmin ? (
        <Suspense fallback={<p className="loading-card mx-auto block my-6">Loading…</p>}><AdminPanel key={adminSection || 'admin'} initialSection={adminSection} onBack={() => { setShowAdmin(false); setAdminSection(null) }} isElectron={isElectron} onLocationChange={(loc) => { setLocationOverride(loc); localStorage.setItem('wcs_location_override', loc) }} userRole={user?.staff?.role} canHub={canHub} /></Suspense>
      ) : showProfile ? (
        <ProfileView user={user} onBackgroundUrlChange={setBackgroundUrl} />
      ) : showCalendar ? (
        <CalendarView key={calendarClub?.id || 'own'} user={user} onBack={() => { setShowCalendar(false); setCalendarClub(null) }} location={location} isAdmin={isAdmin} initialClub={calendarClub} />
      ) : showTrainerAvail ? (
        <TrainerAvailabilityView user={user} onBack={() => setShowTrainerAvail(false)} location={location} isAdmin={seesAllClubs} />
      ) : showGroupX ? (
        <GroupXHub
          onBack={() => setShowGroupX(false)}
          canEdit={(user?.visible_tools || []).includes('groupX:schedule-edit')}
          canRecord={(user?.visible_tools || []).includes('groupX:attendance')}
        />
      ) : showFacility ? (
        <div className="w-full max-w-[1400px] mx-auto px-8 pb-12">
          <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border px-4 py-2.5 mb-3 flex items-center gap-3">
            <button onClick={() => setShowFacility(false)}
              className="redundant-back text-sm text-tile-sub hover:text-text-primary shrink-0">&larr; Back</button>
            <span className="text-border" aria-hidden="true">|</span>
            <h2 className="text-sm font-bold text-text-primary">Courts &amp; Pool</h2>
          </div>
          <FacilityView canEdit={(user?.visible_tools || []).includes('facility:schedule-edit')} />
        </div>
      ) : showTill ? (
        <TillCashView user={user} onBack={() => setShowTill(false)} location={location} />
      ) : showCoaching ? (
        <CoachingApp key={coachingClient ? `${coachingClient.member_id}|${coachingClient.club_number}` : 'home'} user={user} initialClient={coachingClient} onBack={() => { setShowCoaching(false); setCoachingClient(null) }} />
      ) : showTraining ? (
        <TrainingApp onBack={() => { if (window.location.hash.startsWith('#training')) history.replaceState(null, '', window.location.pathname + window.location.search); setShowTraining(false) }} />
      ) : showGhlScripts ? (
        <div className="w-full max-w-[1400px] mx-auto px-8 pb-12">
          <div className="bg-surface/95 backdrop-blur-sm rounded-xl border border-border px-4 py-2.5 mb-3 flex items-center gap-3">
            <button onClick={() => setShowGhlScripts(false)}
              className="redundant-back text-sm text-tile-sub hover:text-text-primary shrink-0">&larr; Back</button>
            <span className="text-border" aria-hidden="true">|</span>
            <h2 className="text-sm font-bold text-text-primary">Workflows &amp; Scripts (GHL)</h2>
          </div>
          <DripCampaigns />
        </div>
      ) : showTicketsBoard ? (
        <TicketsBoardView key={ticketStartType || (ticketNew ? 'new' : 'board')} startType={ticketStartType} startNew={ticketNew} onBack={() => { setShowTicketsBoard(false); setTicketStartType(null); setTicketNew(false) }} user={user} />
      ) : showDriveHub ? (
        <DriveHub
          onBack={() => setShowDriveHub(false)}
          onDrive={() => { setShowDriveHub(false); setShowDrive(true) }}
          onMedia={() => { setShowDriveHub(false); setShowMediaLibrary(true) }}
          canMedia={(user?.visible_tools || []).includes('drive')}
        />
      ) : showDrive ? (
        <DriveView onBack={() => setShowDrive(false)} />
      ) : showHelpCenter ? (
        <HelpCenterView user={user} onBack={() => setShowHelpCenter(false)} />
      ) : showHR ? (
        <HRView user={user} onBack={() => setShowHR(false)} />
      ) : showCommunicationNotes ? (
        <CommunicationNotesView user={user} onBack={() => setShowCommunicationNotes(false)} />
      ) : showLeaderboard ? (
        <LeaderboardView user={user} onBack={() => setShowLeaderboard(false)} location={location} />
      ) : showReporting ? (
        <ReportingView
          user={user}
          onBack={() => { window.location.hash = ''; setShowReporting(false) }}
          location={location}
          isAdmin={isAdmin}
          // Null below manager, which is what hides the toggle entirely: a
          // manager must not be shown a surface their own board would never
          // have offered them.
          onAnalytics={canAnalytics ? openAnalytics : null}
        />
      ) : showMarketingTracker ? (
        <MarketingTrackerView key={marketingSection} access={mAccess} section={marketingSection} onBack={() => setShowMarketingTracker(false)} />
      ) : showEventCalendar ? (
        <MarketingTrackerView eventMode onBack={() => setShowEventCalendar(false)} />
      ) : showMemos ? (
        <MemosView user={user} onBack={() => setShowMemos(false)} />
      ) : showInventory ? (
        <InventoryView onBack={() => setShowInventory(false)} location={location} isAdmin={isAdmin} user={user} />
      ) : showReceipts ? (
        // No onBack: the portal nav already carries Back on desktop. The
        // detail screen keeps its own back, which steps to the list.
        <ReceiptsApp Header={MobileHeader} />
      ) : showMediaLibrary ? (
        <MediaLibraryView onBack={() => setShowMediaLibrary(false)} userRole={user?.staff?.role} />
      ) : showForms ? (
        <FormsView onBack={handleBackToPortal} me={user.staff} />
      ) : showQuizzes ? (
        <FormsView kind="quiz" onBack={handleBackToPortal} me={user.staff} />
      ) : showNps ? (
        <NpsView onBack={handleBackToPortal} />
      ) : showAnalytics && canAnalytics ? (
        <AnalyticsView
          user={user}
          onBack={() => { window.location.hash = ''; setShowAnalytics(false) }}
          location={location}
          isAdmin={isAdmin}
          canAnalytics={canAnalytics}
          onReporting={openReporting}
        />
      ) : showAdsManager && isAdmin ? (
        <AdsManagerView onBack={() => setShowAdsManager(false)} />
      ) : showWorkflowTransfer && canWorkflowTransfer ? (
        <WorkflowTransferView onBack={() => setShowWorkflowTransfer(false)} />
      ) : showProjects && canProjects ? (
        <ProjectsView onBack={() => { setShowProjects(false); setProjectsTaskId(null) }} openTaskId={projectsTaskId} />
      ) : showHub && canHub ? (
        <HubView onBack={() => setShowHub(false)} openTickets={openTickets}
          onOpenTickets={() => { setShowHub(false); setShowTicketsBoard(true) }} />
      ) : (
        press && boardMode === 'home' ? (
        <main className="flex-1 pb-12">
          <PortalHome
            theme={theme}
            user={user}
            location={location}
            locationId={user.staff.locations?.find(l => l.is_primary)?.id}
            catalog={paletteCatalog}
            pins={pins}
            onSearch={() => setShowPalette(true)}
            onSelect={selectTab}
            onOpenPicker={() => setShowPinPicker(true)}
            showLeaderboard={!roleAtLeast(user?.staff?.role, 'corporate')}
            onOpenCalendar={club => { selectTab('calendar'); setCalendarClub(club) }}
            onNewTicket={() => { handleBackToPortal(); setTicketNew(true); setShowTicketsBoard(true) }}
          />
        </main>
        ) : (
        <main className={`flex-1 flex items-start pt-1 pb-12${press ? ' press-single' : ''}`}>
          <ToolGrid live={wcs ? toolLive : undefined} only={press ? (boardMode === 'apps' ? 'apps' : 'tools') : undefined} exclude={press ? NAV_OWNED_TILES : undefined} driveInTools={press} abcUrl={abc.abcUrl} abcLocation={abc.location} location={location} visibleTools={user.visible_tools} locationId={user.staff.locations?.find(l => l.is_primary)?.id} onCalendar={() => setShowCalendar(true)} onTrainerAvail={() => setShowTrainerAvail(true)} onLeaderboard={() => setShowLeaderboard(true)} onHR={() => setShowHR(true)} onHelpCenter={() => setShowHelpCenter(true)} onTicketsBoard={() => setShowTicketsBoard(true)} onDrive={() => setShowDriveHub(true)} onCommunicationNotes={() => setShowCommunicationNotes(true)} onReporting={() => { window.location.hash = '#reporting'; setShowReporting(true) }} onMarketingSection={openMarketing} onEventCalendar={() => setShowEventCalendar(true)} onMemos={() => setShowMemos(true)} onInventory={() => setShowInventory(true)} onReceipts={canReceipts ? () => setShowReceipts(true) : undefined} onForms={() => setShowForms(true)} onQuizzes={() => setShowQuizzes(true)} onNps={() => setShowNps(true)} onGroupX={() => setShowGroupX(true)} onFacility={() => setShowFacility(true)} onTill={() => setShowTill(true)} onCoaching={() => setShowCoaching(true)} onTraining={() => setShowTraining(true)} onGhlScripts={() => setShowGhlScripts(true)} onAdsManager={() => setShowAdsManager(true)} onWorkflowTransfer={canWorkflowTransfer ? () => setShowWorkflowTransfer(true) : undefined} onHub={canHub ? () => setShowHub(true) : undefined} onProjects={canProjects ? () => setShowProjects(true) : undefined} userRole={user.staff?.role} userName={user.staff?.display_name || user.staff?.first_name || ''} marketingAddon={!!user.staff?.marketing_addon} marketingCaps={mAccess} customReports={user.staff?.custom_reports || []} />
        </main>
        )
      )}
      </div>

      <p className="fixed bottom-2 right-3 text-[10px] font-medium text-white/80 bg-black/30 backdrop-blur-sm rounded px-2 py-0.5 select-none pointer-events-none">
        Portal v1.3.7{window.wcsElectron?.version ? ` · App v${window.wcsElectron.version}` : ''}
      </p>

      {press && (
        <CommandPalette
          open={showPalette}
          onClose={() => setShowPalette(false)}
          destinations={paletteDestinations}
          catalog={paletteCatalog}
          reports={[...paletteReports, ...paletteTickets, ...adminShortcuts]}
        />
      )}

      {press && showPinPicker && (
        <PinPicker
          catalog={pinCatalog}
          pinned={pinned.filter(k => pinCatalog.some(p => p.key === k))}
          max={pinMax}
          onToggle={(key) => setPinnedState(togglePin(key, pinMax))}
          onClose={() => setShowPinPicker(false)}
        />
      )}

      {savePrompt && (
        <SaveCredentialToast
          service={savePrompt.service}
          username={savePrompt.username}
          onRespond={(accepted) => {
            if (window.wcsElectron?.respondSavePrompt) {
              window.wcsElectron.respondSavePrompt(accepted)
            }
            setSavePrompt(null)
          }}
        />
      )}
    </div>
  )
}
