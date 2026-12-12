import React from 'react'
import ReportInfoButton from '../../components/ReportInfoButton'

/**
 * `flush` drops the card chrome — no rounding, no side border, no shadow — so
 * the header can be the top of one continuous white sheet rather than a card
 * floating above it. Used where the whole screen is a single surface.
 */
export default function MobileHeader({ title, subtitle, onBack, rightAction, info, flush = false }) {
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
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5 text-text-primary">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
          </svg>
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
