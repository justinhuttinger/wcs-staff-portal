// Practice window: /training.html?system=abc|crm. Opened by the Training tile
// in its own full-size window so the practice copy fills the screen like the
// real app. Uses the portal sign-in saved in this browser (lib/api reads it).
import React from 'react'
import ReactDOM from 'react-dom/client'
import '../index.css'
import { applyPrefs, getPrefs } from '../lib/theme'
import { getToken } from '../lib/api'
import PracticeSession from '../components/training/PracticeSession'

applyPrefs(getPrefs())

const system = new URLSearchParams(window.location.search).get('system')
const LABEL = { abc: 'ABC practice', crm: 'GHL practice' }
if (LABEL[system]) document.title = LABEL[system]

function Message({ children }) {
  return <div style={{ font: '15px Inter, system-ui, sans-serif', padding: 40, maxWidth: 520 }}>{children}</div>
}

function TrainingWindow() {
  if (!LABEL[system]) return <Message>Open practice from the Training tile in the portal.</Message>
  if (!getToken()) return <Message>Sign in to the portal first, then open practice from the Training tile.</Message>
  return <PracticeSession system={system} onExit={() => window.close()} />
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <TrainingWindow />
  </React.StrictMode>
)
