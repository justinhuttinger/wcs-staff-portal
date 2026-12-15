const { net } = require('electron')
const { API_URL } = require('./config')
const { createMissCache } = require('./credential-misses')

let currentToken = null
let currentStaff = null
let cachedCredentials = {}
// Services with no saved login, so auto-fill stops re-asking on every reload.
const credentialMisses = createMissCache()

function request(method, path, body, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const url = API_URL + path
    const options = { method, url }

    const req = net.request(options)
    req.setHeader('Content-Type', 'application/json')
    for (const [k, v] of Object.entries(extraHeaders)) req.setHeader(k, v)
    if (currentToken) {
      req.setHeader('Authorization', 'Bearer ' + currentToken)
    }

    let responseData = ''
    req.on('response', (response) => {
      response.on('data', (chunk) => { responseData += chunk.toString() })
      response.on('end', () => {
        try {
          const data = JSON.parse(responseData)
          if (response.statusCode >= 400) {
            reject(new Error(data.error || 'Request failed'))
          } else {
            resolve(data)
          }
        } catch {
          reject(new Error('Invalid response'))
        }
      })
    })

    req.on('error', reject)

    if (body) req.write(JSON.stringify(body))
    req.end()
  })
}

async function login(email, password) {
  const data = await request('POST', '/auth/login', { email, password })
  currentToken = data.token
  currentStaff = data.staff
  credentialMisses.reset()
  return data
}

const AUTOFILL_HEADERS = { 'X-WCS-Purpose': 'autofill' }

async function fetchCredentials(service) {
  const path = '/vault/credentials' + (service ? '?service=' + encodeURIComponent(service) : '')
  // Tells Admin › Activity this is an auto-fill lookup, not a person viewing.
  const data = await request('GET', path, null, AUTOFILL_HEADERS)
  for (const cred of data.credentials) {
    cachedCredentials[cred.service] = cred
  }
  if (service && !data.credentials.some(c => c.service === service)) {
    credentialMisses.noteMiss(service)
  }
  return data.credentials
}

async function fetchAllCredentials() {
  const data = await request('GET', '/vault/credentials', null, AUTOFILL_HEADERS)
  cachedCredentials = {}
  for (const cred of data.credentials) {
    cachedCredentials[cred.service] = cred
  }
  credentialMisses.noteFullFetch()
  // Diagnostic: log which services we cached. The C:\WCS\app.log line lets
  // us tell whether the auth API is returning shared credentials at all.
  try {
    const services = Object.keys(cachedCredentials).map(s => `${s}${data.credentials.find(c => c.service === s)?.shared ? '(shared)' : ''}`)
    if (logFn) logFn('[auth] fetchAllCredentials cached: [' + services.join(', ') + ']')
  } catch {}
  return data.credentials
}

let logFn = null
function setLogger(fn) { logFn = fn }

function getCachedCredential(service) {
  return cachedCredentials[service] || null
}

// True when we already know there is no saved login for this service.
function isKnownMissing(service) {
  return credentialMisses.isKnownMissing(service)
}

async function setToken(token) {
  currentToken = token
  // Fetch staff profile so we have the ID for vault operations
  try {
    const data = await request('GET', '/auth/me')
    currentStaff = data.staff
  } catch (err) {
    // Token might be invalid, but we still set it for other operations
  }
}
function getStaff() { return currentStaff }
function getToken() { return currentToken }
function isLoggedIn() { return !!currentToken }

function logout() {
  currentToken = null
  currentStaff = null
  cachedCredentials = {}
  credentialMisses.reset()
}

async function storeCredential(service, username, password) {
  const data = await request('POST', '/vault/credentials', {
    staff_id: currentStaff?.id,
    service,
    username,
    password,
  })
  cachedCredentials[service] = { service, username, password }
  credentialMisses.noteFound(service)
  return data
}

module.exports = {
  login, logout, isLoggedIn,
  setToken, getStaff, getToken,
  fetchCredentials, fetchAllCredentials, getCachedCredential, isKnownMissing,
  storeCredential, setLogger,
}
