// Missions as a to-do board: what's left up top as cards, passed ones tucked
// into a "Passed" drawer (they can still be redone). Used on the Training
// page's Missions tab and in the practice window's Practice menu (compact).
import { splitMissions } from './who'

const LABEL = { crm: 'GHL', abc: 'ABC' }

function Card({ m, n, onStart, showSystem }) {
  const tried = m.attempts > 0
  return (
    <div className="tm-card">
      <div className="tm-card__top">
        <span className="tm-num">{String(n).padStart(2, '0')}</span>
        {showSystem && <span className="tm-sys">{LABEL[m.system] || m.system}</span>}
        <span className={`tm-state${tried ? ' is-tried' : ''}`}>{tried ? `Best ${m.best_score} · ${m.attempts} ${m.attempts === 1 ? 'try' : 'tries'}` : 'Not tried'}</span>
      </div>
      <div className="tm-title">{m.title}</div>
      {m.prompt && <p className="tm-prompt">{m.prompt}</p>}
      <button type="button" className="tp-btn tp-btn--red tm-go" onClick={() => onStart(m)}>{tried ? 'Try again' : 'Start mission'}</button>
    </div>
  )
}

export default function MissionBoard({ missions, onStart, compact = false, showSystem = true }) {
  const { todo, passed } = splitMissions(missions)
  const total = (missions || []).length
  if (!total) return <p className="tp-empty">No missions here yet.</p>
  const pct = Math.round((passed.length / total) * 100)
  const number = (m) => (missions || []).indexOf(m) + 1

  return (
    <div className={`tm${compact ? ' tm--compact' : ''}`}>
      <div className="tm-sum">
        <div className="tm-sum__big">{todo.length ? <>{todo.length}<small>{todo.length === 1 ? 'mission to go' : 'missions to go'}</small></> : <>Done<small>every mission passed</small></>}</div>
        <div className="tm-sum__bar">
          <div className="tm-sum__l"><span>{passed.length} of {total} passed</span><b>{pct}%</b></div>
          <i><u style={{ width: `${pct}%` }} /></i>
        </div>
      </div>

      {todo.length > 0 ? (
        <div className="tm-grid">
          {todo.map(m => <Card key={m.key} m={m} n={number(m)} onStart={onStart} showSystem={showSystem} />)}
        </div>
      ) : (
        <div className="tm-done">
          <b>All passed.</b>
          <span>Redo any of them below to beat your score.</span>
        </div>
      )}

      {passed.length > 0 && (
        <details className="tm-passed" open={!todo.length}>
          <summary><span className="tm-check">&#10003;</span>Passed <span className="tm-count">{passed.length}</span></summary>
          <ul>
            {passed.map(m => (
              <li key={m.key}>
                <span className="tm-check">&#10003;</span>
                {showSystem && <span className="tm-sys">{LABEL[m.system] || m.system}</span>}
                <span className="tm-passed__t">{m.title}</span>
                <span className="tm-passed__s">{m.best_score}</span>
                <button type="button" className="tr-link" onClick={() => onStart(m)}>Redo</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
