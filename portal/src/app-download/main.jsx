import React from 'react'
import ReactDOM from 'react-dom/client'
import '../index.css'
import AppDownload from './AppDownload'

// Always the WCS look, like the new sign-in page, whatever theme this browser saved.
document.documentElement.setAttribute('data-theme', 'wcs')

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppDownload />
  </React.StrictMode>
)
