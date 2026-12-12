import React from 'react'
import ReportInfoButton from '../../components/ReportInfoButton'

/**
 * `flush` drops the card chrome — no rounding, no side border, no shadow — so
 * the header can be the top of one continuous white sheet rather than a card
 * floating above it. Used where the whole screen is a single surface.
 *
 * Under the WCS theme every screen gets the member app's header instead: no
 * card at all, a round back button, the subtitle as a tracked-out eyebrow and
 * the title in the tall display face. Same props, so no screen changes.
 */
function isBrand() {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'wcs'
}

function BackIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
    </svg>
  )
}

export default function MobileHeader({ title, subtitle, onBack, rightAction, info, flush = false }) {
  if (isBrand()) {
    return (
      <header className={`b-head${flush ? ' b-head--flush' : ''}`}>
        {onBack && (
          <button type="button" onClick={onBack} className="b-icon-btn b-head__back" aria-label="Go back">
            <BackIcon className="w-5 h-5" />
          </button>
        )}
        <div className="b-head__text">
          {subtitle && <p className="b-eyebrow">{subtitle}</p>}
          <div className="b-head__row">
            <h1 className="b-display b-head__title">{title}</h1>
            {info && <ReportInfoButton info={info} />}
          </div>
        </div>
        {rightAction && <div className="b-head__right">{rightAction}</div>}
      </header>
    )
  }
  return (
    <div className={`m-head bg-surface px-4 py-3 flex items-center gap-3 ${
      flush ? 'border-b border-border' : 'border border-border shadow-sm rounded-2xl'
    }`}>
      {/* Back button */}
      {onBack && (
        <button
          onClick={onBack}
          className="flex items-center justify-center w-10 h-10 -ml-2 rounded-lg active:bg-bg transition-colors"
          aria-label="Go back"
        >
          <BackIcon className="w-5 h-5 text-text-primary" />
        </button>
      )}

      {/* Title area */}
      <div className="flex-1 min-w-0 flex items-center gap-2">
        <h1 className="m-head__title text-lg font-semibold text-text-primary truncate">{title}</h1>
        {info && <ReportInfoButton info={info} />}
        {subtitle && (
          <p className="text-sm text-text-muted truncate">{subtitle}</p>
        )}
      </div>

      {/* Right action */}
      {rightAction && (
        <div className="flex-shrink-0">
          {rightAction}
        </div>
      )}
    </div>
  )
}
