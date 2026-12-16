import React, { useState, useEffect, useCallback } from 'react'
import { showWelcome, firstNameOf } from '../components/welcome'
import { getMe, getToken, onAuthExpired, logout } from '../lib/api'
import { logEvent } from '../lib/audit'
import GlobalProgressBar from '../components/GlobalProgressBar'
import LoginScreen from './components/LoginScreen'
import BrandLogin from '../components/login/BrandLogin'
import { useLoginStyle } from '../components/login/loginStyle'
import MobileHeader from './components/MobileHeader'
import BrandTabBar from './brand/BrandTabBar'
import { rememberSplashName } from './brand/BrandSplash'
import BrandLeaderboard from './brand/BrandLeaderboard'
import HomeScreen from './components/HomeScreen'
import ReportsHome, { REPORT_GROUPS } from './components/reports/ReportsHome'
import WcsLoadingMark from '../components/WcsLoadingMark'
import MobileReportShell from './components/reports/MobileReportShell'
import MobileClubHealth from './components/reports/MobileClubHealth'
import MobileMembership from './components/reports/MobileMembership'
import MobileCancels from './components/reports/MobileCancels'
import MobilePTReport from './components/reports/MobilePTReport'
import MobileMarketing from './components/reports/MobileMarketing'
import MobileGoogleMarketing from './components/reports/MobileGoogleMarketing'
import MobileOperations from './components/reports/MobileOperations'
import MobileCalendar from './components/MobileCalendar'
import MobileLeaderboard from './components/MobileLeaderboard'
import MobileCommunicationNotes from './components/MobileCommunicationNotes'
import MobileHR from './components/MobileHR'
import MobileTicketing from './components/MobileTicketing'
import CoachingApp from '../components/coaching/CoachingApp.jsx'
import MobilePTRoster from './components/reports/MobilePTRoster'
import MobileCheckins from './components/reports/MobileCheckins'
import MobilePTSessions from './components/reports/MobilePTSessions'
import MobilePTNewClients from './components/reports/MobilePTNewClients'
import MobileSessionFrequency from './components/reports/MobileSessionFrequency'
import MobileDeactivatedPT from './components/reports/MobileDeactivatedPT'
import MobilePTHealth from './components/reports/MobilePTHealth'
import MobilePayroll from './components/reports/MobilePayroll'
import MobileChallenge from './components/reports/MobileChallenge'
import MobileRevenue from './components/reports/MobileRevenue'
import MobileMarketingTracker from './components/MobileMarketingTracker'
import MobileInventory from './components/MobileInventory'
import ReceiptsApp from '../components/receipts/ReceiptsApp'
import MobileRenderStatus from './components/MobileRenderStatus'
// KPIs + Audits reuse the (responsive) desktop report components on mobile.
import KpiReport from '../components/reports/KpiReport'
import AuditsReport from '../components/reports/AuditsReport'
import { getReportInfo } from '../lib/reportInfo'
import { marketingAccess } from '../config/marketingAccess'
// Analytics reuses the desktop report registry wholesale — see MobileAnalytics.
import {
  MobileAnalyticsHome, MobileAnalyticsReport, MobileFavoriteStar, reportHidesDates, reportLabel,
} from './components/analytics/MobileAnalytics'
import { getTheme, THEME_EVENT, usesTopNav } from '../lib/theme'
import { hydrateUiPrefs, startUiPrefsSync } from '../lib/uiPrefs'
import { invalidate as invalidateApiCache } from '../lib/apiCache'
import { LOCATION_BACKGROUNDS } from '../config/locations'
import { availableInstances, readInstance } from '../config/instances'
import { INSTANCE_EVENT } from '../components/InstancePicker'
import MobileMarketingApp from './marketing/MobileMarketingApp'

// Icons for bottom tab bar (Heroicons outline)
function HomeIcon({ active }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-6 h-6 ${active ? 'text-wcs-red' : 'text-text-muted'}`}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955a1.126 1.126 0 011.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
    </svg>
  )
}

function ReportsIcon({ active }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-6 h-6 ${active ? 'text-wcs-red' : 'text-text-muted'}`}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
    </svg>
  )
}

function ToursIcon({ active }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-6 h-6 ${active ? 'text-wcs-red' : 'text-text-muted'}`}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
    </svg>
  )
}

function DayOneIcon({ active }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-6 h-6 ${active ? 'text-wcs-red' : 'text-text-muted'}`}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15a2.25 2.25 0 012.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25zM6.75 12h.008v.008H6.75V12zm0 3h.008v.008H6.75V15zm0 3h.008v.008H6.75V18z" />
    </svg>
  )
}

