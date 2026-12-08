// GET /public/copy#<text> - a one-button page that copies the text after the #.
//
// Email clients run no JavaScript, so a Copy button can't live inside an email.
// The monthly Meta spend email links here instead, with its club/spend lines
// in the URL fragment. The fragment never reaches the server (browsers don't
// send it), so nothing is stored or logged and the page holds no data itself.
// Works in phone browsers and Gmail's in-app browser: the clipboard write runs
// on the tap, which is what iOS and Android require.
const { Router } = require('express')

const router = Router()

const PAGE = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Copy</title>
<style>
  body{margin:0;padding:24px 16px;background:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#111}
  .card{max-width:520px;margin:0 auto;background:#fff;border-radius:10px;padding:20px}
  pre{margin:0 0 16px;padding:14px;background:#f6f6f6;border:1px solid #e5e5e5;border-radius:8px;font:15px/1.6 Consolas,Menlo,monospace;white-space:pre-wrap;word-break:break-word;-webkit-user-select:all;user-select:all}
  button{width:100%;padding:16px;border:0;border-radius:8px;background:#c8102e;color:#fff;font-size:17px;font-weight:700;cursor:pointer;transition:background .2s,transform .1s}
  button:active{transform:scale(.98)}
  button.done{background:#1a7f37}
  .empty{color:#888}
</style>
</head><body>
<div class="card">
  <pre id="t"></pre>
  <button id="b" type="button">Copy</button>
</div>
<script>
(function () {
  var raw = location.hash.slice(1), text = ''
  try { text = decodeURIComponent(raw) } catch (e) { text = '' }
  var pre = document.getElementById('t'), btn = document.getElementById('b')
  if (!text) { pre.textContent = 'Nothing to copy.'; pre.className = 'empty'; btn.disabled = true; return }
  pre.textContent = text
  function fallback() {
    var ta = document.createElement('textarea')
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length)
    var ok = false; try { ok = document.execCommand('copy') } catch (e) {}
    document.body.removeChild(ta); return ok
  }
  function done(ok) {
    btn.textContent = ok ? 'Copied!' : 'Press and hold the text to copy'
    if (ok) btn.className = 'done'
    setTimeout(function () { btn.textContent = 'Copy'; btn.className = '' }, 2000)
  }
  btn.addEventListener('click', function () {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { done(true) }, function () { done(fallback()) })
    } else { done(fallback()) }
  })
})()
</script>
</body></html>`

router.get('/', (req, res) => {
  res.set('Cache-Control', 'public, max-age=3600')
  res.type('html').send(PAGE)
})

module.exports = router
module.exports.PAGE = PAGE
