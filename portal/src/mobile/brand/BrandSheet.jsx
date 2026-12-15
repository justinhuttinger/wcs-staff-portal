import { useEffect } from 'react'
import { createPortal } from 'react-dom'

// Bottom sheet listing the people behind one of Home's numbers. Portalled to
// <body> so it sits above the fixed tab bar, not inside the scroll area.
export default function BrandSheet({ title, eyebrow, items, empty, note, action, onClose }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev }
  }, [onClose])

  return createPortal(
    <div className="b-sheet" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="b-sheet__scrim" aria-label="Close" onClick={onClose} />
      <div className="b-sheet__panel">
        <div className="b-sheet__grip" />
        <button type="button" className="b-sheet__x" onClick={onClose} aria-label="Close" title="Close">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
        <div className="b-sheet__head">
          <div>
            {eyebrow && <p className="b-eyebrow">{eyebrow}</p>}
            <h2 className="b-display b-sheet__title">
              {title} <span className="b-sheet__count">{items ? items.length : '–'}</span>
            </h2>
          </div>
        </div>
        {items && items.length > 0 ? (
          <ol className="b-rows b-sheet__list">
            {items.map((it, i) => (
              <li key={it.id || i} className="b-row">
                <span className="b-row__rank">{i + 1}</span>
                <span className="b-row__main">
                  <span className="b-row__name">{it.name}</span>
                  {it.detail && <span className="b-row__meta">{it.detail}</span>}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="b-card__lede b-sheet__empty">{empty}</p>
        )}
        {note && <p className="b-sheet__note">{note}</p>}
        {action && (
          <div className="b-sheet__foot">
            <button type="button" className="b-sheet__btn b-sheet__btn--ink" onClick={action.onClick}>{action.label}</button>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
