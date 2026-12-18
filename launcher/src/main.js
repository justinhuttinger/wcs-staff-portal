const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const path = require('path')
const silentUpdater = require('./silent-updater')
const { appendLog: log } = require('./paths')
const { APP_MODE, IS_ABC_ONLY, APP_DISPLAY_NAME } = require('./app-mode')

app.setName(APP_DISPLAY_NAME)
// The ABC-only app keeps its own cookies/session and single-instance lock so
// it can run next to Portal on the same machine.
if (IS_ABC_ONLY) app.setPath('userData', path.join(app.getPath('appData'), APP_DISPLAY_NAME))
// Windows notification grouping — no-op on macOS / Linux.
if (process.platform === 'win32') app.setAppUserModelId(APP_DISPLAY_NAME)
log('=== APP STARTING === platform=' + process.platform + ' version=' + app.getVersion() + ' mode=' + APP_MODE)
const { PORTAL_URL, getAbcUrl, getLocation, readConfig, writeConfig } = require('./config')
// WCS ABC "pager only" (C:\WCS\config.json `pager_only: true`, set by
// scripts/action1/set-pager-pc.ps1): for an always-on PC that doesn't run ABC
// but has the call button receiver plugged in. No ABC window, just a tray
// icon with the Admin window; the call button pages the phones as usual.
const PAGER_ONLY = IS_ABC_ONLY && !!(readConfig() || {}).pager_only
const { LOCATIONS, CLUB_NUMBERS, loadClubsAtStartup } = require('./locations')
const TabManager = require('./tabs')
const { showOverlay, closeOverlay, onResize: onOverlayResize } = require('./overlay')
const { openToolPopup } = require('./tool-popup')
const { createTray } = require('./tray')
const auth = require('./auth')
const versionCheck = require('./version-check')
const heartbeat = require('./heartbeat')
const printPoller = require('./print-poller')
const deepLink = require('./deep-link')

// Register wcsportal:// so a clicked one-time link launches/focuses us with the
// token. In dev (`electron .`) the script path must be passed through.
// The ABC-only app never claims the scheme; deep links belong to Portal.
if (IS_ABC_ONLY) {
  // no protocol registration
} else if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(deepLink.SCHEME, process.execPath, [path.resolve(process.argv[1])])
  }
} else {
  app.setAsDefaultProtocolClient(deepLink.SCHEME)
}

// macOS delivers deep links via open-url, which can fire before the window
// exists — stash it until the portal tab is ready.
let pendingDeepLink = null

