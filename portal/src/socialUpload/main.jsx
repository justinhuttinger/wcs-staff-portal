import React from 'react'
import ReactDOM from 'react-dom/client'
import '../index.css'
import SocialUploadApp from './SocialUploadApp'

// Standalone, login-free page: /social-upload.html?t=<token>. The token names
// one Social assignment and can only add files to it.
const token = new URLSearchParams(window.location.search).get('t') || ''

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <SocialUploadApp token={token} />
  </React.StrictMode>
)
