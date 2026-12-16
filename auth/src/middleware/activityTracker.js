// Records every signed-in API action to audit_log (Admin › Activity).
//
// Mounted once, globally, before the routes. It does nothing on the way in:
// when the response finishes it checks whether a router's `authenticate`
// attached req.staff and whether the request is one worth keeping (see
// lib/activityTracking.js), then writes one row, fire-and-forget. It never
// delays or fails a request.

const audit = require('../services/auditLog')
const { shouldTrack, normalizePath, buildEvent, createReadDeduper, isAutofill } = require('../lib/activityTracking')

function activityTracker({ record = audit.record, enabled = process.env.ACTIVITY_TRACKING !== 'off' } = {}) {
  const isDuplicateRead = createReadDeduper()
  // Autosaving editors (workflow maps, projects, forms) PUT every few
  // seconds; repeat successful saves of the same record by the same person
  // within 30s are one row.
  const isRepeatSave = createReadDeduper(30_000)
  // Kiosk auto-fill lookups that hand out nothing repeat on every page
  // reload; one row per person per service per 12 hours is plenty.
  const isRepeatEmptyAutofill = createReadDeduper(12 * 60 * 60 * 1000)
  return function trackActivity(req, res, next) {
    if (!enabled) return next()
    const started = process.hrtime.bigint()
    res.on('finish', () => {
      try {
        const staff = req.staff
        if (!staff || !staff.id) return
        const method = String(req.method || '').toUpperCase()
        const url = req.originalUrl || req.url || ''
        const { path } = normalizePath(url)
        if (!shouldTrack(method, path)) return
        // Impersonated reads are the admin's actions, not the target's.
        const actorId = req.impersonating && req.realStaff ? req.realStaff.id : staff.id
        const service = req.query && typeof req.query.service === 'string' ? req.query.service : ''
        const extra = res.locals && res.locals.activity
        const autofill = isAutofill({ method, path, purpose: req.headers['x-wcs-purpose'], userAgent: req.headers['user-agent'] })
        if (autofill && extra && extra.returned === 0 && isRepeatEmptyAutofill(actorId, path + ' ' + service)) return
        if (method === 'GET' && isDuplicateRead(actorId, path + (service ? ' ' + service : ''))) return
        if ((method === 'PUT' || method === 'PATCH') && res.statusCode < 400 &&
            isRepeatSave(actorId, method + ' ' + String(url).split('?')[0])) return
        const durationMs = Number(process.hrtime.bigint() - started) / 1e6
        const event = buildEvent({
          method,
          url,
          status: res.statusCode,
          durationMs,
          body: req.body,
          query: req.query,
          viewingAsStaffId: req.impersonating ? staff.id : null,
          ip: req.ip,
          userAgent: req.headers['user-agent'],
          clientHint: req.headers['x-wcs-client'],
          purpose: req.headers['x-wcs-purpose'],
          extra,
        })
        record(actorId, event.event_type, {
          target: event.target,
          metadata: event.metadata,
          ip: event.ip,
          hostname: req.headers['x-wcs-hostname'] || null,
        }).catch(() => {})
      } catch (err) {
        console.error('[activity] track failed:', err.message)
      }
    })
    next()
  }
}

module.exports = activityTracker
