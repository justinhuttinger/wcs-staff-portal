// Pull the bits the Home card needs out of a Calendar API event.
function shapeEvent(e) {
  const meet = e.hangoutLink
    || (e.conferenceData?.entryPoints || []).find(p => p.entryPointType === 'video')?.uri
    || null
  const allDay = !!e.start?.date && !e.start?.dateTime
  const self = (e.attendees || []).find(a => a.self)
  return {
    id: e.id,
    title: e.summary || '(No title)',
    start: e.start?.dateTime || e.start?.date || null,
    end: e.end?.dateTime || e.end?.date || null,
    all_day: allDay,
    location: e.location || null,
    meet_url: meet,
    html_link: e.htmlLink || null,
    response: self?.responseStatus || null,
  }
}

module.exports = { shapeEvent }
