// Shared full-width page layout for the tools (Trainer Availability,
// Inventory, HR, Shared Drive, Group X, Courts & Pools):
//   eyebrow + big title on the left, actions on the right,
//   optional underline tabs with counts, then the page body.
//
//   <ToolPage eyebrow="Salem · synced 3:02 AM" title="Inventory"
//     actions={<><ClubPill .../><button className="tp-btn">Export</button></>}
//     tabs={[{ key: 'items', label: 'Inventory', count: 214 }]} tab={tab} onTab={setTab}
//     tabsRight={<input className="tp-input" />}>
//     ...body...
//   </ToolPage>
//
// Buttons: className="tp-btn" | "tp-btn tp-btn--red" | "tp-btn tp-btn--dark".
// Cards: "tp-card". Inputs/selects: "tp-input". Status chips: "tp-chip tp-chip--red|amber|green|blue|grey|orange".
export default function ToolPage({ eyebrow, title, actions, tabs, tab, onTab, tabsRight, onBack, backLabel = 'Back', children, className = '' }) {
  return (
    <div className={`tp ${className}`}>
      <div className="tp-head">
        <div className="tp-head__l">
          {onBack && <button type="button" className="tp-back" onClick={onBack}>&larr; {backLabel}</button>}
          {eyebrow && <div className="tp-eyebrow">{eyebrow}</div>}
          <h1 className="tp-title">{title}</h1>
        </div>
        {actions && <div className="tp-actions">{actions}</div>}
      </div>
      {tabs && tabs.length > 0 && (
        <div className="tp-tabs" role="tablist">
          {tabs.map(t => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key}
              className={`tp-tab${tab === t.key ? ' is-on' : ''}`} onClick={() => onTab?.(t.key)}>
              {t.label}{t.count != null && t.count !== '' && <span className="tp-tab__n">{t.count}</span>}
            </button>
          ))}
          {tabsRight && <div className="tp-tabs__r">{tabsRight}</div>}
        </div>
      )}
      {children}
    </div>
  )
}
