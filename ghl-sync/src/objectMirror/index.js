// GHL object mirror job: push ghl_object_records (filled by SQL builders on
// pg_cron, migration 279+) into the GHL custom objects on each contact.
//
// OFF unless GHL_OBJECT_SYNC_ENABLED=true. GHL_OBJECT_SYNC_LIMIT = rows per
// club per run (default 300; clubs run in parallel).

const { pushPending } = require('./push');

async function runObjectMirror({ log = console } = {}) {
  if (process.env.GHL_OBJECT_SYNC_ENABLED !== 'true') return { skipped: true };
  const result = await pushPending({ limitPerLocation: Number(process.env.GHL_OBJECT_SYNC_LIMIT) || 300, log });
  const total = {};
  for (const counts of Object.values(result)) {
    for (const [k, v] of Object.entries(counts)) if (typeof v === 'number') total[k] = (total[k] || 0) + v;
  }
  log.log(`[objectMirror] push ${JSON.stringify(total)}`);
  return result;
}

module.exports = { runObjectMirror };
