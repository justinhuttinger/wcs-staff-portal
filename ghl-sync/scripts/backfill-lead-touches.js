#!/usr/bin/env node
/**
 * Backfill public.lead_touches from history: GHL form submissions (Facebook
 * lead ads + GHL forms) and website-tracker contacts. Walk-ins are backfilled by
 * migration 274 straight from tour_intakes. Pushing to GHL is left to the
 * scheduled job, which drains the backlog LEAD_TOUCH_PUSH_LIMIT rows per run.
 *
 * DRY RUN unless --apply (counts only, writes nothing).
 *
 * Usage:
 *   node scripts/backfill-lead-touches.js --since 2025-01-01
 *   node scripts/backfill-lead-touches.js --since 2025-01-01 --clubs salem,keizer --apply
 */
require('dotenv').config();
const LOCATIONS = require('../src/config/locations');
const { collectSubmissions, collectWebsiteContacts } = require('../src/leadTouch/collect');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
}

(async () => {
  const since = new Date(`${arg('since', '2025-01-01')}T00:00:00Z`);
  if (isNaN(since)) throw new Error('--since must be YYYY-MM-DD');
  const apply = process.argv.includes('--apply');
  const only = (arg('clubs', '') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const locs = only.length ? LOCATIONS.filter(l => only.includes(l.slug)) : LOCATIONS;

  console.log(`Lead touch backfill since ${since.toISOString().slice(0, 10)} for ${locs.map(l => l.slug).join(', ')} ${apply ? '(APPLY)' : '(dry run)'}`);
  for (const loc of locs) {
    try {
      const s = await collectSubmissions(loc, since, { dryRun: !apply });
      const w = await collectWebsiteContacts(loc, since, { dryRun: !apply });
      console.log(`  ${loc.name}: ${s.kept} touches from ${s.seen} submissions, ${w.kept} from ${w.seen} website contacts`);
    } catch (err) {
      console.error(`  ${loc.name}: FAILED ${err.message}`);
    }
  }
})().catch(err => { console.error(err.message); process.exit(1); });
