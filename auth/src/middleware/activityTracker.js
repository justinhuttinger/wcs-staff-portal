// Records every signed-in API action to audit_log (Admin › Activity).
//
// Mounted once, globally, before the routes. It does nothing on the way in:
// when the response finishes it checks whether a router's `authenticate`
// attached req.staff and whether the request is one worth keeping (see
// lib/activityTracking.js), then writes one row, fire-and-forget. It never
// delays or fails a request.

const audit = require('../services/auditLog')
const { shouldTrack, normalizePath, buildEvent, createReadDeduper } = require('../lib/activityTracking')

function activityTracker({ record = audit.record, enabled = process.env.ACTIVITY_TRACKING !== 'off' } = {}) {
  const isDuplicateRead = createReadDeduper()
  // Autosaving editors (workflow maps, projects, forms) PUT every few
  // seconds; repeat successful saves of the same record by the same person
  // within 30s are one row.
  const isRepeatSave = createReadDeduper(30_000)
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
        if (method === 'GET' && isDuplicateRead(actorId, path)) return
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
