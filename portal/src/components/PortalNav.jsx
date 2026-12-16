import { Fragment } from 'react'
import UserMenu from './UserMenu'
import Icon, { iconFor } from './shell/icons'
import AppMark from './shell/AppMark'

// The shell for the top-nav themes (Press and Athletic): a fixed left sidebar
// for WHERE you are going, and a slim sticky top bar for search, the shift's
// actions and your account.
//
// App.jsx renders this instead of the classic <header> when usesTopNav(theme)
// is true, and every view continues to render to the right of the sidebar, so
// the navigation is present no matter what the user is looking at. Root gets
// .has-shell, which is what reserves the sidebar's width.
//
// Destinations map onto view state App.jsx already owns — there is no router
// here. The parent hands us `active` (a destination key) and `onSelect`.
//
// Pins are the user's own shortcuts. A pinned App is a real <a> (so the
// Electron launcher opens it as a launcher tab and the vault can still
// auto-fill); a pinned Tool opens in place. A pin may carry a `badge` count.
//
// Reporting is gated on role: team_member never sees it, matching the tile's
// own rule in ToolGrid. Finer per-role Tool Visibility is still enforced by the
// auth API (requireReportAccess).

const DESTINATIONS = [
  { key: 'home', label: 'Home', icon: 'home' },
  { key: 'apps', label: 'Apps', icon: 'apps' },
  { key: 'tools', label: 'Tools', icon: 'tools' },
  { key: 'reporting', label: 'Reporting', icon: 'reporting' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar' },
  { key: 'leaderboard', label: 'Leaderboard', icon: 'leaderboard' },
]

export function navDestinations(userRole) {
  return DESTINATIONS.filter(t => t.key !== 'reporting' || userRole !== 'team_member')
}

export default function PortalNav({
  active,
  closable = false,
  onSelect,
  canAnalytics = false,
  onBack,
  pins,
  onOpenPicker,
  onAdmin,
  onSignOut,
  onSwitchPortal,
  multiInstance,
  onProfile,
  onSearch,
  userName,
  location,
  isAdmin,
  userRole,
  rightSlot,
  quickActions,
  points,
  recents,
  crumbs,
  collapsed = false,
  onToggleCollapse,
}) {
  const tabs = navDestinations(userRole)
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '')

  return (
    <>
      <aside className="shell-side" aria-label="Portal navigation">
        <div className="shell-brand">
          <img src="/wcs-logo.png" alt="" />
          <span className="shell-brand__text">
            <span className="shell-brand__name">{multiInstance ? 'WCS Operations' : 'West Coast Strength'}</span>
            {multiInstance ? <span className="shell-brand__loc">All clubs</span> : location && <span className="shell-brand__loc">{location}</span>}
          </span>
        </div>

        <nav className="shell-nav">
          {tabs.map(t => (
            <Fragment key={t.key}>
              <button
                type="button"
                onClick={() => onSelect(t.key)}
                aria-current={active === t.key ? 'page' : undefined}
                className={`shell-link${active === t.key ? ' is-active' : ''}`}
                title={t.label}
              >
                <Icon name={t.icon} size={19} />
                <span className="shell-link__label">{t.label}</span>
              </button>
              {/* Analytics lives under Reporting: the same two halves the
                  Reports/Analytics toggle joins on the page itself. Manager+
                  only, as everywhere else it is offered. */}
              {t.key === 'reporting' && canAnalytics && (
                <button
                  type="button"
                  onClick={() => onSelect('analytics')}
                  aria-current={active === 'analytics' ? 'page' : undefined}
                  className={`shell-link shell-link--sub${active === 'analytics' ? ' is-active' : ''}`}
                  title="Analytics"
                >
                  <Icon name="analytics" size={17} />
                  <span className="shell-link__label">Analytics</span>
                </button>
              )}
            </Fragment>
          ))}
        </nav>

        {recents && recents.length > 0 && (
          <div className="shell-pins shell-recent">
            <p className="shell-heading"><span>Recent</span></p>
            {recents.map(r => (
              <button key={r.key} type="button" onClick={() => r.open && r.open()} className="shell-link" title={r.label}>
                <Icon name={iconFor(r)} size={18} />
                <span className="shell-link__label">{r.label}</span>
              </button>
            ))}
          </div>
        )}

        <div className="shell-pins">
          <p className="shell-heading">
            <span>Pinned</span>
            {onOpenPicker && (
              <button type="button" onClick={onOpenPicker} className="shell-heading__add" aria-label="Pin a shortcut" title="Pin a shortcut">
                <Icon name="plus" size={15} stroke={2} />
              </button>
            )}
          </p>
          {(pins || []).length === 0 && onOpenPicker && (
            <button type="button" onClick={onOpenPicker} className="shell-link shell-link--ghost" title="Pin a shortcut">
              <Icon name="star" size={18} />
              <span className="shell-link__label">Pin a shortcut</span>
            </button>
          )}
          {(pins || []).map(p => (p.kind === 'app' ? (
            <a
              key={p.key}
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              title={p.desc || p.label}
              className="shell-link"
            >
              <AppMark item={p} className="shell-link__letter" />
              <span className="shell-link__label">{p.label}</span>
              <Icon name="external" size={13} className="shell-link__ext" />
            </a>
          ) : (
            <button
              key={p.key}
              type="button"
              onClick={() => p.open && p.open()}
              title={p.badge ? `${p.label}, ${p.badge} open` : (p.desc || p.label)}
              aria-current={active === p.key ? 'page' : undefined}
              className={`shell-link${active === p.key ? ' is-active' : ''}`}
            >
              <Icon name={iconFor(p)} size={18} />
              <span className="shell-link__label">{p.label}</span>
              {p.badge ? (
                <span className="shell-badge" aria-label={`${p.badge} open`}>{p.badge > 99 ? '99+' : p.badge}</span>
              ) : null}
            </button>
          )))}
        </div>

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="shell-link shell-collapse"
            title={collapsed ? 'Expand menu' : 'Shrink menu'}
            aria-label={collapsed ? 'Expand menu' : 'Shrink menu'}
            aria-pressed={collapsed}
          >
            <Icon name="back" size={17} stroke={2} />
            <span className="shell-link__label">Shrink menu</span>
          </button>
        )}
      </aside>

      <header className="shell-top">
        {/* A view opened from Apps/Tools has no destination of its own, so the
            top bar offers the one way back. Destinations never show it. */}
        {!closable && active === null && onBack && (
          <button type="button" onClick={onBack} className="shell-back">
            <Icon name="back" size={16} stroke={2.2} />
            Back
          </button>
        )}

        {crumbs && crumbs.length > 0 && (
          <nav className="shell-crumbs" aria-label="You are here">
            {crumbs.map((c, i) => (
              <Fragment key={i}>
                {i > 0 && <span className="shell-crumbs__sep" aria-hidden="true">›</span>}
                {c.onClick
                  ? <button type="button" onClick={c.onClick}>{c.label}</button>
                  : <span aria-current={i === crumbs.length - 1 ? 'page' : undefined}>{c.label}</span>}
              </Fragment>
            ))}
          </nav>
        )}

        <button type="button" onClick={onSearch} className="shell-search">
          <Icon name="search" size={17} />
          <span>Search tools, apps, reports and pages</span>
          <kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
        </button>

        <div className="shell-top__right">
          {quickActions}
          {points}
          {rightSlot}
          {isAdmin && (
            <button type="button" onClick={onAdmin} className="shell-btn">
              Admin
            </button>
          )}
          <UserMenu name={userName} variant="press" onProfile={onProfile} onSignOut={onSignOut} onSwitchPortal={onSwitchPortal} />
          {/* WCS: every page but Home gets an × at the far right of the (frozen)
              top bar, destinations like Calendar included. */}
          {closable && onBack && (
            <button type="button" onClick={onBack} className="shell-x" aria-label="Close" title="Close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" /></svg>
            </button>
          )}
        </div>
      </header>
    </>
  )
}
