// Lead Touch job: collect new touches, then mirror pending ones to GHL.
//
// OFF unless LEAD_TOUCH_SYNC_ENABLED=true (every recurring task here needs a
// switch; this one fails closed). Each club is collected independently, so one
// club's GHL error never stops the rest.

const LOCATIONS = require('../config/locations');
const { collectSubmissions, collectWebsiteContacts } = require('./collect');
const { pushPending } = require('./push');

const SUBMISSION_LOOKBACK_DAYS = 2; // overlap is free: rows are keyed on the source id
const WEBSITE_LOOKBACK_DAYS = 3;    // contact attribution is filled by a nightly pass

async function runLeadTouchSync({ log = console } = {}) {
  if (process.env.LEAD_TOUCH_SYNC_ENABLED !== 'true') return { skipped: true };
  const now = Date.now();
  for (const loc of LOCATIONS) {
    try {
      const s = await collectSubmissions(loc, new Date(now - SUBMISSION_LOOKBACK_DAYS * 864e5));
      const w = await collectWebsiteContacts(loc, new Date(now - WEBSITE_LOOKBACK_DAYS * 864e5));
      log.log(`[leadTouch] ${loc.name}: ${s.kept}/${s.seen} submissions, ${w.kept}/${w.seen} website contacts`);
    } catch (err) {
      log.error(`[leadTouch] ${loc.name} collect failed: ${err.message}`);
    }
  }
  const pushed = await pushPending({ limit: Number(process.env.LEAD_TOUCH_PUSH_LIMIT) || 300 });
  log.log(`[leadTouch] push ${JSON.stringify(pushed)}`);
  return pushed;
}

module.exports = { runLeadTouchSync };