function ToolsIcon({ active }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-6 h-6 ${active ? 'text-wcs-red' : 'text-text-muted'}`}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
    </svg>
  )
}

function CalendarIcon({ active }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-6 h-6 ${active ? 'text-wcs-red' : 'text-text-muted'}`}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
    </svg>
  )
}


/**
 * A message with nothing else on the screen.
 *
 * ON A CARD, because Classic paints a club photo behind every view and these
 * were bare dark text laid straight on it. The three of them are the only
 * places in the app that render a sentence with no surface under it, and each
 * is a dead end — the empty analytics gate, a desktop-only report, a bad route
 * — so the one time somebody sees one is the one time it has to be readable.
 */
function StandaloneMessage({ children }) {
  return (
    <div className="mt-6 bg-surface rounded-2xl border border-border shadow-sm px-4 py-8 text-center text-sm text-text-muted">
      {children}
    </div>
  )
}

const TOOL_ROUTES = ['calendar', 'tours', 'dayone', 'leaderboard', 'marketing-tracker', 'inventory', 'receipts', 'ticketing','ticketing/new', 'hr', 'coaching', 'render-status']

function getActiveTab(route) {
  if (route === 'home' || route === '') return 'home'
  // Analytics is reached from the Reports hub (it sits under Reporting, as on
  // desktop), so it lights the Reports tab. Its own manager+ gate still holds.
  if (route.startsWith('analytics')) return 'reports'
  if (route.startsWith('reports')) return 'reports'
  // Calendar and every other tool live under the Tools tab now.
  if (route === 'tools' || TOOL_ROUTES.some(r => route === r || route.startsWith(r + '/'))) return 'tools'
  return 'home'
}