// First-launch location picker. Resolves with the saved config once
// the user picks. If they close the window without picking, quits.
//
// PCs set up by Action1 already have config.json (set-wcs-club.ps1), so
// this is a no-op for them. Manual installs (Windows or macOS) hit the
// picker on the first launch and skip it on subsequent ones.
function pickLocationIfNeeded() {
  const cfg = readConfig()
  if (cfg && cfg.location) return Promise.resolve(cfg)

  return new Promise((resolve) => {
    const pickerWin = new BrowserWindow({
      width: 480,
      height: 540,
      title: 'Choose Your Location',
      autoHideMenuBar: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      webPreferences: {
        preload: path.join(__dirname, 'location-picker-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    pickerWin.loadFile(path.join(__dirname, '..', 'ui', 'location-picker.html'))

    let picked = false

    ipcMain.handleOnce('location-picker:get-locations', () => LOCATIONS)
    ipcMain.once('location-picker:pick', (e, name) => {
      const loc = LOCATIONS.find(l => l.name === name)
      if (!loc) return
      const newConfig = { location: loc.name, abc_url: loc.abc_url }
      writeConfig(newConfig)
      log('[location-picker] saved location=' + loc.name)
      picked = true
      pickerWin.close()
      resolve(newConfig)
    })

    pickerWin.on('closed', () => {
      if (!picked) {
        log('[location-picker] window closed without selection, quitting')
        app.quit()
      }
    })
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  // A second launch (e.g. clicking a wcsportal:// link) routes its argv here.
  app.on('second-instance', (event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
    if (IS_ABC_ONLY) return
    const link = deepLink.findDeepLink(argv)
    if (link) deepLink.redeemAndApply(link, applyLocationConfig)
  })
}

app.on('open-url', (event, url) => {
  event.preventDefault()
  if (IS_ABC_ONLY) return
  if (tabManager) deepLink.redeemAndApply(url, applyLocationConfig)
  else pendingDeepLink = url
})

const TAB_BAR_HEIGHT = 52
let mainWindow = null
let tabManager = null

// ---- ABC-only flavor ----
// No portal sign-in: the app opens straight to the ABC tab for this kiosk's
// location. Staff identity comes from ABC itself (abc-scraper sends
// `staffName`, the ABC employee signed in to the workstation).
let abcTabId = null

function abcTabUrl() {
  return getAbcUrl() || 'https://prod02.abcfinancial.com'
}

// Staff name for Day One / VIP prefill: the portal-signed-in staff member
// (Portal app, unchanged), else the ABC employee the scraper found (WCS ABC,
// which has no portal sign-in).
function staffNameFor(data) {
  const staff = auth.getStaff() || {}
  return [staff.first_name, staff.last_name].filter(Boolean).join(' ') || staff.display_name ||
    String((data && data.staffName) || '').trim()
}

// ABC names carry middle initials ("First M Last"); the VIP team-member
// dropdown lists "First Last", so drop single-letter middle parts.
function stripMiddleInitials(name) {
  return String(name || '').replace(/\s+[A-Za-z]\.?(?=\s)/g, '').replace(/\s+/g, ' ').trim()
}

// Persist a new location/abc_url to config.json (preserving install_id and any
// other fields) and reload the portal tab with the fresh params. Shared by the
// admin kiosk-config IPC, the install heartbeat, and the deep-link redeemer.
function applyLocationConfig({ location, abc_url } = {}) {
  try {
    const cfg = readConfig()
    const next = { ...cfg }
    if (location) next.location = location
    if (abc_url) next.abc_url = abc_url
    writeConfig(next)
    log('[config] applied location=' + next.location)
    if (IS_ABC_ONLY) {
      const abcTab = tabManager && abcTabId && tabManager.tabs.get(abcTabId)
      if (abcTab && !abcTab.view.webContents.isDestroyed()) {
        abcTab.view.webContents.loadURL(abcTabUrl())
        log('[config] reloaded ABC tab')
      }
      return { success: true }
    }
    const portalTab = tabManager && tabManager.tabs.get(1)
    if (portalTab && !portalTab.view.webContents.isDestroyed()) {
      const url = `${PORTAL_URL}?location=${next.location}` +
        (next.abc_url ? `&abc_url=${encodeURIComponent(next.abc_url)}` : '') +
        `&_t=${Date.now()}`
      portalTab.view.webContents.loadURL(url)
      log('[config] reloaded portal tab')
    }
    return { success: true }
  } catch (err) {
    log('[config] applyLocationConfig failed: ' + (err?.message || err))
    return { success: false }
  }
}

// WCS ABC Admin (Actions toolbar on ABC's Settings page, shown to admins
// only; see ADMIN_ABC_NAMES in abc-scraper.js): change this PC's club and
// ABC URL. Saving goes through applyLocationConfig, the same path as the
// Kiosk Installs panel, which reloads the ABC tab; the call banner reads the
// location on every poll, so it follows immediately. Pager-only opens it from
// the tray instead. Registers the Admin IPC and the call button pager;
// returns openAdmin().
function setupAbcAdmin() {
  let adminWin = null
  const openAdmin = () => {
    if (adminWin && !adminWin.isDestroyed()) { adminWin.focus(); return }
    adminWin = new BrowserWindow({
      width: 520,
      height: 760,
      title: 'WCS ABC Admin',
      // Pager-only has no main window to sit on.
      parent: mainWindow || undefined,
      modal: !!mainWindow,
      autoHideMenuBar: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      webPreferences: {
        preload: path.join(__dirname, 'abc-admin-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    adminWin.loadFile(path.join(__dirname, '..', 'ui', 'abc-admin.html'))
    adminWin.on('closed', () => { adminWin = null })
    log('[abc-admin] opened')
  }
  // Call button pager (phone base settings + Test page in this window).
  require('./pager').setup({
    // Nobody sits at a pager-only PC, so it doesn't chime there.
    log, readConfig, writeConfig, playSound: PAGER_ONLY ? () => {} : () => require('./alert-sound').play('blue'),
    getClub: require('./call-poller').clubNumber,
  })
  const volumeGuard = require('./volume-guard')
  ipcMain.handle('abc-admin:get', () => ({
    config: readConfig() || {}, locations: LOCATIONS, alertVolume: volumeGuard.targetPercent(),
  }))
  // "Test sound": play the call chime at the slider's level (not yet saved).
  // The saved level comes back on the next check (<= 1 min) if not saved.
  ipcMain.handle('abc-admin:test-sound', async (e, pct) => {
    await volumeGuard.setLevel(pct)
    require('./alert-sound').play('blue', { keepVolume: true })
    return true
  })
  ipcMain.handle('abc-admin:save', (e, cfg) => {
    const loc = LOCATIONS.find(l => l.name === (cfg && cfg.location))
    if (!loc) return { success: false, error: 'Pick a club' }
    let url
    try { url = new URL(String((cfg && cfg.abc_url) || '').trim()) } catch { url = null }
    if (!url || url.protocol !== 'https:' || !/(^|\.)abc(financial|fitness)\.com$/i.test(url.hostname)) {
      return { success: false, error: 'ABC URL must be an https://…abcfinancial.com or abcfitness.com link' }
    }
    const vol = Number(cfg && cfg.alert_volume)
    if (!Number.isFinite(vol) || vol < 0 || vol > 100) return { success: false, error: 'Alert volume must be 0-100' }
    const before = readConfig() || {}
    // Only reload ABC when the club or URL actually changed.
    let res = { success: true }
    if (before.location !== loc.name || before.abc_url !== url.toString()) {
      res = applyLocationConfig({ location: loc.name, abc_url: url.toString() })
      if (!res || !res.success) return res
    }
    writeConfig({ ...(readConfig() || {}), alert_volume: Math.round(vol) })
    // A pager-only PC plays no alerts, so its volume is left alone.
    if (!PAGER_ONLY) volumeGuard.ensure()
    log('[abc-admin] saved location=' + loc.name + ' alert_volume=' + Math.round(vol))
    return res
  })
  return openAdmin
}

// Per-user scheduled task that starts the app every 5 minutes while someone is
// signed in. The single-instance lock makes extra starts exit at once, so it
// only matters when the app isn't running: after a silent update (the
// updater's relaunch isn't reliable) or a crash. Users can create tasks for
// themselves, so no admin rights are needed.
const KEEPALIVE_TASK = 'WCS ABC Pager Keepalive'

function syncKeepaliveTask(on) {
  if (process.platform !== 'win32' || !app.isPackaged) return
  const { execFile } = require('child_process')
  const args = on
    ? ['/Create', '/F', '/TN', KEEPALIVE_TASK, '/SC', 'MINUTE', '/MO', '5', '/TR', `"${app.getPath('exe')}"`]
    : ['/Delete', '/F', '/TN', KEEPALIVE_TASK]
  execFile('schtasks.exe', args, { windowsHide: true }, (err) => {
    // Deleting a task that was never created fails; that's the usual case.
    if (on) log('[pager-only] keepalive task ' + (err ? 'failed: ' + err.message : 'registered'))
  })
}

// Pager-only startup: no ABC window. The tray opens Admin (phone base,
// pairing, Test page); everything else is the normal pager.
function startPagerOnly() {
  log('[pager-only] starting: call button only, no ABC window')
  const openAdmin = setupAbcAdmin()
  // Both behind the call button password (pager-lock.js), if one is set.
  const lock = require('./pager-lock')
  createTray(null, 'abc-tray-icon.png', {
    tooltip: 'WCS Call Button',
    showLabel: 'Call button settings',
    onShow: async () => { if (await lock.unlock({ readConfig, log, action: 'open settings' })) openAdmin() },
    onQuit: async () => { if (await lock.unlock({ readConfig, log, action: 'quit' })) app.quit() },
  })
  // Opens at sign-in, and comes back on its own if it stops.
  app.setLoginItemSettings({ openAtLogin: true, path: app.getPath('exe'), name: APP_DISPLAY_NAME })
  syncKeepaliveTask(true)
  silentUpdater.start(log)
}

// abc-scraper asks which app it's in (check-in cues are WCS ABC
// only). Registered before any window exists so the sync call always answers.
ipcMain.on('wcs-app-mode', (e) => { e.returnValue = APP_MODE })

// Update status + Update now for the portal's bell (see silent-updater.js).
ipcMain.handle('get-update-status', () => silentUpdater.getStatus())
ipcMain.handle('install-update', () => silentUpdater.installNow())
// abc-scraper maps an agreement number's prefix to its home club. The preload
// is sandboxed and can't read clubs.json, so it asks here.
ipcMain.on('wcs-club-numbers', (e) => { e.returnValue = CLUB_NUMBERS })
// Display font for the ABC Actions toolbar and Club Home buttons (abc-scraper
// loads it as a FontFace). A local, gitignored trial of Prohibition, fine for
// this internal tool (Justin, 2026-09-29); null when the build doesn't have it.
let displayFont
ipcMain.on('wcs-display-font', (e) => {
  if (displayFont === undefined) {
    try {
      displayFont = require('fs').readFileSync(path.join(__dirname, '..', 'assets', 'fonts', 'ProhibitionTest-Regular.otf'))
    } catch {
      displayFont = null
    }
  }
  e.returnValue = displayFont
})

app.on('ready', async () => {
  // Club list from Admin -> Clubs (cached; see locations.js), before the
  // picker needs it.
  await loadClubsAtStartup()

  // First-launch flow: prompt for location before showing the main
  // window. PCs set up by Action1 (set-wcs-club.ps1) already have
  // config.json, so this resolves immediately; a manual install hits the
  // picker once.
  await pickLocationIfNeeded()

  if (PAGER_ONLY) return startPagerOnly()

  const { session } = require('electron')

  // Strip X-Frame-Options on both default and persistent sessions
  const stripFrameHeaders = (details, callback) => {
    const headers = { ...details.responseHeaders }
    delete headers['x-frame-options']
    delete headers['X-Frame-Options']
    callback({ responseHeaders: headers })
  }
  session.defaultSession.webRequest.onHeadersReceived(stripFrameHeaders)

  const { session: ses } = require('electron')
  const persistSes = ses.fromPartition('persist:wcs-portal')
  persistSes.webRequest.onHeadersReceived(stripFrameHeaders)

  // BrowserWindow's `icon` option only matters on Windows / Linux —
  // macOS reads its dock icon from the packaged .icns the builder
  // emits, so we leave it unset on darwin.
  const iconBase = IS_ABC_ONLY ? 'abc-icon' : 'icon'
  const winIcon = process.platform === 'win32'
    ? path.join(__dirname, '..', 'assets', iconBase + '.ico')
    : path.join(__dirname, '..', 'assets', iconBase + '.png')

  // Window chrome differs by platform:
  //   - Windows/Linux: fully frameless, custom in-tab-bar min/max/close buttons.
  //   - macOS: keep native traffic lights (hiddenInset overlays them on
  //     the tab bar). Going frameless on macOS hides the traffic lights
  //     entirely, which violates Mac UX expectations.
  //   - WCS ABC: no tab bar at all, so it keeps the native title bar and
  //     window controls, with ABC filling the rest.
  const chrome = IS_ABC_ONLY
    ? {}
    : process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 18 } }
      : { frame: false, titleBarStyle: 'hidden' }

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: APP_DISPLAY_NAME,
    icon: winIcon,
    autoHideMenuBar: true,
    ...chrome,
  })

  mainWindow.maximize()
  if (IS_ABC_ONLY) createTray(mainWindow, 'abc-tray-icon.png')
  else createTray(mainWindow)
  // WCS ABC: check-in alert sounds play from a hidden window (the ABC tab is muted).
  if (IS_ABC_ONLY) require('./alert-sound').setup(log, mainWindow)
  // WCS ABC: full text of staff-typed ABC alerts for the check-in cue.
  if (IS_ABC_ONLY) require('./member-alerts').setup(log)
  // WCS ABC: "See Calendar" window (club tours + Day Ones, no sign-in).
  if (IS_ABC_ONLY) require('./club-calendar').setup(log, mainWindow)
  if (IS_ABC_ONLY) require('./club-memo').setup(log)
  // WCS ABC: plan picker settings from the portal + this club's plan list.
  if (IS_ABC_ONLY) require('./abc-plan-picker').setup(log)
  // WCS ABC: version check-in for Admin > Force Update.
  if (IS_ABC_ONLY) require('./abc-heartbeat').start(log)

  // Don't open at sign-in. Older builds registered a login item, so actively
  // turn it off: this removes that entry (HKCU Run key on Windows, Login
  // Items on macOS) the first time a user runs this version. `path` is
  // Windows-only; on macOS it points inside the bundle and confuses Login
  // Items, so it's omitted there.
  // Windows: builds have used both the app name and Electron's default
  // "electron.app.<name>" as the Run value name, so clear both.
  if (process.platform === 'win32') {
    for (const name of [APP_DISPLAY_NAME, 'electron.app.' + APP_DISPLAY_NAME]) {
      app.setLoginItemSettings({ openAtLogin: false, path: app.getPath('exe'), name })
    }
  } else {
    app.setLoginItemSettings({ openAtLogin: false })
  }
  // A PC that was pager-only and isn't any more.
  if (IS_ABC_ONLY) syncKeepaliveTask(false)

  // WCS ABC: one full-window ABC view, no tab bar (height 0, never created).
  // TabManager still hosts the view for its UA, context menu, link routing
  // and DevTools shortcuts.
  if (IS_ABC_ONLY) {
    mainWindow.setMenu(null)
    mainWindow.on('page-title-updated', (e) => e.preventDefault())
  }
  tabManager = new TabManager(mainWindow, IS_ABC_ONLY ? 0 : TAB_BAR_HEIGHT)
  tabManager.setLogger(log)
  if (!IS_ABC_ONLY) tabManager.initTabBar()

  // Silent background updates (no dialogs) - see silent-updater.js
  silentUpdater.start(log)

  // The portal's bell shows "Update available" + Update now. Push every
  // status change to all tabs (only portal tabs listen).
  silentUpdater.onStatus((st) => {
    for (const { view } of tabManager.tabs.values()) {
      if (!view.webContents.isDestroyed()) view.webContents.send('update-status', st)
    }
  })

  // Force-update polling — relaunches the kiosk if its version drops below
  // the min_launcher_version pinned via the admin panel. That pin is a Portal
  // version number, so the ABC-only app has its own pin (min_abc_version,
  // read with no sign-in) and installs the newest build when below it.
  versionCheck.setLogger(log)
  if (IS_ABC_ONLY) {
    versionCheck.start({
      path: '/launcher/abc-version',
      intervalMs: 5 * 60 * 1000,
      // Capped so a PC whose install keeps failing doesn't close and reopen
      // every few minutes (force-update-guard.js).
      onBelow: (minVersion) => { if (require('./force-update-guard').allow(minVersion, log)) silentUpdater.forceUpdate() },
    })
  } else {
    versionCheck.start()
  }

  // Auth module logs through the same C:\WCS\app.log
  auth.setLogger(log)

  // Load portal tab immediately — portal handles its own login UI
  const location = getLocation()
  const abcUrl = getAbcUrl()
  const portalUrl = `${PORTAL_URL}?location=${location}` + (abcUrl ? `&abc_url=${encodeURIComponent(abcUrl)}` : '')

  if (IS_ABC_ONLY) {
    // No sign-in: straight to ABC, filling the window.
    abcTabId = tabManager.createTab(abcTabUrl(), 'ABC Financial', {
      closable: false,
      preload: path.join(__dirname, 'abc-scraper.js'),
    })
    // Browser keys without chrome: F5 / Ctrl+R reload, Alt+Left/Right
    // back/forward. (F12 / Ctrl+Shift+I DevTools come from TabManager.)
    const abcWc = tabManager.tabs.get(abcTabId).view.webContents
    abcWc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return
      const key = input.key
      if (key === 'F5' || (input.control && !input.shift && (key === 'r' || key === 'R'))) {
        event.preventDefault()
        abcWc.reload()
      } else if (input.alt && key === 'ArrowLeft') {
        event.preventDefault()
        if (abcWc.canGoBack()) abcWc.goBack()
      } else if (input.alt && key === 'ArrowRight') {
        event.preventDefault()
        if (abcWc.canGoForward()) abcWc.goForward()
      }
    })
  } else {
    tabManager.createTab(portalUrl, 'Portal', {
      closable: false,
      preload: path.join(__dirname, 'portal-preload.js'),
    })
  }

  // WCS ABC: incoming-call banner. Polls the API for calls to this club and
  // hands them to the ABC tab's preload, which draws the banner.
  if (IS_ABC_ONLY) {
    require('./call-poller').start({
      getAbcWebContents: () => {
        const t = tabManager && abcTabId && tabManager.tabs.get(abcTabId)
        return t ? t.view.webContents : null
      },
      playSound: (level) => require('./alert-sound').play(level),
      logger: log,
    })
  }

  // Install heartbeat, receipt printing and deep links are Portal-only: the
  // ABC app shares this machine's C:\WCS\config.json install_id, so it must
  // not report or print a second time.
  if (!IS_ABC_ONLY) {
    // Install registry heartbeat — reports this machine and applies any target
    // location an admin set from the Kiosk Installs panel.
    heartbeat.setLogger(log)
    deepLink.setLogger(log)
    heartbeat.start(applyLocationConfig)

    // Till-close receipt printing — poll for print jobs and silent-print them to
    // the admin-selected local printer. See Admin Panel > Print Devices.
    printPoller.start({ getWindow: () => mainWindow, logger: log })

    // Deep link that cold-started the app: Windows passes it in argv; macOS may
    // have stashed it from an early open-url.
    const coldLink = deepLink.findDeepLink(process.argv) || pendingDeepLink
    if (coldLink) {
      pendingDeepLink = null
      deepLink.redeemAndApply(coldLink, applyLocationConfig)
    }
  }

  // Auth state bridge — portal notifies us when user logs in/out
  ipcMain.on('portal-auth-login', (e, token, userName) => {
    log('Portal auth: user logged in')
    auth.setToken(token).then(() => {
      log('Staff profile loaded, starting tour notifier')
      try {
        const tourNotifier = require('./tour-notifier')
        tourNotifier.start(() => {
          // On notification click: focus window + navigate portal to calendar
          if (mainWindow) {
            mainWindow.show()
            mainWindow.focus()
          }
          tabManager.switchTo(1)
          const portalTab = tabManager.tabs.get(1)
          if (portalTab) {
            portalTab.view.webContents.send('navigate-to', 'calendar')
          }
        })
      } catch (err) {
        log('[Tour Notifier] Failed to start: ' + err.message)
      }
    }).catch(err => {
      log('setToken failed: ' + (err?.message || err))
    })
    auth.fetchAllCredentials().then(() => {
      log('Credentials cached for session')
    }).catch(err => {
      log('Failed to cache credentials: ' + err.message)
    })
    // Send user info to tab bar
    if (tabManager?.tabBarView) {
      tabManager.tabBarView.webContents.send('user-updated', { name: userName || '' })
    }
  })

  // Synchronous version lookup for the renderer's preload bridge.
  // Uses sendSync because preload reads it once at script load time
  // (before any React render) and must be available without await.
  ipcMain.on('get-app-version', (e) => {
    e.returnValue = app.getVersion()
  })

  // Renderer refreshed its access token — sync to main so vault calls and
  // tour-notifier keep using a live token past the original 1hr expiry.
  // Does NOT restart tour-notifier or re-fetch credentials; that's only
  // for the initial login flow.
  ipcMain.on('portal-auth-token-refreshed', (e, token) => {
    if (!token) return
    auth.setToken(token).catch(err => {
      log('[Auth] Token refresh sync failed: ' + (err?.message || err))
    })
  })

  ipcMain.on('portal-auth-logout', () => {
    log('Portal auth: user logged out')
    auth.logout()
    // Stop tour notifications
    const tourNotifier = require('./tour-notifier')
    tourNotifier.stop()

    // Close all tabs except Portal
    tabManager.closeAllExceptPortal()

    // Clear all session cookies/storage so GHL etc. sessions don't persist
    const ses = require('electron').session.fromPartition('persist:wcs-portal')
    ses.clearStorageData().catch(() => {})
    ses.clearCache().catch(() => {})
    log('Session data cleared, all tabs closed')

    // Clear user from tab bar
    if (tabManager?.tabBarView) {
      tabManager.tabBarView.webContents.send('user-updated', { name: '' })
    }
  })

  // Tab bar sign-out button — tell the portal to trigger its own logout
  ipcMain.on('tabbar-signout', () => {
    const portalTab = tabManager.tabs.get(1)
    if (portalTab) {
      portalTab.view.webContents.send('trigger-signout')
    }
  })

  // Credential capture — native dialog prompt
  const SERVICE_NAMES = {
    abc: 'ABC Financial',
    ghl: 'Grow (GHL)',
    paychex: 'Paychex',
  }

  ipcMain.on('credential-captured', async (e, { service, username, password }) => {
    if (!auth.isLoggedIn()) return

    const existing = auth.getCachedCredential(service)
    if (existing && existing.username === username && existing.password === password) return

    log('Credential captured for: ' + service)

    const serviceName = SERVICE_NAMES[service] || service
    const isUpdate = !!existing
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      buttons: [isUpdate ? 'Update' : 'Save', 'Not now'],
      defaultId: 0,
      title: isUpdate ? 'Update Login' : 'Save Login',
      message: isUpdate
        ? `Update login for ${serviceName}?`
        : `Save login for ${serviceName}?`,
      detail: isUpdate
        ? `Username: ${username}\nYour stored credentials will be updated.`
        : `Username: ${username}`,
    })

    if (response === 0) {
      try {
        await auth.storeCredential(service, username, password)
        log('Credential ' + (isUpdate ? 'updated' : 'saved') + ' for: ' + service)
      } catch (err) {
        log('Failed to save credential: ' + err.message)
      }
    }
  })

  // Tab IPC
  ipcMain.on('switch-tab', (e, id) => tabManager.switchTo(id))
  ipcMain.on('close-tab', (e, id) => tabManager.closeTab(id))
  ipcMain.on('reorder-tab', (e, dragId, dropId) => tabManager.reorderTab(dragId, dropId))
  ipcMain.on('tabs-ready', () => tabManager.notifyTabBar())

  ipcMain.on('open-in-tab', (e, url) => {
    if (tabManager.onNewWindow) tabManager.onNewWindow(url)
  })

  // Open a self-contained HTML report (from the portal's "View Report") as a
  // new in-app tab with a real title. The HTML is rendered from a data: URL so
  // it needs no server round-trip; no preload/node access is granted to it.
  ipcMain.on('open-report-tab', (e, payload) => {
    try {
      const html = payload && typeof payload.html === 'string' ? payload.html : ''
      if (!html) return
      const title = (payload.title && String(payload.title).trim().slice(0, 60)) || 'Report'
      const dataUrl = 'data:text/html;charset=utf-8;base64,' + Buffer.from(html, 'utf8').toString('base64')
      tabManager.createTab(dataUrl, title)
    } catch (err) {
      console.error('[open-report-tab]', err.message)
    }
  })

  // Window controls
  ipcMain.on('window-refresh', () => {
    const active = tabManager.tabs.get(tabManager.activeTabId)
    if (active && !active.view.webContents.isDestroyed()) active.view.webContents.reload()
  })
  ipcMain.on('window-minimize', () => { if (!mainWindow.isDestroyed()) mainWindow.minimize() })
  ipcMain.on('window-maximize', () => {
    if (mainWindow.isDestroyed()) return
    if (mainWindow.isMaximized()) mainWindow.unmaximize()
    else mainWindow.maximize()
  })
  ipcMain.on('window-close', () => { if (!mainWindow.isDestroyed()) mainWindow.close() })

  // Notify tab bar when maximize state changes (for icon toggle)
  mainWindow.on('maximize', () => tabManager.tabBarView?.webContents.send('maximized-changed', true))
  mainWindow.on('unmaximize', () => tabManager.tabBarView?.webContents.send('maximized-changed', false))

  // ABC scraper IPC
  let latestMemberData = {}

  ipcMain.on('abc-member-data', (e, data) => { latestMemberData = data })

  // Post-signup Next Steps popup: once per sale (see signup-trigger.js).
  const signupTrigger = require('./signup-trigger').setup({ app })
  function signupMember(data) {
    const member = { ...latestMemberData, ...data }
    latestMemberData = {}
    // WCS ABC: if the agreement had no salesperson, credit the ABC employee.
    if (IS_ABC_ONLY && !member.salesperson && member.staffName) member.salesperson = member.staffName
    return member
  }

  // Portal app: the signed PDF opens it, once per member per day.
  ipcMain.on('abc-signup-detected', (e, data) => {
    const member = signupMember(data)
    const key = signupTrigger.keyFor(member)
    if (signupTrigger.firedRecently(key)) { log('[signup] PDF again, popup already shown'); return }
    signupTrigger.markFired(key)
    log('SIGNUP DETECTED - calling showOverlay')
    showOverlay(member, mainWindow, tabManager)
  })

  // WCS ABC: the signed PDF arms it, the paid POS sale opens it.
  ipcMain.on('abc-signup-armed', (e, data) => {
    signupTrigger.arm(signupMember(data))
    log('[signup] armed (due today ' + (data && data.dueToday) + ')')
  })
  ipcMain.on('abc-pos-pending', (e, { saleId } = {}) => {
    signupTrigger.posPending(saleId)
    log('[signup] POS sale pending ' + saleId)
  })
  ipcMain.on('abc-pos-paid', (e, { saleId } = {}) => {
    const member = signupTrigger.paid(saleId)
    log('[signup] POS sale paid ' + saleId + (member ? ' - showing Next Steps' : ' - nothing to show'))
    if (member) showOverlay(member, mainWindow, tabManager)
  })
  ipcMain.on('abc-main-page', (e, { isPendingPos } = {}) => {
    const member = signupTrigger.nextPage({ isPendingPos: !!isPendingPos })
    if (member) { log('[signup] nothing due today - showing Next Steps'); showOverlay(member, mainWindow, tabManager) }
  })

  // "Book Day One" button on an ABC member profile. The staff member at the
  // kiosk is the one booking, so they're credited as the booking team member.
  ipcMain.on('abc-book-day-one', (e, data) => {
    // welcome.html strips middle initials for the booking widget itself.
    const staffName = staffNameFor(data)
    log('ABC profile Book Day One - calling showOverlay')
    showOverlay({ ...(data || {}), salesperson: staffName }, mainWindow, tabManager, { mode: 'dayone' })
  })

  // Incoming-call banner "Book tour": the same popup as Book Day One, showing
  // the club's Gym Tour widget prefilled with the caller.
  ipcMain.on('abc-book-tour', (e, data) => {
    const staffName = staffNameFor(data)
    log('Call banner Book tour - calling showOverlay')
    showOverlay({ ...(data || {}), salesperson: staffName }, mainWindow, tabManager, { mode: 'tour' })
  })

  // ABC toolbar "VIPs": open this club's staff VIP referral form in a new tab
  // with the member as the referrer and the logged-in staff member preselected.
  ipcMain.on('abc-open-vip', (e, data) => {
    const d = data || {}
    const staffName = IS_ABC_ONLY ? stripMiddleInitials(staffNameFor(d)) : staffNameFor(d)
    const slug = String(getLocation() || 'Salem').trim().toLowerCase()
    const url = new URL(`https://vip.westcoaststrength.com/${encodeURIComponent(slug)}/staff`)
    if (d.firstName) url.searchParams.set('firstName', d.firstName)
    if (d.lastName) url.searchParams.set('lastName', d.lastName)
    if (d.email) url.searchParams.set('email', d.email)
    if (d.phone) url.searchParams.set('phone', d.phone)
    if (staffName) url.searchParams.set('employee', staffName)
    log('ABC toolbar VIPs - opening ' + url.origin + url.pathname)
    openToolPopup('vip', url.toString(), 'VIP Referrals', mainWindow)
  })

  // WCS ABC Club Home quick links (abc-scraper.js CLUB_HOME_BUTTONS) that are
  // plain web pages. The page sends a key, never a URL, so it can only open
  // these.
  const CLUB_LINKS = {
    // Our own page (auth routes/insuranceCheck.js); programs per club are set in
    // portal Admin -> Insurance Programs. Replaced the GHL funnel pages, which
    // were missing for newer clubs.
    insurance: { title: 'Insurance Verification', url: (slug) => `https://book.westcoaststrength.com/insurance/${slug}` },
    paychex: { title: 'Paychex', url: () => 'https://login.flex.paychex.com/' },
  }
  ipcMain.on('abc-open-link', (e, key) => {
    const link = CLUB_LINKS[key]
    if (!link) return
    const slug = encodeURIComponent(String(getLocation() || 'Salem').trim().toLowerCase())
    log('ABC Club Home link - ' + key)
    openToolPopup(key, link.url(slug), link.title, mainWindow)
  })

  // ABC toolbar "Cancel Tool": external memberservices app in a popup, with
  // the member's barcode + email typed into its form by popup-prefill.js.
  ipcMain.on('abc-open-cancel-tool', (e, data) => {
    const d = data || {}
    log('ABC toolbar Cancel Tool - opening memberservices')
    openToolPopup('cancel', 'https://memberservices.westcoaststrength.com/', 'Cancel Tool', mainWindow, {
      barcode: d.barcode || '', email: d.email || '', phone: d.phone || '',
      firstName: d.firstName || '', lastName: d.lastName || '',
      // Home club from the ABC agreement number; fall back to this kiosk's club.
      club: d.homeClub || getLocation() || '',
    })
  })

  // WCS ABC Admin, opened from ABC's Settings page.
  if (IS_ABC_ONLY) {
    const openAdmin = setupAbcAdmin()
    ipcMain.on('abc-open-admin', openAdmin)
  }

  // Credential IPC — preload scripts request creds for auto-fill.
  // Logs to C:\WCS\app.log for diagnostics — silent failures here have
  // historically hidden auth-token / shared-credential issues.
  ipcMain.handle('get-credentials', async (e, service) => {
    // WCS ABC has no portal sign-in, so there is no vault to read: staff type
    // their ABC login and the persisted session keeps them signed in.
    if (IS_ABC_ONLY) return null
    log('[get-credentials] request service=' + service + ' loggedIn=' + auth.isLoggedIn())
    const cred = auth.getCachedCredential(service)
    if (cred) {
      log('[get-credentials] cache HIT for ' + service)
      return { username: cred.username, password: cred.password }
    }
    // No saved login for this service (checked at sign-in or on a recent
    // lookup): don't ask the vault again on every page reload.
    if (auth.isKnownMissing(service)) {
      log('[get-credentials] no saved login for ' + service + ' (known), skipping fetch')
      return null
    }
    log('[get-credentials] cache MISS for ' + service + ' -> fetching')
    try {
      await auth.fetchCredentials(service)
      const fetched = auth.getCachedCredential(service)
      if (fetched) {
        log('[get-credentials] fetch resolved ' + service)
        return { username: fetched.username, password: fetched.password }
      }
      log('[get-credentials] fetch returned no entry for ' + service)
    } catch (err) {
      log('[get-credentials] fetch error for ' + service + ': ' + (err?.message || err))
    }
    return null
  })

  // Kiosk config IPC (admin only). applyLocationConfig merges into the existing
  // config (preserving install_id) and reloads the portal tab with a _t cache-
  // buster so navigation always fires even when params look unchanged.
  ipcMain.handle('get-kiosk-config', () => readConfig())
  ipcMain.handle('set-kiosk-config', (e, config) => {
    log('[admin-config] saved location=' + (config && config.location))
    return applyLocationConfig(config || {})
  })

  // Map URLs to tab names
  const URL_TAB_NAMES = {
    'abcfinancial.com': 'ABC Financial',
    'app.westcoaststrength.com': 'Grow',
    'gohighlevel.com': 'Grow',
    'paychex.com': 'Paychex',
    'myapps.paychex.com': 'Paychex',
    'operandio.com': 'Operandio',
    'ourproshop.com': 'VistaPrint',
    'memberservices.westcoaststrength.com': 'Cancel Tool',
    'forms.clickup.com': 'Form',
    'reporting.strengthcoastwest.com': 'Tickets',
    'trainerize.com': 'Trainerize',
  }

  // Tab names for portal tools opened at #open/<key> (keys match the
  // portal's tile keys in ToolGrid.jsx).
  const PORTAL_TOOL_TAB_NAMES = {
    calendar: 'Calendar', leaderboard: 'Leaderboard', drive: 'Shared Drive',
    hr: 'HR Docs', helpCenter: 'Help Center', ticketing: 'Tickets',
    trainerAvail: 'D1 Availability', forms: 'Forms', quizzes: 'Quiz Funnels',
    groupX: 'Group X', facility: 'Courts & Pool', inventory: 'Inventory',
    till: 'Till', ghlScripts: 'Scripts', nps: 'Feedback',
    marketingTracker: 'Marketing', adsManager: 'Ads Manager',
    eventCalendar: 'Event Calendar', media: 'Media Library', commNotes: 'Comm Notes',
  }

  function isPortalUrl(url) {
    try { return new URL(url).origin === new URL(PORTAL_URL).origin } catch { return false }
  }

  function getTabName(url) {
    try {
      const parsed = new URL(url)
      // Portal views opened in their own tab, named after the view.
      if (parsed.hash && parsed.hash.startsWith('#reporting')) return 'Reporting'
      if (parsed.hash && parsed.hash.startsWith('#analytics')) return 'Analytics'
      const tool = parsed.hash && parsed.hash.match(/^#open\/([\w-]+)/)
      if (tool) return PORTAL_TOOL_TAB_NAMES[tool[1]] || 'Portal'
      const hostname = parsed.hostname
      for (const [domain, name] of Object.entries(URL_TAB_NAMES)) {
        if (hostname.includes(domain) || hostname === domain) return name
      }
      // Fallback: use hostname without www/app prefix
      return hostname.replace(/^(www|app)\./, '').split('.')[0]
        .charAt(0).toUpperCase() + hostname.replace(/^(www|app)\./, '').split('.')[0].slice(1)
    } catch { return 'Tab' }
  }

  tabManager.onNewWindow = (url) => {
    const abcUrl = getAbcUrl()
    // ABC-only: there are no tabs. ABC's own new-window links (reports, PDFs)
    // get their own window in TabManager and never reach here; anything else
    // goes to the default browser.
    if (IS_ABC_ONLY) {
      if (url.includes('abcfinancial.com') || url.includes('abcfitness.com')) {
        const abcTab = tabManager.tabs.get(abcTabId)
        if (abcTab && !abcTab.view.webContents.isDestroyed()) abcTab.view.webContents.loadURL(url)
      } else if (/^https?:/i.test(url)) {
        shell.openExternal(url).catch(() => {})
      }
      return
    }
    if (url.includes('abcfinancial.com') || url.includes('kiosk.html')) {
      const abcDirect = abcUrl || 'https://prod02.abcfinancial.com'
      tabManager.createTab(abcDirect, 'ABC Financial', {
        preload: path.join(__dirname, 'abc-scraper.js'),
      })
    } else if (isPortalUrl(url)) {
      // Portal pages (Reporting, Analytics, any tool opened with "Open Link in
      // New Tab") use the portal preload for the auth bridge.
      tabManager.createTab(url, getTabName(url), {
        preload: path.join(__dirname, 'portal-preload.js'),
      })
    } else if (url !== 'about:blank' && !url.startsWith('chrome')) {
      tabManager.createTab(url, getTabName(url), { preload: path.join(__dirname, 'credential-capture.js') })
    }
  }

  app.on('web-contents-created', (event, contents) => {
    log('NEW WEBCONTENT: ' + contents.getType() + ' ' + contents.getURL())
    contents.on('did-finish-load', () => {
      log('LOADED: ' + contents.getType() + ' ' + contents.getURL())
    })
  })

  mainWindow.on('resize', () => {
    tabManager.layoutViews()
    onOverlayResize()
  })

  const { globalShortcut } = require('electron')
  const openActiveDevTools = () => {
    const active = tabManager.tabs.get(tabManager.activeTabId)
    if (active) active.view.webContents.openDevTools()
  }
  globalShortcut.register('F12', openActiveDevTools)
  // macOS convention for opening DevTools.
  if (process.platform === 'darwin') {
    globalShortcut.register('CommandOrControl+Alt+I', openActiveDevTools)
  }

})


app.on('window-all-closed', () => {
  // Quit on close on both platforms — single-window app, no value in
  // keeping a windowless process around on macOS. Pager-only lives in the
  // tray, so closing Admin keeps it running.
  if (!PAGER_ONLY) app.quit()
})