export default function MobileApp({ onReady }) {
  const loginStyle = useLoginStyle()
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [route, setRoute] = useState(window.location.hash.slice(1) || 'home')
  // Which instance this phone is on. Both live inside this app: picking one
  // in the Instance screen saves it and fires INSTANCE_EVENT, which lands here.
  const [instance, setInstance] = useState(readInstance)
  useEffect(() => {
    const on = (e) => {
      setInstance(e.detail || readInstance())
      setRoute(window.location.hash.slice(1) || 'home')
      document.querySelector('.b-main')?.scrollTo?.(0, 0)
    }
    window.addEventListener(INSTANCE_EVENT, on)
    return () => window.removeEventListener(INSTANCE_EVENT, on)
  }, [])

  // Appearance is DESKTOP'S TO SET AND MOBILE'S TO FOLLOW. The theme lives per
  // user on the server (user_ui_preferences.prefs), so hydrating it here is the
  // whole of "follow whatever they picked on the desktop" — there is no mobile
  // picker and deliberately no push back up, which is why startUiPrefsSync is
  // not called. Mobile is a reader of this setting, not a second author of it.
  const [theme, setTheme] = useState(getTheme)
  const press = usesTopNav(theme) // Press and Athletic share this shell

  useEffect(() => {
    // hydrateUiPrefs applies the server row through setPrefs, which fires this
    // event; listening rather than reading the promise means a change made in
    // another tab lands here too.
    const onChange = () => setTheme(getTheme())
    window.addEventListener(THEME_EVENT, onChange)
    return () => window.removeEventListener(THEME_EVENT, onChange)
  }, [])

  // The OS paints the status bar from this tag, somewhere no CSS can reach, so
  // it has to be set imperatively. mobile.html handles the pre-paint case; this
  // handles the theme arriving from the server a moment later.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', press ? '#ffffff' : '#1a1a2e')
  }, [press])

  // Keyed on staff id so signing in as somebody else re-pulls rather than
  // inheriting the previous person's look on a shared phone.
  useEffect(() => {
    if (!user?.staff?.id) return
    // Started before the pull, as the desktop does. Without it this app READ
    // the server's preferences and never wrote any back: a report starred on a
    // phone lived in that browser's localStorage and was gone the next time
    // hydrate overwrote it with the server's copy. Idempotent, so the
    // re-run on a different staff id does not stack listeners.
    startUiPrefsSync()
    hydrateUiPrefs().catch(() => {})
  }, [user?.staff?.id])

  // Pull-to-refresh for the Analytics reports.
  const [analyticsNonce, setAnalyticsNonce] = useState(0)
  const refreshAnalytics = useCallback(async () => {
    // Only the analytics responses: clearing the whole cache would also throw
    // away the app settings and report visibility this screen just loaded, for
    // no benefit to the reader.
    invalidateApiCache('/analytics')
    setAnalyticsNonce(n => n + 1)
    // A beat before the spinner clears, so a fast cache-warm reply does not
    // flash the indicator in and out too quickly to read as anything.
    await new Promise(r => setTimeout(r, 250))
  }, [])

  useEffect(() => {
    function onHashChange() {
      setRoute(window.location.hash.slice(1) || 'home')
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // Auto-redirect to login when token expires
  useEffect(() => {
    return onAuthExpired(() => {
      setUser(null)
      navigate('home')
    })
  }, [])

  // Staff stay signed in until they tap Sign out. Opening the app with no
  // signal (or while the server wakes up) must not cost them the session, so
  // only a real auth failure clears the token: api.js does that itself, after
  // the server rejects the refresh token, and fires onAuthExpired. Anything
  // else keeps the token and offers a retry.
  const [offline, setOffline] = useState(false)
  const restoreSession = useCallback(async () => {
    const token = getToken()
    if (!token) {
      setLoading(false)
      return
    }
    setLoading(true)
    setOffline(false)
    try {
      const data = await getMe()
      setUser(data)
    } catch (err) {
      if (getToken()) setOffline(true)
    }
    setLoading(false)
  }, [])

  useEffect(() => { restoreSession() }, [restoreSession])

  // Back online, or back in the foreground after a failed open: try again.
  useEffect(() => {
    if (!offline) return
    const retry = () => restoreSession()
    const onVisible = () => { if (document.visibilityState === 'visible') retry() }
    window.addEventListener('online', retry)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', retry)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [offline, restoreSession])

  // Tell main.jsx's welcome animation the session is settled, and keep the
  // first name for the next cold open's welcome (it plays before /auth/me).
  useEffect(() => {
    if (loading) return
    if (user?.staff?.first_name) rememberSplashName(user.staff.first_name)
    onReady?.()
  }, [loading, user, onReady])

  // Admin › Activity: one entry per screen opened, like the desktop portal.
  // Keyed on the route so re-renders don't repeat it.
  useEffect(() => {
    if (!user?.staff?.id) return
    const parts = String(route || 'home').split('/').filter(Boolean)
    const title = parts.map(p => p.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())).join(' › ')
    logEvent('view.mobile.' + parts.join('.'), {
      target: route,
      metadata: { label: 'Opened ' + (title || 'Home'), area: parts[0] ? title.split(' › ')[0] : 'Home', surface: 'mobile' },
    })
  }, [route, user?.staff?.id])

  function navigate(path) {
    window.location.hash = path
    setRoute(path)
  }

  // A bottom-tab tap always lands on that section's first screen, scrolled to
  // the top, even when you were already inside that tab further down.
  // Tapping the tab you're already on glides back to the top instead of jumping.
  function selectTab(key) {
    const main = document.querySelector('.b-main')
    if (route === key) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      main?.scrollTo?.({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
      return
    }
    navigate(key)
    const top = () => {
      document.querySelector('.b-main')?.scrollTo?.({ top: 0, behavior: 'auto' })
      window.scrollTo(0, 0)
    }
    top()
    requestAnimationFrame(top)
  }

  function handleLogin(userData) {
    showWelcome(firstNameOf(userData?.staff))
    setUser(userData)
    navigate('home')
  }

  function handleLogout() {
    logout()
    setUser(null)
    navigate('login')
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <WcsLoadingMark size={72} className="text-wcs-red" />
      </div>
    )
  }

  if (!user && offline) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center px-6">
        <div className="bg-surface border border-border rounded-2xl p-8 text-center max-w-sm">
          <h2 className="text-lg font-semibold text-text-primary mb-2">Can't reach WCS</h2>
          <p className="text-sm text-text-muted mb-5">
            You're still signed in. Check your connection and try again.
          </p>
          <button
            onClick={restoreSession}
            className="w-full py-3 rounded-xl bg-wcs-red text-white font-semibold"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  if (!user) {
    return loginStyle === 'new' ? <BrandLogin onLogin={handleLogin} mobile /> : <LoginScreen onLogin={handleLogin} />
  }

  // Lead+ access gate. Leads get a limited app (Inventory, Calendar, Tickets,
  // Leaderboard); managers and above get everything.
  const ROLE_LEVELS = { team_member: 0, lead: 1, manager: 2, corporate: 3, admin: 4 }
  const userRole = user?.staff?.role || 'team_member'
  const roleIdx = ROLE_LEVELS[userRole] ?? 0

  if (roleIdx < ROLE_LEVELS.lead) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center px-6">
        <div className="bg-surface border border-border rounded-2xl p-8 text-center max-w-sm">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-12 h-12 mx-auto text-text-muted mb-3">
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
          </svg>
          <h2 className="text-lg font-bold text-text-primary mb-1">Access Restricted</h2>
          <p className="text-sm text-text-muted mb-4">The mobile app is only available to team leads and above.</p>
          <button onClick={handleLogout} className="px-4 py-2 text-sm font-medium text-wcs-red border border-wcs-red rounded-lg">
            Sign Out
          </button>
        </div>
      </div>
    )
  }

  if (instance === 'marketing' && availableInstances(user?.staff).some(i => i.key === 'marketing')) {
    return <MobileMarketingApp user={user} theme={theme} onLogout={handleLogout} />
  }

  const activeTab = getActiveTab(route)

  const isAdmin = user?.staff?.role === 'admin'
  const userLocation = user?.staff?.locations?.find(l => l.is_primary)?.name || user?.staff?.locations?.[0]?.name || 'Salem'

  // Look up the parent group for a report key so back-from-report lands on
  // the group view instead of the top-level Reports home.
  // One flat Reports hub now, so every report goes back to it.
  function parentRouteForReport() {
    return 'reports'
  }

  function renderView() {
    // Group detail (reports/group/<key>) — pre-opens that group inside ReportsHome.
    if (route.startsWith('reports/group/')) {
      const groupKey = route.replace('reports/group/', '')
      const group = REPORT_GROUPS.find(g => g.key === groupKey)
      const title = group ? group.label : 'Reports'
      return (
        <div className="pt-4 px-4">
          <MobileHeader title={title} subtitle="Select a report" onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
          <ReportsHome
            onNavigate={(key) => navigate('reports/' + key)}
            onSelectGroup={(g) => navigate('reports/group/' + g)}
            user={user}
            activeGroup={groupKey}
          />
        </div>
      )
    }

    // Analytics — manager+, the same tier as desktop. The tile is hidden below
    // it and this refuses to render, but the gate that matters is the one on
    // every /analytics/* route on the server.
    if (route === 'analytics' || route.startsWith('analytics/')) {
      if (roleIdx < ROLE_LEVELS.manager) {
        return (
          <div className="pt-4 px-4">
            <MobileHeader title="Analytics" onBack={() => navigate('reports')} />
            <StandaloneMessage>Analytics is available to managers and above.</StandaloneMessage>
          </div>
        )
      }
      const reportKey = route === 'analytics' ? null : route.slice('analytics/'.length)
      if (!reportKey) {
        return (
          // ONE WHITE SHEET, top to bottom. The header, the club selector and
          // the report list all sit on the same surface and run edge to edge.
          //
          // It was a rounded header card and a rounded controls card floating
          // over the club photo, with a full-bleed list underneath: the top half
          // inset with gaps and the bottom half not, which read as two screens
          // stacked rather than one menu. This IS a menu, so it gets one ground.
          //
          // No px-4 on the route, so nothing has padding to escape — the lesson
          // from the negative-margin version, which could not bleed out of
          // MobileReportShell's overflow box anyway.
          <div className="bg-surface min-h-full">
            <MobileHeader
              title="Analytics"
              subtitle="Select a report"
              onBack={() => navigate('reports')}
              flush
            />
            <MobileReportShell title="Analytics" user={user} hideDateRange flush>
              {({ locationSlug }) => (
                <MobileAnalyticsHome
                  user={user}
                  locationSlug={locationSlug}
                  onOpen={(key) => navigate('analytics/' + key)}
                />
              )}
            </MobileReportShell>
          </div>
        )
      }
      return (
        <div className="pt-2">
          <div className="px-4">
            <MobileHeader
              title={reportLabel(reportKey)}
              onBack={() => navigate('reports')}
              rightAction={<MobileFavoriteStar reportKey={reportKey} />}
            />
          </div>
          {/* hideDateRange follows the report's own `dates: false`, so the ones
              anchored on their own windows (Topline, Club Activity Trends) do
              not offer a range that would do nothing but mislead. */}
          <MobileReportShell
            title={reportLabel(reportKey)}
            user={user}
            hideDateRange={reportHidesDates(reportKey)}
            onRefresh={refreshAnalytics}
          >
            {({ startDate, endDate, locationSlug }) => (
              <MobileAnalyticsReport
                // Remounting is what actually reloads it. Each of the forty
                // report components owns its own fetch, so there is no single
                // refetch to call — bumping this key throws the subtree away
                // and every fetch inside runs again. The cached responses are
                // dropped first, or the remount would serve the same numbers
                // straight back.
                key={analyticsNonce}
                reportKey={reportKey}
                user={user}
                startDate={startDate}
                endDate={endDate}
                locationSlug={locationSlug}
              />
            )}
          </MobileReportShell>
        </div>
      )
    }

    switch (route) {
      case 'home':
      case '':
        return <HomeScreen user={user} navigate={navigate} onLogout={handleLogout} topNav={press} theme={theme} />
      case 'tools':
        return <HomeScreen user={user} navigate={navigate} onLogout={handleLogout} topNav={press} theme={theme} view="tools" />
      case 'reports':
        return (
          <div className="pt-4 px-4">
            <MobileHeader title="Reports" subtitle="Reporting & analytics" />
            <ReportsHome
              onNavigate={(key) => navigate('reports/' + key)}
              onSelectGroup={(groupKey) => navigate('reports/group/' + groupKey)}
              onOpenAnalytics={roleIdx >= ROLE_LEVELS.manager ? (key) => navigate('analytics/' + key) : null}
              user={user}
            />
          </div>
        )
      case 'reports/club-health':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Club Health" info={getReportInfo('club-health')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Club Health" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobileClubHealth startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/membership':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Membership" info={getReportInfo('membership')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Membership" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobileMembership startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/cancels':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Cancels" info={getReportInfo('cancels')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Cancels" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobileCancels startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/pt':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="PT / Day One" info={getReportInfo('pt')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="PT / Day One" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobilePTReport startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/pt-roster':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="PT Roster" info={getReportInfo('pt-roster')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="PT Roster" user={user} hideDateRange>
              {({ locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobilePTRoster locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/checkins':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Check-ins" info={getReportInfo('checkins')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Check-ins" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobileCheckins startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/marketing':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Meta Ads" info={getReportInfo('meta-ads')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileMarketing />
          </div>
        )
      case 'reports/google-marketing':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Google Marketing" info={getReportInfo('google-marketing')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileGoogleMarketing />
          </div>
        )
      case 'reports/operations':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Operational Compliance" info={getReportInfo('operations')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileOperations user={user} />
          </div>
        )
      case 'reports/pt-sessions':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Trainer Load" info={getReportInfo('pt-sessions')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Trainer Load" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobilePTSessions startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/pt-new-clients':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="New Clients" info={getReportInfo('pt-new-clients')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="New Clients" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobilePTNewClients startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/session-frequency':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Session Frequency" info={getReportInfo('session-frequency')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Session Frequency" user={user} hideDateRange>
              {({ locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobileSessionFrequency locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/deactivated-pt':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Deactivated PT" info={getReportInfo('deactivated-pt')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Deactivated PT" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobileDeactivatedPT startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/pt-health':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="PT Health" info={getReportInfo('pt-health')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="PT Health" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobilePTHealth startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/payroll':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Payroll" info={getReportInfo('payroll')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Payroll" user={user} hideDateRange>
              {({ locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobilePayroll locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/challenge':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Challenge" info={getReportInfo('challenge')} onBack={() => navigate('reports')} />
            </div>
            <MobileReportShell title="Challenge" user={user} hideDateRange>
              {({ locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobileChallenge locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/revenue':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Revenue" info={getReportInfo('revenue')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Revenue" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <MobileRevenue startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/kpis':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="KPIs" info={getReportInfo('kpis')} onBack={() => navigate('reports')} />
            </div>
            <MobileReportShell title="KPIs" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <KpiReport startDate={startDate} endDate={endDate} locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'reports/audits':
        return (
          <div className="pt-2">
            <div className="px-4">
              <MobileHeader title="Audits" info={getReportInfo('audits')} onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            </div>
            <MobileReportShell title="Audits" user={user}>
              {({ startDate, endDate, locationSlug }) => (
                <div className="px-4 pb-4">
                  <AuditsReport locationSlug={locationSlug} />
                </div>
              )}
            </MobileReportShell>
          </div>
        )
      case 'calendar':
      case 'tours':
      case 'dayone':
        return <MobileCalendar user={user} />
      case 'marketing-tracker':
        return <MobileMarketingTracker access={marketingAccess(user)} />
      case 'inventory':
        return <MobileInventory user={user} />
      case 'receipts':
        return <ReceiptsApp Header={MobileHeader} onBack={() => navigate('home')} />
      case 'render-status':
        // Admin-only. The tile is hidden below admin and /render-status is
        // gated with requireRole('admin') server-side, so a hand-typed route
        // here still gets nothing back.
        return <MobileRenderStatus />
      case 'leaderboard':
        return theme === 'wcs' ? <BrandLeaderboard user={user} /> : <MobileLeaderboard user={user} />
      case 'comm-notes':
        return <MobileCommunicationNotes user={user} />
      case 'hr':
        return <MobileHR user={user} />
      case 'coaching':
        // The same Coaching tile as desktop; it lays itself out for a phone
        // (tabs across the top instead of the left nav).
        return (
          <div className="pt-4">
            <CoachingApp user={user} onBack={() => navigate('home')} />
          </div>
        )
      case 'ticketing':
        // Native ticketing (maker board + handler queue). Any lead+ can open it;
        // handler controls appear only for the ticket type's handlers.
        return <MobileTicketing user={user} />
      case 'ticketing/new':
        // Home's New → Ticket: straight into the new-ticket form.
        return <MobileTicketing key="new" user={user} startNew />
      case 'reports/pt-projections':
        return (
          <div className="pt-4 px-4">
            <MobileHeader title="PT Projections" onBack={() => navigate(parentRouteForReport(route.replace('reports/', '')))} />
            <StandaloneMessage>This report is best viewed on desktop.</StandaloneMessage>
          </div>
        )
      default:
        return (
          <div className="pt-4 px-4">
            <MobileHeader title="Not Found" />
            <StandaloneMessage>Page not found</StandaloneMessage>
          </div>
        )
    }
  }

  const tabs = [
    { key: 'home', label: 'Home', Icon: HomeIcon },
    // Calendar and the rest sit under Tools; Reports is manager+.
    { key: 'tools', label: 'Tools', Icon: ToolsIcon },
    ...(roleIdx >= ROLE_LEVELS.manager ? [{ key: 'reports', label: 'Reports', Icon: ReportsIcon }] : []),
  ]

  // Press is a white-ground theme taken from the website, and a full-bleed club
  // photo under it fights the paper look the same way it does on desktop, where
  // App.jsx drops the background for exactly this reason.
  const bgImage = press ? null : LOCATION_BACKGROUNDS[userLocation.toLowerCase()]

  return (
    <div className="m-shell h-screen bg-bg text-text-primary relative flex flex-col overflow-hidden">
      <GlobalProgressBar />
      {/* Location background image */}
      {bgImage && (
        <>
          <div className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url(${bgImage})` }} />
          <div className="fixed inset-0 z-0 bg-black/60" />
        </>
      )}
      {/* Main content area — scrollable, between fixed header space and bottom nav */}
      <div className={`b-main flex-1 overflow-y-auto relative z-10 pb-20 ${route.startsWith('reports') || route.startsWith('analytics') ? 'rpt rpt--m' : ''}`}>
        {renderView()}
      </div>

      {/* Bottom tab bar */}
      {theme === 'wcs' ? (
        <BrandTabBar tabs={tabs} activeTab={activeTab} onSelect={selectTab} />
      ) : (
      <>
      {/* Bottom tab bar */}
      {/* The tab bar is the mobile equivalent of Press's persistent top nav, so
          it carries the same marks: Prohibition uppercase labels and a solid red
          rule on the active tab instead of Classic's red icon. The classes are
          inert under Classic — index.css only styles them under Press. */}
      <nav className="mobile-tabbar fixed bottom-0 left-0 right-0 h-16 bg-surface border-t border-border flex items-center justify-around px-2 z-50" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {tabs.map(({ key, label, Icon }) => {
          const isActive = activeTab === key
          return (
            <button
              key={key}
              onClick={() => selectTab(key)}
              className={`mobile-tab${isActive ? ' is-active' : ''} flex flex-col items-center justify-center gap-0.5 flex-1 py-1 transition-colors ${isActive ? 'text-wcs-red' : 'text-text-muted'}`}
            >
              <Icon active={isActive} />
              <span className={`text-xs font-medium ${isActive ? 'text-wcs-red' : 'text-text-muted'}`}>{label}</span>
            </button>
          )
        })}
      </nav>
      </>
      )}
    </div>
  )
}
